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
  res.json(db.prepare('SELECT id, name, username, role, created_at FROM users ORDER BY role, name').all());
});

router.post('/users', authorize('admin'), (req, res) => {
  const bcrypt = require('bcryptjs');
  const { name, username, password, role } = req.body;
  if (!name || !username || !password || !role) return res.status(400).json({ error: 'All fields required' });
  try {
    const hash = bcrypt.hashSync(password, 10);
    const r = db.prepare('INSERT INTO users (name, username, password, role) VALUES (?,?,?,?)').run(name, username, hash, role);
    res.json({ id: r.lastInsertRowid, message: 'User created' });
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

module.exports = router;
