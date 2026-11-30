const router = require('express').Router();
const db = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

router.get('/', (req, res) => {
  const { type } = req.query;
  let q = `
    SELECT e.*,
      (SELECT COUNT(*) FROM event_participants ep WHERE ep.event_id = e.id) as participant_count,
      (SELECT COUNT(*) FROM event_participants ep WHERE ep.event_id = e.id AND ep.user_id = ?) as joined
    FROM events e WHERE 1=1
  `;
  const params = [req.user.id];
  if (type) { q += ' AND e.event_type = ?'; params.push(type); }
  res.json(db.prepare(q + ' ORDER BY e.event_date DESC, e.created_at DESC').all(...params));
});

router.post('/', authorize('admin', 'teacher'), (req, res) => {
  const { title, description, event_date, event_time, venue, incharge, event_type } = req.body;
  if (!title) return res.status(400).json({ error: 'Title required' });
  const r = db.prepare('INSERT INTO events (title, description, event_date, event_time, venue, incharge, event_type) VALUES (?,?,?,?,?,?,?)')
    .run(title, description || null, event_date || null, event_time || null, venue || null, incharge || null, event_type || 'general');
  res.json({ id: r.lastInsertRowid, message: 'Event / Function added' });
});

router.put('/:id', authorize('admin', 'teacher'), (req, res) => {
  const { title, description, event_date, event_time, venue, incharge, event_type } = req.body;
  db.prepare('UPDATE events SET title=?, description=?, event_date=?, event_time=?, venue=?, incharge=?, event_type=? WHERE id=?')
    .run(title, description || null, event_date || null, event_time || null, venue || null, incharge || null, event_type || 'general', req.params.id);
  res.json({ message: 'Event updated' });
});

router.delete('/:id', authorize('admin'), (req, res) => {
  db.prepare('DELETE FROM event_participants WHERE event_id = ?').run(req.params.id);
  db.prepare('DELETE FROM events WHERE id = ?').run(req.params.id);
  res.json({ message: 'Event deleted' });
});

router.post('/:id/join', (req, res) => {
  const { role_in_event } = req.body;
  const existing = db.prepare('SELECT id FROM event_participants WHERE event_id = ? AND user_id = ?').get(req.params.id, req.user.id);
  if (existing) {
    db.prepare('DELETE FROM event_participants WHERE id = ?').run(existing.id);
    return res.json({ joined: false, message: 'Participation cancelled' });
  }
  db.prepare('INSERT INTO event_participants (event_id, user_id, role_in_event) VALUES (?,?,?)')
    .run(req.params.id, req.user.id, role_in_event || (req.user.role === 'teacher' ? 'coordinator' : 'participant'));
  res.json({ joined: true, message: 'Registered for event!' });
});

router.get('/:id/participants', (req, res) => {
  const rows = db.prepare(`
    SELECT ep.*, u.name, u.role
    FROM event_participants ep
    JOIN users u ON ep.user_id = u.id
    WHERE ep.event_id = ?
    ORDER BY ep.created_at DESC
  `).all(req.params.id);
  res.json(rows);
});

module.exports = router;
