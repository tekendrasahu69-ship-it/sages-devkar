const router = require('express').Router();
const db = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

router.get('/', (req, res) => {
  res.json(db.prepare('SELECT * FROM transport_routes ORDER BY route_name').all());
});

router.post('/', authorize('admin'), (req, res) => {
  const { route_name, bus_number, driver_name, driver_phone, stops, timing, monthly_fee } = req.body;
  if (!route_name) return res.status(400).json({ error: 'route_name required' });
  const r = db.prepare('INSERT INTO transport_routes (route_name, bus_number, driver_name, driver_phone, stops, timing, monthly_fee) VALUES (?,?,?,?,?,?,?)')
    .run(route_name, bus_number || null, driver_name || null, driver_phone || null, stops || null, timing || null, parseFloat(monthly_fee) || 0);
  res.json({ id: r.lastInsertRowid, message: 'Bus route added' });
});

router.delete('/:id', authorize('admin'), (req, res) => {
  db.prepare('DELETE FROM transport_routes WHERE id = ?').run(req.params.id);
  res.json({ message: 'Route deleted' });
});

module.exports = router;
