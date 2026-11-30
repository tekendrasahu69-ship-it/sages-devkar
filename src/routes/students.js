const router = require('express').Router();
const db = require('../db/database');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

function generateStudentCreds(studentId) {
  const year = new Date().getFullYear();
  const suffix = String(studentId).padStart(4, '0');
  const uid = `SAGES-${year}-${suffix}`;
  const rawPass = 'SG' + crypto.randomBytes(3).toString('hex').toUpperCase();
  return { uid, rawPass };
}

router.get('/', (req, res) => {
  const { class_id, search, status } = req.query;
  let q = 'SELECT s.*, c.name as class_name, c.section FROM students s LEFT JOIN classes c ON s.class_id = c.id WHERE 1=1';
  const params = [];
  if (req.user.role === 'student') {
    q += ' AND s.id = ?';
    params.push(req.user.linked_id || -1);
  }
  if (class_id) { q += ' AND s.class_id = ?'; params.push(class_id); }
  if (status) { q += ' AND s.status = ?'; params.push(status); }
  else { q += ` AND s.status = 'active'`; }
  if (search) {
    q += ' AND (s.name LIKE ? OR s.admission_no LIKE ? OR s.roll_no LIKE ? OR s.father_name LIKE ? OR s.student_uid LIKE ?)';
    params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
  }
  q += ' ORDER BY c.name, CAST(s.roll_no AS INTEGER), s.name';
  res.json(db.prepare(q).all(...params));
});

router.get('/:id', (req, res) => {
  if (req.user.role === 'student' && parseInt(req.params.id) !== req.user.linked_id) {
    return res.status(403).json({ error: 'Access denied: You can only view your own profile' });
  }
  const s = db.prepare('SELECT s.*, c.name as class_name, c.section FROM students s LEFT JOIN classes c ON s.class_id = c.id WHERE s.id = ?').get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Student not found' });
  res.json(s);
});

router.post('/', authorize('admin', 'teacher'), (req, res) => {
  const { name, admission_no, roll_no, class_id, dob, gender, category, father_name, mother_name, guardian_phone, address, aadhar, admission_date } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });
  try {
    const r = db.prepare(`INSERT INTO students (name, admission_no, roll_no, class_id, dob, gender, category, father_name, mother_name, guardian_phone, address, aadhar, admission_date) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
      .run(name, admission_no || null, roll_no || null, class_id || null, dob || null, gender || null, category || 'General', father_name || null, mother_name || null, guardian_phone || null, address || null, aadhar || null, admission_date || null);
    const sid = r.lastInsertRowid;

    // Auto-generate unique Student Login ID & Password (accessible only by Student & Host)
    const { uid, rawPass } = generateStudentCreds(sid);
    const hash = bcrypt.hashSync(rawPass, 10);
    const uRes = db.prepare('INSERT INTO users (name, username, password, role, linked_id, class_id) VALUES (?,?,?,?,?,?)')
      .run(name, uid, hash, 'student', sid, class_id || null);
    db.prepare('UPDATE students SET student_uid = ?, user_id = ? WHERE id = ?').run(uid, uRes.lastInsertRowid, sid);

    res.json({
      id: sid,
      student_uid: uid,
      generated_username: uid,
      generated_password: rawPass,
      message: `Student added! Unique ID: ${uid}`
    });
  } catch (e) {
    if (e.message.includes('UNIQUE')) return res.status(400).json({ error: 'Admission number already exists' });
    res.status(500).json({ error: e.message });
  }
});

// ONLY Host (Owner) can reset or regenerate a student's unique login credentials
router.post('/:id/reset-credentials', (req, res) => {
  if (req.user.role !== 'host') {
    return res.status(403).json({ error: 'Strictly restricted: Only Host (Owner) or the Student themselves can manage credentials' });
  }
  const s = db.prepare('SELECT * FROM students WHERE id = ?').get(req.params.id);
  if (!s) return res.status(404).json({ error: 'Student not found' });

  const uid = s.student_uid || generateStudentCreds(s.id).uid;
  const rawPass = req.body?.custom_password || ('SG' + crypto.randomBytes(3).toString('hex').toUpperCase());
  const hash = bcrypt.hashSync(rawPass, 10);

  const existingUser = db.prepare('SELECT id FROM users WHERE linked_id = ? AND role = ?').get(s.id, 'student');
  if (existingUser) {
    db.prepare('UPDATE users SET username = ?, password = ?, class_id = ? WHERE id = ?').run(uid, hash, s.class_id || null, existingUser.id);
  } else {
    const uRes = db.prepare('INSERT INTO users (name, username, password, role, linked_id, class_id) VALUES (?,?,?,?,?,?)')
      .run(s.name, uid, hash, 'student', s.id, s.class_id || null);
    db.prepare('UPDATE students SET student_uid = ?, user_id = ? WHERE id = ?').run(uid, uRes.lastInsertRowid, s.id);
  }
  res.json({ student_uid: uid, username: uid, password: rawPass, message: 'Unique credentials updated' });
});

router.put('/:id', authorize('admin', 'teacher'), (req, res) => {
  const { name, admission_no, roll_no, class_id, dob, gender, category, father_name, mother_name, guardian_phone, address, aadhar, admission_date, status } = req.body;
  db.prepare(`UPDATE students SET name=?, admission_no=?, roll_no=?, class_id=?, dob=?, gender=?, category=?, father_name=?, mother_name=?, guardian_phone=?, address=?, aadhar=?, admission_date=?, status=? WHERE id=?`)
    .run(name, admission_no, roll_no, class_id, dob, gender, category || 'General', father_name, mother_name, guardian_phone, address, aadhar, admission_date, status || 'active', req.params.id);
  db.prepare('UPDATE users SET name = ?, class_id = ? WHERE linked_id = ? AND role = ?').run(name, class_id || null, req.params.id, 'student');
  res.json({ message: 'Student updated successfully' });
});

router.delete('/:id', authorize('admin'), (req, res) => {
  db.prepare(`UPDATE students SET status = 'inactive' WHERE id = ?`).run(req.params.id);
  res.json({ message: 'Student deactivated' });
});

router.get('/:id/attendance', (req, res) => {
  if (req.user.role === 'student' && parseInt(req.params.id) !== req.user.linked_id) {
    return res.status(403).json({ error: 'Access denied: Private student record' });
  }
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
