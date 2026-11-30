const router = require('express').Router();
const db = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

router.get('/', (req, res) => {
  const { class_id, date } = req.query;
  if (!class_id || !date) return res.status(400).json({ error: 'class_id and date required' });
  const students = db.prepare(`SELECT id, name, roll_no FROM students WHERE class_id = ? AND status = 'active' ORDER BY CAST(roll_no AS INTEGER), name`).all(class_id);
  const records = db.prepare('SELECT * FROM attendance WHERE class_id = ? AND date = ?').all(class_id, date);
  const map = {};
  records.forEach(r => map[r.student_id] = r.status);
  res.json(students.map(s => ({ ...s, attendance_status: map[s.id] || null })));
});

router.post('/bulk', authorize('admin', 'teacher'), (req, res) => {
  const { class_id, date, records } = req.body;
  if (!class_id || !date || !records) return res.status(400).json({ error: 'class_id, date, records required' });
  const stmt = db.prepare('INSERT OR REPLACE INTO attendance (student_id, date, status, class_id, marked_by) VALUES (?,?,?,?,?)');
  const insert = db.transaction(() => records.forEach(r => stmt.run(r.student_id, date, r.status, class_id, req.user.id)));
  insert();
  res.json({ message: `Attendance saved for ${records.length} students` });
});

router.get('/summary', (req, res) => {
  const { class_id, month, year } = req.query;
  if (!class_id || !month || !year) return res.status(400).json({ error: 'class_id, month, year required' });
  const data = db.prepare(`
    SELECT s.id, s.name, s.roll_no,
      COUNT(CASE WHEN a.status='present' THEN 1 END) as present,
      COUNT(CASE WHEN a.status='absent' THEN 1 END) as absent,
      COUNT(CASE WHEN a.status='late' THEN 1 END) as late,
      COUNT(a.id) as total_days
    FROM students s
    LEFT JOIN attendance a ON s.id = a.student_id
      AND strftime('%m', a.date) = ? AND strftime('%Y', a.date) = ?
    WHERE s.class_id = ? AND s.status = 'active'
    GROUP BY s.id ORDER BY CAST(s.roll_no AS INTEGER), s.name
  `).all(String(month).padStart(2, '0'), String(year), class_id);
  res.json(data);
});

router.get('/today', (req, res) => {
  const today = new Date().toISOString().split('T')[0];
  const data = db.prepare(`
    SELECT c.id as class_id, c.name as class_name, c.section,
      COUNT(DISTINCT s.id) as total_students,
      COUNT(CASE WHEN a.status='present' THEN 1 END) as present,
      COUNT(CASE WHEN a.status='absent' THEN 1 END) as absent
    FROM classes c
    LEFT JOIN students s ON s.class_id = c.id AND s.status = 'active'
    LEFT JOIN attendance a ON a.student_id = s.id AND a.date = ?
    GROUP BY c.id ORDER BY c.name, c.section
  `).all(today);
  res.json(data);
});

module.exports = router;
