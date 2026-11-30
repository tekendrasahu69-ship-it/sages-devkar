const router = require('express').Router();
const db = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

router.get('/', (req, res) => {
  const { class_id, search, status } = req.query;
  let q = 'SELECT s.*, c.name as class_name, c.section FROM students s LEFT JOIN classes c ON s.class_id = c.id WHERE 1=1';
  const params = [];
  if (class_id) { q += ' AND s.class_id = ?'; params.push(class_id); }
  if (status) { q += ' AND s.status = ?'; params.push(status); }
  else { q += ` AND s.status = 'active'`; }
  if (search) {
    q += ' AND (s.name LIKE ? OR s.admission_no LIKE ? OR s.roll_no LIKE ? OR s.father_name LIKE ?)';
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  q += ' ORDER BY c.name, CAST(s.roll_no AS INTEGER), s.name';
  res.json(db.prepare(q).all(...params));
});

router.get('/:id', (req, res) => {
  const s = db.prepare('SELECT s.*, c.name as class_name, c.section FROM students s LEFT JOIN classes c ON s.class_id = c.id WHERE s.id = ?').get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Student not found' });
  res.json(s);
});

router.post('/', authorize('admin', 'teacher'), (req, res) => {
  const { name, admission_no, roll_no, class_id, dob, gender, category, father_name, mother_name, guardian_phone, address, aadhar, admission_date } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });
  try {
    const r = db.prepare(`INSERT INTO students (name, admission_no, roll_no, class_id, dob, gender, category, father_name, mother_name, guardian_phone, address, aadhar, admission_date) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(name, admission_no || null, roll_no || null, class_id || null, dob || null, gender || null, category || 'General', father_name || null, mother_name || null, guardian_phone || null, address || null, aadhar || null, admission_date || null);
    res.json({ id: r.lastInsertRowid, message: 'Student added successfully' });
  } catch (e) {
    if (e.message.includes('UNIQUE')) return res.status(400).json({ error: 'Admission number already exists' });
    res.status(500).json({ error: e.message });
  }
});

router.put('/:id', authorize('admin', 'teacher'), (req, res) => {
  const { name, admission_no, roll_no, class_id, dob, gender, category, father_name, mother_name, guardian_phone, address, aadhar, admission_date, status } = req.body;
  db.prepare(`UPDATE students SET name=?, admission_no=?, roll_no=?, class_id=?, dob=?, gender=?, category=?, father_name=?, mother_name=?, guardian_phone=?, address=?, aadhar=?, admission_date=?, status=? WHERE id=?`).run(name, admission_no, roll_no, class_id, dob, gender, category || 'General', father_name, mother_name, guardian_phone, address, aadhar, admission_date, status || 'active', req.params.id);
  res.json({ message: 'Student updated successfully' });
});

router.delete('/:id', authorize('admin'), (req, res) => {
  db.prepare(`UPDATE students SET status = 'inactive' WHERE id = ?`).run(req.params.id);
  res.json({ message: 'Student deactivated' });
});

router.get('/:id/attendance', (req, res) => {
  const { month, year } = req.query;
  let q = 'SELECT * FROM attendance WHERE student_id = ?';
  const params = [req.params.id];
  if (month && year) {
    q += ` AND strftime('%m', date) = ? AND strftime('%Y', date) = ?`;
    params.push(String(month).padStart(2, '0'), year);
  }
  res.json(db.prepare(q + ' ORDER BY date').all(...params));
});

module.exports = router;
