const router = require('express').Router();
const db = require('../db/database');
const jwt = require('jsonwebtoken');
const { authenticate } = require('../middleware/auth');

const JWT_SECRET = process.env.JWT_SECRET || 'sages_secret';

// In-memory live strokes + SSE subscribers per class_id
const liveBoards = new Map(); // class_id -> { strokes: [], meta: { teacher_name, subject, title, is_live } }
const sseClients = new Map(); // class_id -> Set<res>

function getBoard(classId) {
  const key = String(classId);
  if (!liveBoards.has(key)) {
    liveBoards.set(key, { strokes: [], meta: { teacher_name: '', subject: '', title: 'Live Class Board', is_live: true } });
  }
  return liveBoards.get(key);
}

function broadcast(classId, eventName, data) {
  const set = sseClients.get(String(classId));
  if (!set) return;
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of set) {
    try { client.write(payload); } catch {}
  }
}

// Live SSE stream (supports ?token= query param for EventSource)
router.get('/stream', (req, res) => {
  const token = req.query.token || req.headers.authorization?.split(' ')[1];
  const classId = req.query.class_id || '1';
  if (!token) return res.status(401).end();
  try {
    jwt.verify(token, JWT_SECRET);
  } catch {
    return res.status(401).end();
  }

  res.writeHead(200, {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache',
    'Connection': 'keep-alive'
  });
  res.write(`event: init\ndata: ${JSON.stringify(getBoard(classId))}\n\n`);

  const key = String(classId);
  if (!sseClients.has(key)) sseClients.set(key, new Set());
  sseClients.get(key).add(res);

  const ping = setInterval(() => {
    try { res.write(': ping\n\n'); } catch {}
  }, 20000);

  req.on('close', () => {
    clearInterval(ping);
    sseClients.get(key)?.delete(res);
  });
});

router.use(authenticate);

router.get('/state', (req, res) => {
  const classId = req.query.class_id || '1';
  res.json(getBoard(classId));
});

// Teacher & Host draw live on Smart Board
router.post('/draw', (req, res) => {
  if (!['teacher', 'host'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Only Teachers or Host can write on Smart Board' });
  }
  const { class_id, stroke, subject, title } = req.body;
  if (!class_id || !stroke) return res.status(400).json({ error: 'class_id and stroke required' });
  const board = getBoard(class_id);
  board.meta = {
    teacher_name: req.user.name,
    subject: subject || board.meta.subject || 'General',
    title: title || board.meta.title || 'Live Class',
    is_live: true
  };
  board.strokes.push(stroke);
  if (board.strokes.length > 5000) board.strokes.shift();
  broadcast(class_id, 'stroke', { stroke, meta: board.meta });
  res.json({ ok: true });
});

router.post('/clear', (req, res) => {
  if (!['teacher', 'host'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Only Teachers or Host can clear Smart Board' });
  }
  const { class_id } = req.body;
  if (!class_id) return res.status(400).json({ error: 'class_id required' });
  const board = getBoard(class_id);
  board.strokes = [];
  broadcast(class_id, 'clear', {});
  res.json({ ok: true });
});

router.post('/snapshot', (req, res) => {
  if (!['teacher', 'host'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Only Teachers or Host can save board lessons' });
  }
  const { class_id, subject, title, snapshot_data } = req.body;
  if (!class_id || !snapshot_data) return res.status(400).json({ error: 'class_id and snapshot_data required' });
  const r = db.prepare('INSERT INTO smartboard_sessions (class_id, teacher_name, subject, title, snapshot_data, is_live) VALUES (?,?,?,?,?,1)')
    .run(class_id, req.user.name, subject || 'General', title || 'Smart Board Lesson', snapshot_data);
  broadcast(class_id, 'snapshot', { id: r.lastInsertRowid, title: title || 'Smart Board Lesson', teacher_name: req.user.name });
  res.json({ id: r.lastInsertRowid, message: 'Smart Board lesson saved for students!' });
});

router.get('/sessions', (req, res) => {
  const { class_id } = req.query;
  let q = `SELECT ss.*, c.name as class_name, c.section FROM smartboard_sessions ss LEFT JOIN classes c ON ss.class_id = c.id WHERE 1=1`;
  const params = [];
  if (class_id) { q += ' AND ss.class_id = ?'; params.push(class_id); }
  else if (req.user.role === 'student' && req.user.class_id) {
    q += ' AND ss.class_id = ?'; params.push(req.user.class_id);
  }
  res.json(db.prepare(q + ' ORDER BY ss.id DESC LIMIT 20').all(...params));
});

module.exports = router;
