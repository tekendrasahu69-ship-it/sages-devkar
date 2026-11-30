const router = require('express').Router();
const db = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

router.get('/', (req, res) => {
  const { status } = req.query;
  let q = 'SELECT * FROM teachers WHERE 1=1';
  const params = [];
  if (status) { q += ' AND status = ?'; params.push(status); }
  else { q += ` AND status = 'active'`; }
  res.json(db.prepare(q + ' ORDER BY name').all(...params));
});

router.get('/:id', (req, res) => {
  const t = db.prepare('SELECT * FROM teachers WHERE id = ?').get(req.params.id);
  if (!t) return res.status(404).json({ error: 'Teacher not found' });
  res.json(t);
});

router.post('/', authorize('admin'), (req, res) => {
  const { employee_id, name, email, phone, subject, qualification, joining_date, address } = req.body;
  if (!name) return res.status(400).json({ error: 'Name is required' });
  try {
    const r = db.prepare(`INSERT INTO teachers (employee_id, name, email, phone, subject, qualification, joining_date, address) VALUES (?,?,?,?,?,?,?,?)`).run(employee_id || null, name, email || null, phone || null, subject || null, qualification || null, joining_date || null, address || null);
    res.json({ id: r.lastInsertRowid, message: 'Teacher added successfully' });
  } catch (e) {
    if (e.message.includes('UNIQUE')) return res.status(400).json({ error: 'Employee ID already exists' });
    res.status(500).json({ error: e.message });
  }
});

router.put('/:id', authorize('admin'), (req, res) => {
  const { employee_id, name, email, phone, subject, qualification, joining_date, address, status } = req.body;
  db.prepare(`UPDATE teachers SET employee_id=?, name=?, email=?, phone=?, subject=?, qualification=?, joining_date=?, address=?, status=? WHERE id=?`).run(employee_id, name, email, phone, subject, qualification, joining_date, address, status || 'active', req.params.id);
  res.json({ message: 'Teacher updated successfully' });
});

router.delete('/:id', authorize('admin'), (req, res) => {
  db.prepare(`UPDATE teachers SET status = 'inactive' WHERE id = ?`).run(req.params.id);
  res.json({ message: 'Teacher deactivated' });
});

module.exports = router;
