const router = require('express').Router();
const db = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

router.get('/', (req, res) => {
  const { class_id } = req.query;
  let q = 'SELECT e.*, c.name as class_name, c.section FROM exams e LEFT JOIN classes c ON e.class_id = c.id WHERE 1=1';
  const params = [];
  if (class_id) { q += ' AND e.class_id = ?'; params.push(class_id); }
  res.json(db.prepare(q + ' ORDER BY e.exam_date DESC, e.created_at DESC').all(...params));
});

router.post('/', authorize('admin', 'teacher'), (req, res) => {
  const { name, type, class_id, subject, exam_date, max_marks } = req.body;
  if (!name) return res.status(400).json({ error: 'Exam name required' });
  const r = db.prepare('INSERT INTO exams (name, type, class_id, subject, exam_date, max_marks) VALUES (?,?,?,?,?,?)').run(name, type || 'unit_test', class_id || null, subject || null, exam_date || null, max_marks || 100);
  res.json({ id: r.lastInsertRowid, message: 'Exam created' });
});

router.put('/:id', authorize('admin', 'teacher'), (req, res) => {
  const { name, type, class_id, subject, exam_date, max_marks } = req.body;
  db.prepare('UPDATE exams SET name=?, type=?, class_id=?, subject=?, exam_date=?, max_marks=? WHERE id=?').run(name, type, class_id, subject, exam_date, max_marks, req.params.id);
  res.json({ message: 'Exam updated' });
});

router.delete('/:id', authorize('admin'), (req, res) => {
  db.prepare('DELETE FROM results WHERE exam_id = ?').run(req.params.id);
  db.prepare('DELETE FROM exams WHERE id = ?').run(req.params.id);
  res.json({ message: 'Exam deleted' });
});

router.get('/:id/results', (req, res) => {
  const exam = db.prepare('SELECT * FROM exams WHERE id = ?').get(req.params.id);
  if (!exam) return res.status(404).json({ error: 'Exam not found' });
  const students = db.prepare(`
    SELECT s.id, s.name, s.roll_no, r.marks_obtained, r.grade, r.remarks
    FROM students s
    LEFT JOIN results r ON s.id = r.student_id AND r.exam_id = ?
    WHERE s.class_id = ? AND s.status = 'active'
    ORDER BY CAST(s.roll_no AS INTEGER), s.name
  `).all(req.params.id, exam.class_id);
  res.json({ exam, students });
});

// Teachers & Host enter marks; Principal is view-only
router.post('/:id/results', (req, res, next) => {
  if (!['teacher', 'host'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Only Teachers or Host can enter marks (Principal has view-only access)' });
  }
  next();
}, (req, res) => {
  const exam = db.prepare('SELECT * FROM exams WHERE id = ?').get(req.params.id);
  if (!exam) return res.status(404).json({ error: 'Exam not found' });
  const { records } = req.body;
  const stmt = db.prepare('INSERT OR REPLACE INTO results (exam_id, student_id, marks_obtained, grade, remarks) VALUES (?,?,?,?,?)');
  const insert = db.transaction(() => {
    records.forEach(r => {
      if (r.marks_obtained === null || r.marks_obtained === undefined || r.marks_obtained === '') return;
      const pct = (parseFloat(r.marks_obtained) / exam.max_marks) * 100;
      let grade = 'F';
      if (pct >= 90) grade = 'A+';
      else if (pct >= 80) grade = 'A';
      else if (pct >= 70) grade = 'B+';
      else if (pct >= 60) grade = 'B';
      else if (pct >= 50) grade = 'C';
      else if (pct >= 33) grade = 'D';
      stmt.run(req.params.id, r.student_id, r.marks_obtained, grade, r.remarks || '');
    });
  });
  insert();
  res.json({ message: 'Results saved successfully' });
});

module.exports = router;
