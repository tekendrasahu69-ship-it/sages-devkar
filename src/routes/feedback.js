const router = require('express').Router();
const db = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

router.get('/', (req, res) => {
  let q = 'SELECT * FROM feedback WHERE 1=1';
  const params = [];
  if (!['admin', 'principal', 'host'].includes(req.user.role)) {
    q += ' AND user_id = ?';
    params.push(req.user.id);
  }
  res.json(db.prepare(q + ' ORDER BY created_at DESC').all(...params));
});

router.post('/', (req, res) => {
  const { category, subject, message } = req.body;
  if (!subject || !message) return res.status(400).json({ error: 'Subject and message required' });
  const r = db.prepare('INSERT INTO feedback (user_id, sender_name, sender_role, category, subject, message) VALUES (?,?,?,?,?,?)')
    .run(req.user.id, req.user.name, req.user.role, category || 'General', subject, message);
  res.json({ id: r.lastInsertRowid, message: 'Submitted successfully' });
});

router.put('/:id/resolve', authorize('admin'), (req, res) => {
  const { reply } = req.body;
  db.prepare(`UPDATE feedback SET status = 'resolved', reply = ? WHERE id = ?`).run(reply || 'Resolved by Administration', req.params.id);
  res.json({ message: 'Marked resolved' });
});

module.exports = router;
