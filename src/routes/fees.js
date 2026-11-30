const router = require('express').Router();
const db = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

router.get('/', (req, res) => {
  const { student_id, status, month, year } = req.query;
  let q = `SELECT f.*, s.name as student_name, s.admission_no, c.name as class_name, c.section
    FROM fees f JOIN students s ON f.student_id = s.id LEFT JOIN classes c ON s.class_id = c.id WHERE 1=1`;
  const params = [];
  if (req.user.role === 'student') {
    q += ' AND f.student_id = ?';
    params.push(req.user.linked_id || -1);
  }
  if (student_id && req.user.role !== 'student') { q += ' AND f.student_id = ?'; params.push(student_id); }
  if (status) { q += ' AND f.status = ?'; params.push(status); }
  if (month) { q += ' AND f.month = ?'; params.push(month); }
  if (year) { q += ' AND f.year = ?'; params.push(year); }
  res.json(db.prepare(q + ' ORDER BY f.created_at DESC').all(...params));
});

router.post('/', authorize('admin'), (req, res) => {
  const { student_id, amount, fee_type, month, year, status, paid_date, receipt_no } = req.body;
  if (!student_id || !amount) return res.status(400).json({ error: 'student_id and amount required' });
  const r = db.prepare('INSERT INTO fees (student_id, amount, fee_type, month, year, status, paid_date, receipt_no, collected_by) VALUES (?,?,?,?,?,?,?,?,?)').run(student_id, amount, fee_type || 'tuition', month || null, year || null, status || 'pending', paid_date || null, receipt_no || null, req.user.id);
  res.json({ id: r.lastInsertRowid, message: 'Fee record added' });
});

router.put('/:id', authorize('admin'), (req, res) => {
  const { amount, fee_type, month, year, status, paid_date, receipt_no } = req.body;
  db.prepare('UPDATE fees SET amount=?, fee_type=?, month=?, year=?, status=?, paid_date=?, receipt_no=?, collected_by=? WHERE id=?').run(amount, fee_type, month, year, status, paid_date, receipt_no, req.user.id, req.params.id);
  res.json({ message: 'Fee updated successfully' });
});

router.delete('/:id', authorize('admin'), (req, res) => {
  db.prepare('DELETE FROM fees WHERE id = ?').run(req.params.id);
  res.json({ message: 'Fee record deleted' });
});

router.get('/summary', (req, res) => {
  const { year } = req.query;
  const data = db.prepare(`
    SELECT 
      SUM(CASE WHEN status='paid' THEN amount ELSE 0 END) as total_collected,
      SUM(CASE WHEN status='pending' THEN amount ELSE 0 END) as total_pending,
      COUNT(CASE WHEN status='paid' THEN 1 END) as paid_count,
      COUNT(CASE WHEN status='pending' THEN 1 END) as pending_count,
      COUNT(*) as total_records
    FROM fees WHERE 1=1 ${year ? 'AND year = ' + parseInt(year) : ''}
  `).get();
  res.json(data);
});

module.exports = router;
