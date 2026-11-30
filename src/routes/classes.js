const router = require('express').Router();
const db = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

router.get('/', (req, res) => {
  const rows = db.prepare(`
    SELECT c.*, t.name as teacher_name,
      (SELECT COUNT(*) FROM students s WHERE s.class_id = c.id AND s.status = 'active') as student_count
    FROM classes c LEFT JOIN teachers t ON c.class_teacher_id = t.id
    ORDER BY CAST(REPLACE(c.name, 'Class ', '') AS INTEGER), c.section
  `).all();
  res.json(rows);
});

router.post('/', authorize('admin'), (req, res) => {
  const { name, section, class_teacher_id } = req.body;
  if (!name) return res.status(400).json({ error: 'Class name required' });
  const r = db.prepare('INSERT INTO classes (name, section, class_teacher_id) VALUES (?,?,?)').run(name, section || 'A', class_teacher_id || null);
  res.json({ id: r.lastInsertRowid, message: 'Class added' });
});

router.put('/:id', authorize('admin'), (req, res) => {
  const { name, section, class_teacher_id } = req.body;
  db.prepare('UPDATE classes SET name=?, section=?, class_teacher_id=? WHERE id=?').run(name, section, class_teacher_id || null, req.params.id);
  res.json({ message: 'Class updated' });
});

router.delete('/:id', authorize('admin'), (req, res) => {
  const count = db.prepare(`SELECT COUNT(*) as c FROM students WHERE class_id = ? AND status = 'active'`).get(req.params.id);
  if (count.c > 0) return res.status(400).json({ error: 'Class has active students. Transfer students first.' });
  db.prepare('DELETE FROM classes WHERE id = ?').run(req.params.id);
  res.json({ message: 'Class deleted' });
});

module.exports = router;
