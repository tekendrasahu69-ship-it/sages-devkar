const router = require('express').Router();
const db = require('../db/database');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const JWT_SECRET = process.env.JWT_SECRET || 'sages_secret';
const { authenticate } = require('../middleware/auth');

// In-memory OTP store for Forgot Password (15 min TTL)
const resetOtps = new Map();

router.post('/login', (req, res) => {
  const { username, password } = req.body;
  if (!username || !password)
    return res.status(400).json({ error: 'Username and password required' });
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (!user || !bcrypt.compareSync(password, user.password))
    return res.status(401).json({ error: 'Invalid credentials' });
  const token = jwt.sign(
    { id: user.id, name: user.name, role: user.role, linked_id: user.linked_id || null, class_id: user.class_id || null },
    JWT_SECRET,
    { expiresIn: '24h' }
  );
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
  const user = db.prepare('SELECT id, username, name FROM users WHERE username = ?').get(username);
  if (!user) return res.status(404).json({ error: 'No account found with this username' });

  const otp = String(Math.floor(100000 + Math.random() * 900000));
  resetOtps.set(username, { otp, expires: Date.now() + 15 * 60 * 1000 });
  res.json({
    message: `Verification OTP generated for ${user.name}. (Valid for 15 minutes)`,
    otp_preview: otp // Shown when SMTP email is not configured
  });
});

router.post('/reset-password', (req, res) => {
  const { username, otp, new_password } = req.body;
  if (!username || !otp || !new_password)
    return res.status(400).json({ error: 'Username, OTP, and new password are required' });
  if (new_password.length < 6)
    return res.status(400).json({ error: 'Password must be at least 6 characters' });

  const entry = resetOtps.get(username);
  if (!entry || entry.otp !== String(otp).trim() || Date.now() > entry.expires)
    return res.status(400).json({ error: 'Invalid or expired OTP' });

  const hash = bcrypt.hashSync(new_password, 10);
  db.prepare('UPDATE users SET password = ? WHERE username = ?').run(hash, username);
  resetOtps.delete(username);
  res.json({ message: 'Password reset successfully! You can now login.' });
});

router.get('/oauth/status', (req, res) => {
  res.json({
    google: Boolean(process.env.GOOGLE_CLIENT_ID),
    apple: Boolean(process.env.APPLE_CLIENT_ID),
    facebook: Boolean(process.env.FACEBOOK_APP_ID),
    instagram: Boolean(process.env.INSTAGRAM_CLIENT_ID)
  });
});

router.get('/oauth/:provider', (req, res) => {
  const provider = req.params.provider.toLowerCase();
  const baseUrl = `${req.protocol}://${req.get('host')}`;
  const redirectUri = `${baseUrl}/api/auth/oauth/${provider}/callback`;

  const configs = {
    google: {
      clientId: process.env.GOOGLE_CLIENT_ID,
      envKey: 'GOOGLE_CLIENT_ID',
      url: (id) => `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(id)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=openid%20email%20profile`
    },
    apple: {
      clientId: process.env.APPLE_CLIENT_ID,
      envKey: 'APPLE_CLIENT_ID',
      url: (id) => `https://appleid.apple.com/auth/authorize?client_id=${encodeURIComponent(id)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=name%20email`
    },
    facebook: {
      clientId: process.env.FACEBOOK_APP_ID,
      envKey: 'FACEBOOK_APP_ID',
      url: (id) => `https://www.facebook.com/v19.0/dialog/oauth?client_id=${encodeURIComponent(id)}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=email,public_profile`
    },
    instagram: {
      clientId: process.env.INSTAGRAM_CLIENT_ID,
      envKey: 'INSTAGRAM_CLIENT_ID',
      url: (id) => `https://api.instagram.com/oauth/authorize?client_id=${encodeURIComponent(id)}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=user_profile&response_type=code`
    }
  };

  const cfg = configs[provider];
  if (!cfg) return res.status(404).json({ error: 'Unknown OAuth provider' });
  if (!cfg.clientId) {
    return res.status(501).json({
      configured: false,
      provider,
      envKey: cfg.envKey,
      redirectUri,
      error: `${provider.toUpperCase()} OAuth is not configured yet. Add ${cfg.envKey} to .env and register redirect URI: ${redirectUri}`
    });
  }
  res.json({ configured: true, authUrl: cfg.url(cfg.clientId) });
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
