const router = require('express').Router();
const db = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

// Get classroom entry logs (filter by date, class_id, teacher_id)
router.get('/', (req, res) => {
  const { date, class_id, teacher_id } = req.query;
  const targetDate = date || new Date().toISOString().split('T')[0];
  let q = `
    SELECT cl.*, c.name as class_name, c.section,
      COALESCE(t.name, u.name) as teacher_name
    FROM classroom_logs cl
    LEFT JOIN classes c ON cl.class_id = c.id
    LEFT JOIN teachers t ON cl.teacher_id = t.id
    LEFT JOIN users u ON cl.user_id = u.id
    WHERE cl.date = ?
  `;
  const params = [targetDate];
  if (class_id) { q += ' AND cl.class_id = ?'; params.push(class_id); }
  if (teacher_id) { q += ' AND cl.teacher_id = ?'; params.push(teacher_id); }
  q += ' ORDER BY cl.period ASC, c.name ASC';
  res.json(db.prepare(q).all(...params));
});

// Live overview: all classes & whether a teacher has entered today (for a given period or latest)
router.get('/live', (req, res) => {
  const targetDate = req.query.date || new Date().toISOString().split('T')[0];
  const period = req.query.period ? parseInt(req.query.period) : null;
  const classes = db.prepare(`SELECT c.*, t.name as class_teacher_name FROM classes c LEFT JOIN teachers t ON c.class_teacher_id = t.id ORDER BY CAST(REPLACE(c.name, 'Class ', '') AS INTEGER), c.section`).all();
  let logsQ = `
    SELECT cl.*, COALESCE(t.name, u.name) as teacher_name
    FROM classroom_logs cl
    LEFT JOIN teachers t ON cl.teacher_id = t.id
    LEFT JOIN users u ON cl.user_id = u.id
    WHERE cl.date = ?
  `;
  const params = [targetDate];
  if (period) { logsQ += ' AND cl.period = ?'; params.push(period); }
  const logs = db.prepare(logsQ + ' ORDER BY cl.id DESC').all(...params);
  const logMap = {};
  logs.forEach(l => {
    if (!logMap[l.class_id]) logMap[l.class_id] = l;
  });
  const result = classes.map(c => ({
    ...c,
    log: logMap[c.id] || null
  }));
  res.json(result);
});

// Teacher checks in (enters classroom)
router.post('/checkin', authorize('admin', 'teacher'), (req, res) => {
  const { class_id, period, subject, topic, notes, date } = req.body;
  if (!class_id || !period) return res.status(400).json({ error: 'class_id and period required' });
  const targetDate = date || new Date().toISOString().split('T')[0];
  const nowTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  const teacherId = req.user.linked_id || null;

  db.prepare(`
    INSERT OR REPLACE INTO classroom_logs (class_id, teacher_id, user_id, date, period, subject, status, entered_at, topic, notes)
    VALUES (?, ?, ?, ?, ?, ?, 'entered', ?, ?, ?)
  `).run(class_id, teacherId, req.user.id, targetDate, parseInt(period), subject || '', nowTime, topic || '', notes || '');

  res.json({ message: `Checked in to classroom at ${nowTime}`, entered_at: nowTime });
});

// Teacher completes / exits classroom
router.post('/checkout', authorize('admin', 'teacher'), (req, res) => {
  const { id, topic, notes } = req.body;
  if (!id) return res.status(400).json({ error: 'Log id required' });
  const nowTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
  db.prepare(`
    UPDATE classroom_logs SET status = 'completed', exited_at = ?, topic = COALESCE(NULLIF(?, ''), topic), notes = COALESCE(NULLIF(?, ''), notes)
    WHERE id = ?
  `).run(nowTime, topic || '', notes || '', id);
  res.json({ message: `Class completed at ${nowTime}`, exited_at: nowTime });
});

module.exports = router;
