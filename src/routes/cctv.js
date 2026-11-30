const router = require('express').Router();
const db = require('../db/database');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);

// Strictly Principal and Host ONLY
router.use((req, res, next) => {
  if (!['principal', 'host'].includes(req.user.role)) {
    return res.status(403).json({ error: 'CCTV Access Denied: Restricted to Principal and Host only' });
  }
  next();
});

router.get('/', (req, res) => {
  res.json(db.prepare('SELECT * FROM cctv_cameras ORDER BY id ASC').all());
});

router.post('/', (req, res) => {
  const { name, location, stream_url, stream_type, status } = req.body;
  if (!name) return res.status(400).json({ error: 'Camera name required' });
  const r = db.prepare('INSERT INTO cctv_cameras (name, location, stream_url, stream_type, status) VALUES (?,?,?,?,?)')
    .run(name, location || null, stream_url || '', stream_type || 'mjpeg', status || 'online');
  res.json({ id: r.lastInsertRowid, message: 'CCTV Camera added' });
});

router.put('/:id', (req, res) => {
  const { name, location, stream_url, stream_type, status } = req.body;
  db.prepare('UPDATE cctv_cameras SET name=?, location=?, stream_url=?, stream_type=?, status=? WHERE id=?')
    .run(name, location || null, stream_url || '', stream_type || 'mjpeg', status || 'online', req.params.id);
  res.json({ message: 'Camera updated' });
});

router.delete('/:id', (req, res) => {
  db.prepare('DELETE FROM cctv_cameras WHERE id = ?').run(req.params.id);
  res.json({ message: 'Camera removed' });
});

module.exports = router;
