const router = require('express').Router();
const db = require('../db/database');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const JWT_SECRET = process.env.JWT_SECRET || 'sages_secret';
const { authenticate } = require('../middleware/auth');

// In-memory OTP store for Forgot Password (15 min TTL)
const resetOtps = new Map();

function issueJwtForUser(user) {
  return jwt.sign(
    { id: user.id, name: user.name, role: user.role, linked_id: user.linked_id || null, class_id: user.class_id || null },
    JWT_SECRET,
    { expiresIn: '24h' }
  );
}

function findOrCreateOAuthUser(provider, profile) {
  const email = profile.email || null;
  const fallbackUsername = `${provider}_${profile.id}`.toLowerCase().replace(/[^a-z0-9_]/g, '');
  let user = email
    ? db.prepare('SELECT * FROM users WHERE email = ? OR username = ?').get(email, email)
    : db.prepare('SELECT * FROM users WHERE username = ?').get(fallbackUsername);

  if (!user) {
    const randomPassHash = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 10);
    const r = db.prepare('INSERT INTO users (name, username, email, password, role) VALUES (?, ?, ?, ?, ?)')
      .run(profile.name || fallbackUsername, email || fallbackUsername, email, randomPassHash, 'student');
    user = db.prepare('SELECT * FROM users WHERE id = ?').get(r.lastInsertRowid);
  }
  return user;
}

function getBaseUrl(req) {
  const proto = req.headers['x-forwarded-proto'] || req.protocol;
  return `${proto}://${req.get('host')}`;
}

function redirectWithOAuthSuccess(res, user) {
  const token = issueJwtForUser(user);
  const safeUser = {
    id: user.id, name: user.name, role: user.role, username: user.username,
    linked_id: user.linked_id || null, class_id: user.class_id || null
  };
  const encodedUser = Buffer.from(JSON.stringify(safeUser)).toString('base64url');
  res.redirect(`/?oauth_token=${encodeURIComponent(token)}&oauth_user=${encodeURIComponent(encodedUser)}`);
}

router.post('/login', (req, res) => {
  const { username, password, portal } = req.body;
  if (!username || !password)
    return res.status(400).json({ error: 'Username and password required' });
  const user = db.prepare('SELECT * FROM users WHERE username = ? OR email = ?').get(username, username);
  if (!user || !bcrypt.compareSync(password, user.password))
    return res.status(401).json({ error: 'Invalid credentials' });

  // Validate portal match when logging in from a specific role portal
  if (portal && user.role !== 'host') {
    if (portal === 'student' && user.role !== 'student')
      return res.status(403).json({ error: 'Please use a Student account on the Student Login page' });
    if (portal === 'teacher' && user.role !== 'teacher')
      return res.status(403).json({ error: 'Please use a Teacher account on the Teacher Login page' });
    if (portal === 'principal' && !['principal', 'admin'].includes(user.role))
      return res.status(403).json({ error: 'Only Principal / Admin accounts can login here' });
    if (portal === 'host')
      return res.status(403).json({ error: 'Only Host (Owner) accounts can access the Host Master Portal' });
  }

  const token = issueJwtForUser(user);
  res.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      role: user.role,
      username: user.username,
      linked_id: user.linked_id || null,
      class_id: user.class_id || null
    }
  });
});

router.post('/forgot-password', (req, res) => {
  const { username } = req.body;
  if (!username) return res.status(400).json({ error: 'Username is required' });
  const user = db.prepare('SELECT id, username, name FROM users WHERE username = ? OR email = ?').get(username, username);
  if (!user) return res.status(404).json({ error: 'No account found with this username' });

  const otp = String(Math.floor(100000 + Math.random() * 900000));
  resetOtps.set(user.username, { otp, expires: Date.now() + 15 * 60 * 1000 });
  res.json({
    message: `Verification OTP generated for ${user.name}. (Valid for 15 minutes)`,
    otp_preview: otp
  });
});

router.post('/reset-password', (req, res) => {
  const { username, otp, new_password } = req.body;
  if (!username || !otp || !new_password)
    return res.status(400).json({ error: 'Username, OTP, and new password are required' });
  if (new_password.length < 6)
    return res.status(400).json({ error: 'Password must be at least 6 characters' });

  const user = db.prepare('SELECT id, username FROM users WHERE username = ? OR email = ?').get(username, username);
  const key = user ? user.username : username;
  const entry = resetOtps.get(key);
  if (!entry || entry.otp !== String(otp).trim() || Date.now() > entry.expires)
    return res.status(400).json({ error: 'Invalid or expired OTP' });

  const hash = bcrypt.hashSync(new_password, 10);
  db.prepare('UPDATE users SET password = ? WHERE username = ?').run(hash, key);
  resetOtps.delete(key);
  res.json({ message: 'Password reset successfully! You can now login.' });
});

