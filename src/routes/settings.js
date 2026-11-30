const router = require('express').Router();
const db = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

router.get('/', (req, res) => {
  res.json(db.prepare('SELECT * FROM school_settings WHERE id = 1').get());
});

router.put('/', authorize('admin'), (req, res) => {
  const { name, udise, address, email, phone, principal, academic_year } = req.body;
  db.prepare('UPDATE school_settings SET name=?, udise=?, address=?, email=?, phone=?, principal=?, academic_year=? WHERE id=1').run(name, udise, address, email, phone, principal, academic_year);
  res.json({ message: 'Settings updated successfully' });
});

router.get('/users', authorize('admin'), (req, res) => {
  res.json(db.prepare('SELECT id, name, username, role, linked_id, class_id, email, created_at FROM users ORDER BY role, name').all());
});

router.post('/users', authorize('admin'), (req, res) => {
  const bcrypt = require('bcryptjs');
  const { name, username, password, role, class_id, email } = req.body;
  if (!name || !username || !password || !role) return res.status(400).json({ error: 'All fields required' });
  if (role === 'host' && req.user.role !== 'host') return res.status(403).json({ error: 'Only Host can create another Host' });
  try {
    const hash = bcrypt.hashSync(password, 10);
    const r = db.prepare('INSERT INTO users (name, username, password, role, class_id, email) VALUES (?,?,?,?,?,?)').run(name, username, hash, role, class_id || null, email || null);
    res.json({ id: r.lastInsertRowid, message: 'User created' });
  } catch (e) {
    if (e.message.includes('UNIQUE')) return res.status(400).json({ error: 'Username already exists' });
    res.status(500).json({ error: e.message });
  }
});

router.put('/users/:id', authorize('admin'), (req, res) => {
  const bcrypt = require('bcryptjs');
  const { name, username, password, role, class_id, email } = req.body;
  if (!name || !username || !role) return res.status(400).json({ error: 'Name, username and role required' });
  if (role === 'host' && req.user.role !== 'host') return res.status(403).json({ error: 'Only Host can assign Host role' });
  try {
    if (password && password.trim()) {
      const hash = bcrypt.hashSync(password.trim(), 10);
      db.prepare('UPDATE users SET name=?, username=?, password=?, role=?, class_id=?, email=? WHERE id=?')
        .run(name, username, hash, role, class_id || null, email || null, req.params.id);
    } else {
      db.prepare('UPDATE users SET name=?, username=?, role=?, class_id=?, email=? WHERE id=?')
        .run(name, username, role, class_id || null, email || null, req.params.id);
    }
    res.json({ message: 'User updated successfully' });
  } catch (e) {
    if (e.message.includes('UNIQUE')) return res.status(400).json({ error: 'Username already exists' });
    res.status(500).json({ error: e.message });
  }
});

router.delete('/users/:id', authorize('admin'), (req, res) => {
  if (parseInt(req.params.id) === req.user.id) return res.status(400).json({ error: 'Cannot delete yourself' });
  db.prepare('DELETE FROM users WHERE id = ?').run(req.params.id);
  res.json({ message: 'User deleted' });
});

router.get('/oauth', authorize('admin'), (req, res) => {
  const rows = db.prepare(`SELECT provider, client_id, CASE WHEN client_secret != '' THEN 1 ELSE 0 END as has_secret FROM oauth_configs`).all();
  const map = {};
  rows.forEach(r => { map[r.provider] = { client_id: r.client_id, has_secret: Boolean(r.has_secret) }; });
  res.json(map);
});

router.put('/oauth', authorize('admin'), (req, res) => {
  const providers = ['google', 'github', 'facebook', 'instagram'];
  const upsert = db.prepare(`
    INSERT INTO oauth_configs (provider, client_id, client_secret) VALUES (?, ?, ?)
    ON CONFLICT(provider) DO UPDATE SET
      client_id = excluded.client_id,
      client_secret = CASE WHEN excluded.client_secret != '' THEN excluded.client_secret ELSE oauth_configs.client_secret END
  `);
  providers.forEach(p => {
    const cfg = req.body[p];
    if (cfg) upsert.run(p, (cfg.client_id || '').trim(), (cfg.client_secret || '').trim());
  });
  res.json({ message: 'Social OAuth credentials saved!' });
});

module.exports = router;
