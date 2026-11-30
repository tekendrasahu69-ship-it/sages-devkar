const router = require('express').Router();
const db = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

router.get('/', (req, res) => {
  const { type, class_id, status } = req.query;
  let q = `
    SELECT m.*, c.name as class_name, c.section, u.name as organizer_name
    FROM meetings m
    LEFT JOIN classes c ON m.class_id = c.id
    LEFT JOIN users u ON m.organizer_id = u.id
    WHERE 1=1
  `;
  const params = [];
  if (type) { q += ' AND m.type = ?'; params.push(type); }
  if (class_id) { q += ' AND (m.class_id = ? OR m.class_id IS NULL)'; params.push(class_id); }
  if (status) { q += ' AND m.status = ?'; params.push(status); }
  // Students only see PTM / student meetings (for their class or general)
  if (req.user.role === 'student') {
    q += ` AND m.type IN ('ptm', 'student', 'other')`;
  }
  q += ' ORDER BY m.meeting_date DESC, m.id DESC';
  res.json(db.prepare(q).all(...params));
});

router.post('/', authorize('admin', 'teacher'), (req, res) => {
  const { title, type, meeting_date, meeting_time, venue, class_id, agenda, notes } = req.body;
  if (!title || !meeting_date) return res.status(400).json({ error: 'Title and meeting_date required' });
  const r = db.prepare(`
    INSERT INTO meetings (title, type, meeting_date, meeting_time, venue, class_id, agenda, organizer_id, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(title, type || 'ptm', meeting_date, meeting_time || null, venue || null, class_id || null, agenda || null, req.user.id, notes || null);
  res.json({ id: r.lastInsertRowid, message: 'Meeting scheduled successfully' });
});

router.put('/:id', authorize('admin', 'teacher'), (req, res) => {
  const { title, type, meeting_date, meeting_time, venue, class_id, agenda, status, notes } = req.body;
  db.prepare(`
    UPDATE meetings SET title=?, type=?, meeting_date=?, meeting_time=?, venue=?, class_id=?, agenda=?, status=?, notes=?
    WHERE id=?
  `).run(title, type, meeting_date, meeting_time || null, venue || null, class_id || null, agenda || null, status || 'scheduled', notes || null, req.params.id);
  res.json({ message: 'Meeting updated' });
});

router.delete('/:id', authorize('admin', 'teacher'), (req, res) => {
  db.prepare('DELETE FROM meetings WHERE id = ?').run(req.params.id);
  res.json({ message: 'Meeting deleted' });
});

module.exports = router;
