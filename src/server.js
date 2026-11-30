require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();

app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, '../public')));

// API Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/students', require('./routes/students'));
app.use('/api/teachers', require('./routes/teachers'));
app.use('/api/attendance', require('./routes/attendance'));
app.use('/api/exams', require('./routes/exams'));
app.use('/api/notices', require('./routes/notices'));
app.use('/api/fees', require('./routes/fees'));
app.use('/api/timetable', require('./routes/timetable'));
app.use('/api/classes', require('./routes/classes'));
app.use('/api/dashboard', require('./routes/dashboard'));
app.use('/api/settings', require('./routes/settings'));
app.use('/api/events', require('./routes/events'));
app.use('/api/classroom-logs', require('./routes/classroom'));
app.use('/api/meetings', require('./routes/meetings'));
app.use('/api/homework', require('./routes/homework'));
app.use('/api/library', require('./routes/library'));
app.use('/api/transport', require('./routes/transport'));
app.use('/api/leaves', require('./routes/leaves'));
app.use('/api/feedback', require('./routes/feedback'));
app.use('/api/cctv', require('./routes/cctv'));
app.use('/api/smartboard', require('./routes/smartboard'));

// Global error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Internal server error' });
});

// SPA fallback (Express 5 compatible)
app.get('/{*splat}', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n🏫 PM SHRI SAGES Devkar School Management`);
  console.log(`🚀 Server running at http://localhost:${PORT}`);
  console.log(`📋 Default login: admin / admin123\n`);
});
