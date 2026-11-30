const router = require('express').Router();
const db = require('../db/database');
const jwt = require('jsonwebtoken');
const { authenticate } = require('../middleware/auth');

const JWT_SECRET = process.env.JWT_SECRET || 'sages_secret';

// In-memory live strokes & screen share state per class_id
const liveBoards = new Map();
const sseClients = new Map();

function getBoard(classId) {
  const key = String(classId);
  if (!liveBoards.has(key)) {
    liveBoards.set(key, {
      strokes: [],
      screenFrame: null,
      screenUrl: '',
      meta: { teacher_name: '', subject: '', title: 'Live Smart Board', is_live: false, screen_sharing: false }
    });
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

// Teacher & Host share Smart Board App screen frames live
router.post('/screen-frame', (req, res) => {
  if (!['teacher', 'host'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Only Teachers or Host can share Smart Board screen' });
  }
  const { class_id, frame, subject, title } = req.body;
  if (!class_id || !frame) return res.status(400).json({ error: 'class_id and frame required' });
  const board = getBoard(class_id);
  board.screenFrame = frame;
  board.screenUrl = '';
  board.meta = {
    teacher_name: req.user.name,
    subject: subject || board.meta.subject || 'Smart Board',
    title: title || board.meta.title || 'Live Smart Board Screen',
    is_live: true,
    screen_sharing: true
  };
  broadcast(class_id, 'screen', { frame, meta: board.meta });
  res.json({ ok: true });
});

// Or connect an external Smart Board Cast / Stream URL (MJPEG / MP4 / HLS)
router.post('/screen-url', (req, res) => {
  if (!['teacher', 'host'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Only Teachers or Host can set Smart Board stream URL' });
  }
  const { class_id, stream_url, subject, title } = req.body;
  if (!class_id || !stream_url) return res.status(400).json({ error: 'class_id and stream_url required' });
  const board = getBoard(class_id);
  board.screenUrl = stream_url;
  board.screenFrame = null;
  board.meta = {
    teacher_name: req.user.name,
    subject: subject || board.meta.subject || 'Smart Board',
    title: title || board.meta.title || 'External Smart Board Stream',
    is_live: true,
    screen_sharing: true
  };
  broadcast(class_id, 'screen_url', { stream_url, meta: board.meta });
  res.json({ ok: true, message: 'Smart Board stream connected!' });
});

router.post('/screen-stop', (req, res) => {
  if (!['teacher', 'host'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Only Teachers or Host can stop screen share' });
  }
  const { class_id } = req.body;
  if (!class_id) return res.status(400).json({ error: 'class_id required' });
  const board = getBoard(class_id);
  board.screenFrame = null;
  board.screenUrl = '';
  board.meta.screen_sharing = false;
  broadcast(class_id, 'screen_stop', { meta: board.meta });
  res.json({ ok: true, message: 'Screen sharing stopped' });
});

// Teacher & Host draw live on Interactive Whiteboard
router.post('/draw', (req, res) => {
  if (!['teacher', 'host'].includes(req.user.role)) {
    return res.status(403).json({ error: 'Only Teachers or Host can write on Smart Board' });
  }
  const { class_id, stroke, subject, title } = req.body;
  if (!class_id || !stroke) return res.status(400).json({ error: 'class_id and stroke required' });
  const board = getBoard(class_id);
  board.meta = {
    ...board.meta,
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
