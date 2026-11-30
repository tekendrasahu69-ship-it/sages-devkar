const router = require('express').Router();
const db = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

router.get('/', (req, res) => {
  let q = 'SELECT * FROM leaves WHERE 1=1';
  const params = [];
  if (req.user.role === 'student') {
    q += ' AND user_id = ?';
    params.push(req.user.id);
  }
  res.json(db.prepare(q + ' ORDER BY created_at DESC').all(...params));
});

router.post('/', (req, res) => {
  const { leave_type, from_date, to_date, reason } = req.body;
  if (!from_date || !to_date || !reason) return res.status(400).json({ error: 'from_date, to_date, and reason required' });
  const r = db.prepare('INSERT INTO leaves (user_id, applicant_name, applicant_role, leave_type, from_date, to_date, reason) VALUES (?,?,?,?,?,?,?)')
    .run(req.user.id, req.user.name, req.user.role, leave_type || 'Sick Leave', from_date, to_date, reason);
  res.json({ id: r.lastInsertRowid, message: 'Leave application submitted' });
});

router.put('/:id/status', authorize('admin', 'teacher'), (req, res) => {
  const { status } = req.body;
  if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Invalid status' });
  db.prepare('UPDATE leaves SET status = ?, reviewed_by = ? WHERE id = ?').run(status, req.user.id, req.params.id);
  res.json({ message: `Leave ${status}` });
});

module.exports = router;