function getOAuthCreds(provider) {
  const envMap = {
    google: { id: process.env.GOOGLE_CLIENT_ID, secret: process.env.GOOGLE_CLIENT_SECRET },
    github: { id: process.env.GITHUB_CLIENT_ID, secret: process.env.GITHUB_CLIENT_SECRET },
    facebook: { id: process.env.FACEBOOK_APP_ID, secret: process.env.FACEBOOK_APP_SECRET },
    instagram: { id: process.env.INSTAGRAM_CLIENT_ID, secret: process.env.INSTAGRAM_CLIENT_SECRET }
  };
  const e = envMap[provider] || {};
  if (e.id) return { clientId: e.id, clientSecret: e.secret || '' };
  const row = db.prepare('SELECT client_id, client_secret FROM oauth_configs WHERE provider = ?').get(provider);
  return { clientId: row?.client_id || '', clientSecret: row?.client_secret || '' };
}

router.get('/oauth/status', (req, res) => {
  const g = getOAuthCreds('google');
  const gh = getOAuthCreds('github');
  const f = getOAuthCreds('facebook');
  const i = getOAuthCreds('instagram');
  res.json({
    google: Boolean(g.clientId && g.clientSecret),
    github: Boolean(gh.clientId && gh.clientSecret),
    facebook: Boolean(f.clientId && f.clientSecret),
    instagram: Boolean(i.clientId && i.clientSecret)
  });
});

router.get('/oauth/:provider', (req, res) => {
  const provider = req.params.provider.toLowerCase();
  const baseUrl = getBaseUrl(req);
  const redirectUri = `${baseUrl}/api/auth/oauth/${provider}/callback`;
  const creds = getOAuthCreds(provider);

  const configs = {
    google: {
      envKey: 'GOOGLE_CLIENT_ID & GOOGLE_CLIENT_SECRET',
      url: (id) => `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(id)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=openid%20email%20profile&access_type=offline`
    },
    github: {
      envKey: 'GITHUB_CLIENT_ID & GITHUB_CLIENT_SECRET',
      url: (id) => `https://github.com/login/oauth/authorize?client_id=${encodeURIComponent(id)}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=user:email`
    },
    facebook: {
      envKey: 'FACEBOOK_APP_ID & FACEBOOK_APP_SECRET',
      url: (id) => `https://www.facebook.com/v19.0/dialog/oauth?client_id=${encodeURIComponent(id)}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=email,public_profile`
    },
    instagram: {
      envKey: 'INSTAGRAM_CLIENT_ID & INSTAGRAM_CLIENT_SECRET',
      url: (id) => `https://api.instagram.com/oauth/authorize?client_id=${encodeURIComponent(id)}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=user_profile&response_type=code`
    }
  };

  const cfg = configs[provider];
  if (!cfg) return res.status(404).json({ error: 'Unknown OAuth provider' });
  if (!creds.clientId) {
    return res.status(501).json({
      configured: false,
      provider,
      envKey: cfg.envKey,
      redirectUri,
      error: `${provider.toUpperCase()} OAuth is not configured yet.`
    });
  }
  res.json({ configured: true, authUrl: cfg.url(creds.clientId) });
});

