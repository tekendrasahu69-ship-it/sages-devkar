const router = require('express').Router();
const db = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

router.get('/', (req, res) => {
  const { class_id } = req.query;
  let q = `
    SELECT h.*, c.name as class_name, c.section,
      COALESCE(t.name, u.name) as teacher_name
    FROM homework h
    LEFT JOIN classes c ON h.class_id = c.id
    LEFT JOIN teachers t ON h.teacher_id = t.id
    LEFT JOIN users u ON h.user_id = u.id
    WHERE 1=1
  `;
  const params = [];
  if (class_id) { q += ' AND h.class_id = ?'; params.push(class_id); }
  else if (req.user.role === 'student' && req.user.class_id) {
    q += ' AND h.class_id = ?'; params.push(req.user.class_id);
  }
  q += ' ORDER BY h.created_at DESC';
  res.json(db.prepare(q).all(...params));
});

router.post('/', (req, res, next) => {
  if (!['teacher', 'host'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Only Teachers or Host can assign homework (Principal has view-only access)' });
  }
  next();
}, (req, res) => {
  const { class_id, subject, title, description, due_date } = req.body;
  if (!class_id || !subject || !title) return res.status(400).json({ error: 'class_id, subject and title required' });
  const r = db.prepare(`
    INSERT INTO homework (class_id, teacher_id, user_id, subject, title, description, due_date)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(class_id, req.user.linked_id || null, req.user.id, subject, title, description || null, due_date || null);
  res.json({ id: r.lastInsertRowid, message: 'Homework assigned successfully' });
});

router.delete('/:id', (req, res, next) => {
  if (!['teacher', 'host'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Only Teachers or Host can delete homework' });
  }
  next();
}, (req, res) => {
  db.prepare('DELETE FROM homework WHERE id = ?').run(req.params.id);
  res.json({ message: 'Homework deleted' });
});

module.exports = router;
