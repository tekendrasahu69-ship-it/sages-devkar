const router = require('express').Router();
const db = require('../db/database');
const { authenticate } = require('../middleware/auth');

router.use(authenticate);

router.get('/stats', (req, res) => {
  const totalStudents = db.prepare(`SELECT COUNT(*) as c FROM students WHERE status='active'`).get().c;
  const totalTeachers = db.prepare(`SELECT COUNT(*) as c FROM teachers WHERE status='active'`).get().c;
  const totalClasses = db.prepare('SELECT COUNT(*) as c FROM classes').get().c;
  const today = new Date().toISOString().split('T')[0];
  const todayPresent = db.prepare(`SELECT COUNT(*) as c FROM attendance WHERE date = ? AND status = 'present'`).get(today).c;
  const todayTotal = db.prepare('SELECT COUNT(*) as c FROM attendance WHERE date = ?').get(today).c;
  const attendancePct = todayTotal > 0 ? Math.round((todayPresent / todayTotal) * 100) : 0;
  const recentNotices = db.prepare('SELECT n.*, u.name as posted_by_name FROM notices n LEFT JOIN users u ON n.posted_by = u.id ORDER BY n.created_at DESC LIMIT 5').all();
  const recentStudents = db.prepare('SELECT s.*, c.name as class_name, c.section FROM students s LEFT JOIN classes c ON s.class_id = c.id ORDER BY s.created_at DESC LIMIT 5').all();
  const feesPending = db.prepare(`SELECT COUNT(*) as c FROM fees WHERE status='pending'`).get().c;
  const feesPendingAmount = db.prepare(`SELECT COALESCE(SUM(amount), 0) as total FROM fees WHERE status='pending'`).get().total;
  const settings = db.prepare('SELECT * FROM school_settings WHERE id = 1').get();
  const upcomingEvents = db.prepare('SELECT * FROM events WHERE event_date >= ? ORDER BY event_date LIMIT 5').all(today);
  const upcomingMeetings = db.prepare(`SELECT m.*, c.name as class_name, c.section FROM meetings m LEFT JOIN classes c ON m.class_id = c.id WHERE m.meeting_date >= ? AND m.status = 'scheduled' ORDER BY m.meeting_date LIMIT 5`).all(today);
  const activeClassrooms = db.prepare(`SELECT cl.*, c.name as class_name, c.section, COALESCE(t.name, u.name) as teacher_name FROM classroom_logs cl LEFT JOIN classes c ON cl.class_id = c.id LEFT JOIN teachers t ON cl.teacher_id = t.id LEFT JOIN users u ON cl.user_id = u.id WHERE cl.date = ? ORDER BY cl.id DESC LIMIT 8`).all(today);

  // Role-specific extras
  let roleData = {};
  if (req.user.role === 'student') {
    const sid = req.user.linked_id;
    const cid = req.user.class_id;
    let myPresent = 0, myTotal = 0, myPendingFees = 0, myHwCount = 0;
    if (sid) {
      myPresent = db.prepare(`SELECT COUNT(*) as c FROM attendance WHERE student_id = ? AND status = 'present'`).get(sid).c;
      myTotal = db.prepare(`SELECT COUNT(*) as c FROM attendance WHERE student_id = ?`).get(sid).c;
      myPendingFees = db.prepare(`SELECT COALESCE(SUM(amount), 0) as total FROM fees WHERE student_id = ? AND status = 'pending'`).get(sid).total;
    }
    if (cid) {
      myHwCount = db.prepare(`SELECT COUNT(*) as c FROM homework WHERE class_id = ?`).get(cid).c;
    }
    const myClass = cid ? db.prepare('SELECT * FROM classes WHERE id = ?').get(cid) : null;
    const myStudent = sid ? db.prepare('SELECT * FROM students WHERE id = ?').get(sid) : null;
    roleData = {
      myAttendancePct: myTotal > 0 ? Math.round((myPresent / myTotal) * 100) : 100,
      myPresent, myTotal, myPendingFees, myHwCount, myClass, myStudent
    };
  } else if (req.user.role === 'teacher') {
    const myCheckinsToday = db.prepare(`SELECT COUNT(*) as c FROM classroom_logs WHERE date = ? AND user_id = ?`).get(today, req.user.id).c;
    const myHwPosted = db.prepare(`SELECT COUNT(*) as c FROM homework WHERE user_id = ?`).get(req.user.id).c;
    roleData = { myCheckinsToday, myHwPosted };
  }

  res.json({
    totalStudents, totalTeachers, totalClasses,
    attendancePct, todayPresent, todayTotal,
    recentNotices, recentStudents,
    feesPending, feesPendingAmount,
    settings, upcomingEvents, upcomingMeetings, activeClassrooms,
    roleData
  });
});

module.exports = router;