// Google OAuth Callback
router.get('/oauth/google/callback', async (req, res) => {
  try {
    const { code, error } = req.query;
    if (error || !code) return res.redirect('/?oauth_error=' + encodeURIComponent(error || 'Missing code'));
    const creds = getOAuthCreds('google');
    const redirectUri = `${getBaseUrl(req)}/api/auth/oauth/google/callback`;
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code, client_id: creds.clientId,
        client_secret: creds.clientSecret,
        redirect_uri: redirectUri, grant_type: 'authorization_code'
      })
    });
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) throw new Error(tokenData.error_description || 'Google token exchange failed');
    const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` }
    });
    const profile = await profileRes.json();
    const user = findOrCreateOAuthUser('google', { id: profile.id, name: profile.name, email: profile.email });
    redirectWithOAuthSuccess(res, user);
  } catch (e) {
    res.redirect('/?oauth_error=' + encodeURIComponent(e.message));
  }
});

// Facebook OAuth Callback
router.get('/oauth/facebook/callback', async (req, res) => {
  try {
    const { code, error } = req.query;
    if (error || !code) return res.redirect('/?oauth_error=' + encodeURIComponent(error || 'Missing code'));
    const creds = getOAuthCreds('facebook');
    const redirectUri = `${getBaseUrl(req)}/api/auth/oauth/facebook/callback`;
    const tokenRes = await fetch(`https://graph.facebook.com/v19.0/oauth/access_token?client_id=${encodeURIComponent(creds.clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&client_secret=${encodeURIComponent(creds.clientSecret)}&code=${encodeURIComponent(code)}`);
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) throw new Error(tokenData.error?.message || 'Facebook token exchange failed');
    const profileRes = await fetch(`https://graph.facebook.com/me?fields=id,name,email&access_token=${encodeURIComponent(tokenData.access_token)}`);
    const profile = await profileRes.json();
    const user = findOrCreateOAuthUser('facebook', { id: profile.id, name: profile.name, email: profile.email });
    redirectWithOAuthSuccess(res, user);
  } catch (e) {
    res.redirect('/?oauth_error=' + encodeURIComponent(e.message));
  }
});

// Instagram OAuth Callback
router.get('/oauth/instagram/callback', async (req, res) => {
  try {
    const { code, error } = req.query;
    if (error || !code) return res.redirect('/?oauth_error=' + encodeURIComponent(error || 'Missing code'));
    const creds = getOAuthCreds('instagram');
    const redirectUri = `${getBaseUrl(req)}/api/auth/oauth/instagram/callback`;
    const tokenRes = await fetch('https://api.instagram.com/oauth/access_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
        code
      })
    });
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) throw new Error(tokenData.error_message || 'Instagram token exchange failed');
    const profileRes = await fetch(`https://graph.instagram.com/me?fields=id,username&access_token=${encodeURIComponent(tokenData.access_token)}`);
    const profile = await profileRes.json();
    const user = findOrCreateOAuthUser('instagram', { id: profile.id, name: profile.username, email: null });
    redirectWithOAuthSuccess(res, user);
  } catch (e) {
    res.redirect('/?oauth_error=' + encodeURIComponent(e.message));
  }
});

// GitHub OAuth Callback (Free)
router.get('/oauth/github/callback', async (req, res) => {
  try {
    const { code, error } = req.query;
    if (error || !code) return res.redirect('/?oauth_error=' + encodeURIComponent(error || 'Missing code'));
    const creds = getOAuthCreds('github');
    const redirectUri = `${getBaseUrl(req)}/api/auth/oauth/github/callback`;
    const tokenRes = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({
        client_id: creds.clientId,
        client_secret: creds.clientSecret,
        code,
        redirect_uri: redirectUri
      })
    });
    const tokenData = await tokenRes.json();
    if (!tokenData.access_token) throw new Error(tokenData.error_description || 'GitHub token exchange failed');
    const profileRes = await fetch('https://api.github.com/user', {
      headers: { Authorization: `Bearer ${tokenData.access_token}`, 'User-Agent': 'SAGES-Devkar-App' }
    });
    const profile = await profileRes.json();
    let email = profile.email;
    if (!email) {
      const emailsRes = await fetch('https://api.github.com/user/emails', {
        headers: { Authorization: `Bearer ${tokenData.access_token}`, 'User-Agent': 'SAGES-Devkar-App' }
      });
      const emails = await emailsRes.json();
      if (Array.isArray(emails)) {
        const primary = emails.find(e => e.primary) || emails[0];
        email = primary?.email || null;
      }
    }
    const user = findOrCreateOAuthUser('github', { id: profile.id, name: profile.name || profile.login, email });
    redirectWithOAuthSuccess(res, user);
  } catch (e) {
    res.redirect('/?oauth_error=' + encodeURIComponent(e.message));
  }
});

router.post('/change-password', authenticate, (req, res) => {
  const { old_password, new_password } = req.body;
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!bcrypt.compareSync(old_password, user.password))
    return res.status(400).json({ error: 'Old password is incorrect' });
  const hash = bcrypt.hashSync(new_password, 10);
  db.prepare('UPDATE users SET password = ? WHERE id = ?').run(hash, req.user.id);
  res.json({ message: 'Password changed successfully' });
});

module.exports = router;
