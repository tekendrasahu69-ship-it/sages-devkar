const router = require('express').Router();
const db = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

router.get('/', (req, res) => {
  const { class_id } = req.query;
  if (!class_id) return res.status(400).json({ error: 'class_id required' });
  const rows = db.prepare('SELECT t.*, tc.name as teacher_name FROM timetable t LEFT JOIN teachers tc ON t.teacher_id = tc.id WHERE t.class_id = ? ORDER BY t.day, t.period').all(class_id);
  const slots = {};
  rows.forEach(r => {
    slots[`${r.period}_${r.day}`] = { subject: r.subject || '', teacher: r.teacher_name || r.start_time || '' };
  });
  res.json(slots);
});

router.post('/', authorize('admin'), (req, res) => {
  const { class_id, slots, day, period, subject, teacher_id, start_time, end_time } = req.body;
  if (!class_id) return res.status(400).json({ error: 'class_id required' });

  if (slots && typeof slots === 'object') {
    const del = db.prepare('DELETE FROM timetable WHERE class_id = ?');
    const ins = db.prepare('INSERT INTO timetable (class_id, day, period, subject, teacher_id, start_time) VALUES (?,?,?,?,?,?)');
    const tx = db.transaction(() => {
      del.run(class_id);
      Object.entries(slots).forEach(([key, val]) => {
        if (!val || !val.subject) return;
        const [p, d] = key.split('_');
        const tRow = val.teacher ? db.prepare('SELECT id FROM teachers WHERE name = ?').get(val.teacher) : null;
        ins.run(class_id, String(d), parseInt(p), val.subject, tRow ? tRow.id : null, val.teacher || null);
      });
    });
    tx();
    return res.json({ message: 'Timetable updated' });
  }

  if (!day || period === undefined) return res.status(400).json({ error: 'day and period required' });
  db.prepare('INSERT OR REPLACE INTO timetable (class_id, day, period, subject, teacher_id, start_time, end_time) VALUES (?,?,?,?,?,?,?)')
    .run(class_id, day, period, subject || null, teacher_id || null, start_time || null, end_time || null);
  res.json({ message: 'Timetable slot saved' });
});

router.delete('/:id', authorize('admin'), (req, res) => {
  db.prepare('DELETE FROM timetable WHERE id = ?').run(req.params.id);
  res.json({ message: 'Slot deleted' });
});

module.exports = router;
