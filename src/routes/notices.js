const router = require('express').Router();
const db = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

router.get('/', (req, res) => {
  const { category } = req.query;
  let q = 'SELECT n.*, u.name as posted_by_name FROM notices n LEFT JOIN users u ON n.posted_by = u.id WHERE 1=1';
  const params = [];
  if (category) { q += ' AND n.category = ?'; params.push(category); }
  res.json(db.prepare(q + ' ORDER BY n.created_at DESC').all(...params));
});

router.post('/', authorize('admin', 'teacher'), (req, res) => {
  const { title, content, category, priority, expires_at } = req.body;
  if (!title) return res.status(400).json({ error: 'Title required' });
  const r = db.prepare('INSERT INTO notices (title, content, category, priority, posted_by, expires_at) VALUES (?,?,?,?,?,?)').run(title, content || null, category || 'General', priority || 'normal', req.user.id, expires_at || null);
  res.json({ id: r.lastInsertRowid, message: 'Notice posted' });
});

router.put('/:id', authorize('admin', 'teacher'), (req, res) => {
  const { title, content, category, priority, expires_at } = req.body;
  db.prepare('UPDATE notices SET title=?, content=?, category=?, priority=?, expires_at=? WHERE id=?').run(title, content, category, priority, expires_at, req.params.id);
  res.json({ message: 'Notice updated' });
});

router.delete('/:id', authorize('admin'), (req, res) => {
  db.prepare('DELETE FROM notices WHERE id = ?').run(req.params.id);
  res.json({ message: 'Notice deleted' });
});

module.exports = router;
