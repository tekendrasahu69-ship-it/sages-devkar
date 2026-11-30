const path = require('path');
const bcrypt = require('bcryptjs');
const fs = require('fs');

const DB_PATH = path.join(__dirname, '../../data/school.db');
fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

function createDb(dbPath) {
  try {
    const BetterSqlite3 = require('better-sqlite3');
    return new BetterSqlite3(dbPath);
  } catch (err) {
    const { DatabaseSync } = require('node:sqlite');
    const raw = new DatabaseSync(dbPath);
    const sanitize = (args) => args.map(v => (v === undefined ? null : v));
    return {
      exec: (sql) => raw.exec(sql),
      prepare: (sql) => {
        const stmt = raw.prepare(sql);
        return {
          run: (...args) => stmt.run(...sanitize(args)),
          get: (...args) => stmt.get(...sanitize(args)),
          all: (...args) => stmt.all(...sanitize(args))
        };
      },
      transaction: (fn) => (...args) => {
        raw.exec('BEGIN');
        try {
          const res = fn(...args);
          raw.exec('COMMIT');
          return res;
        } catch (e) {
          raw.exec('ROLLBACK');
          throw e;
        }
      }
    };
  }
}

const db = createDb(DB_PATH);

function initDB() {
  db.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;

    CREATE TABLE IF NOT EXISTS school_settings (
      id INTEGER PRIMARY KEY,
      name TEXT DEFAULT 'PM SHRI Swami Atmanand Government English Medium School (SAGES), Devkar',
      udise TEXT DEFAULT '22231212609',
      address TEXT DEFAULT 'Ward No. 03, Nagar Panchayat Devkar, Block Saja, District Bemetara, Chhattisgarh – 491331',
      email TEXT DEFAULT 'saemsdevkar@gmail.com',
      phone TEXT DEFAULT '',
      principal TEXT DEFAULT '',
      academic_year TEXT DEFAULT '2025-26',
      logo_url TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('host','principal','admin','teacher','student')),
      linked_id INTEGER,
      class_id INTEGER,
      email TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      section TEXT DEFAULT 'A',
      class_teacher_id INTEGER
    );

    CREATE TABLE IF NOT EXISTS teachers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id TEXT UNIQUE,
      name TEXT NOT NULL,
      email TEXT,
      phone TEXT,
      subject TEXT,
      qualification TEXT,
      joining_date TEXT,
      address TEXT,
      photo_url TEXT,
      status TEXT DEFAULT 'active',
      user_id INTEGER,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      admission_no TEXT UNIQUE,
      name TEXT NOT NULL,
      roll_no TEXT,
      class_id INTEGER,
      dob TEXT,
      gender TEXT,
      category TEXT DEFAULT 'General',
      father_name TEXT,
      mother_name TEXT,
      guardian_phone TEXT,
      address TEXT,
      aadhar TEXT,
      photo_url TEXT,
      admission_date TEXT,
      status TEXT DEFAULT 'active',
      user_id INTEGER,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS attendance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('present','absent','late','holiday')),
      class_id INTEGER,
      marked_by INTEGER,
      UNIQUE(student_id, date)
    );

    CREATE TABLE IF NOT EXISTS exams (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT DEFAULT 'unit_test',
      class_id INTEGER,
      subject TEXT,
      exam_date TEXT,
      max_marks INTEGER DEFAULT 100,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      exam_id INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      marks_obtained REAL,
      grade TEXT,
      remarks TEXT,
      UNIQUE(exam_id, student_id)
    );

    CREATE TABLE IF NOT EXISTS notices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      content TEXT,
      category TEXT DEFAULT 'General',
      priority TEXT DEFAULT 'normal',
      posted_by INTEGER,
      created_at TEXT DEFAULT (datetime('now')),
      expires_at TEXT
    );

    CREATE TABLE IF NOT EXISTS timetable (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL,
      day TEXT NOT NULL,
      period INTEGER NOT NULL,
      subject TEXT,
      teacher_id INTEGER,
      start_time TEXT,
      end_time TEXT,
      UNIQUE(class_id, day, period)
    );

    CREATE TABLE IF NOT EXISTS fees (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      amount REAL NOT NULL,
      fee_type TEXT DEFAULT 'tuition',
      month TEXT,
      year INTEGER,
      status TEXT DEFAULT 'pending' CHECK(status IN ('paid','pending','waived')),
      paid_date TEXT,
      receipt_no TEXT,
      collected_by INTEGER,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT,
      event_date TEXT,
      event_time TEXT,
      venue TEXT,
      incharge TEXT,
      event_type TEXT DEFAULT 'general',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS classroom_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL,
      teacher_id INTEGER,
      user_id INTEGER,
      date TEXT NOT NULL,
      period INTEGER NOT NULL,
      subject TEXT,
      status TEXT DEFAULT 'entered' CHECK(status IN ('entered','completed')),
      entered_at TEXT,
      exited_at TEXT,
      topic TEXT,
      notes TEXT,
      UNIQUE(class_id, date, period)
    );

    CREATE TABLE IF NOT EXISTS meetings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      type TEXT DEFAULT 'ptm' CHECK(type IN ('ptm','staff','smc','student','other')),
      meeting_date TEXT NOT NULL,
      meeting_time TEXT,
      venue TEXT,
      class_id INTEGER,
      agenda TEXT,
      organizer_id INTEGER,
      status TEXT DEFAULT 'scheduled' CHECK(status IN ('scheduled','completed','cancelled')),
      notes TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS homework (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL,
      teacher_id INTEGER,
      user_id INTEGER,
      subject TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      due_date TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS event_participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      role_in_event TEXT DEFAULT 'participant',
      created_at TEXT DEFAULT (datetime('now')),
      UNIQUE(event_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS library_books (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      author TEXT,
      isbn TEXT,
      category TEXT DEFAULT 'Textbook',
      total_copies INTEGER DEFAULT 1,
      available_copies INTEGER DEFAULT 1,
      shelf TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS book_issues (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      book_id INTEGER NOT NULL,
      borrower_name TEXT NOT NULL,
      borrower_role TEXT DEFAULT 'student',
      user_id INTEGER,
      issue_date TEXT NOT NULL,
      due_date TEXT,
      return_date TEXT,
      status TEXT DEFAULT 'issued' CHECK(status IN ('issued','returned'))
    );

    CREATE TABLE IF NOT EXISTS transport_routes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      route_name TEXT NOT NULL,
      bus_number TEXT,
      driver_name TEXT,
      driver_phone TEXT,
      stops TEXT,
      timing TEXT,
      monthly_fee REAL DEFAULT 0,
      status TEXT DEFAULT 'active'
    );

    CREATE TABLE IF NOT EXISTS leaves (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      applicant_name TEXT NOT NULL,
      applicant_role TEXT NOT NULL,
      leave_type TEXT DEFAULT 'Sick Leave',
      from_date TEXT NOT NULL,
      to_date TEXT NOT NULL,
      reason TEXT,
      status TEXT DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
      reviewed_by INTEGER,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS feedback (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      sender_name TEXT NOT NULL,
      sender_role TEXT NOT NULL,
      category TEXT DEFAULT 'General',
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      status TEXT DEFAULT 'open' CHECK(status IN ('open','resolved')),
      reply TEXT,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS oauth_configs (
      provider TEXT PRIMARY KEY,
      client_id TEXT DEFAULT '',
      client_secret TEXT DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS cctv_cameras (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      location TEXT,
      stream_url TEXT DEFAULT '',
      stream_type TEXT DEFAULT 'mjpeg',
      status TEXT DEFAULT 'online',
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS smartboard_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL,
      teacher_name TEXT,
      subject TEXT,
      title TEXT,
      snapshot_data TEXT,
      is_live INTEGER DEFAULT 1,
      updated_at TEXT DEFAULT (datetime('now'))
    );
  `);

  // Safe migrations for existing databases
  const safeAlter = (sql) => { try { db.exec(sql); } catch (e) {} };
  safeAlter('ALTER TABLE users ADD COLUMN linked_id INTEGER');
  safeAlter('ALTER TABLE users ADD COLUMN class_id INTEGER');
  safeAlter('ALTER TABLE users ADD COLUMN email TEXT');
  safeAlter('ALTER TABLE students ADD COLUMN student_uid TEXT');
  safeAlter('ALTER TABLE events ADD COLUMN event_time TEXT');
  safeAlter('ALTER TABLE events ADD COLUMN venue TEXT');
  safeAlter('ALTER TABLE events ADD COLUMN incharge TEXT');

  // Migrate users table CHECK constraint if old schema doesn't include 'host'/'principal'
  const userTbl = db.prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name='users'`).get();
  if (userTbl && !userTbl.sql.includes("'host'")) {
    db.exec(`
      PRAGMA foreign_keys=OFF;
      CREATE TABLE users_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL,
        role TEXT NOT NULL CHECK(role IN ('host','principal','admin','teacher','student')),
        linked_id INTEGER,
        class_id INTEGER,
        email TEXT,
        created_at TEXT DEFAULT (datetime('now'))
      );
      INSERT INTO users_new (id, name, username, password, role, linked_id, class_id, email, created_at)
      SELECT id, name, username, password, role, linked_id, class_id, email, created_at FROM users;
      DROP TABLE users;
      ALTER TABLE users_new RENAME TO users;
      PRAGMA foreign_keys=ON;
    `);
  }

  // Default settings
  const settings = db.prepare('SELECT id FROM school_settings WHERE id = 1').get();
  if (!settings) {
    db.prepare('INSERT INTO school_settings (id) VALUES (1)').run();
  }

  // Default classes
  const classCount = db.prepare('SELECT COUNT(*) as c FROM classes').get();
  if (classCount.c === 0) {
    const stmt = db.prepare('INSERT INTO classes (name, section) VALUES (?, ?)');
    for (let i = 1; i <= 12; i++) {
      stmt.run(`Class ${i}`, 'A');
      if (i >= 6) stmt.run(`Class ${i}`, 'B');
    }
  }

  // Default admin (legacy), host (owner), and principal
  const admin = db.prepare('SELECT id FROM users WHERE username = ?').get('admin');
  if (!admin) {
    const hash = bcrypt.hashSync('admin123', 10);
    db.prepare('INSERT INTO users (name, username, password, role) VALUES (?, ?, ?, ?)').run('Administrator', 'admin', hash, 'host');
  }

  const hostUser = db.prepare('SELECT id FROM users WHERE username = ?').get('host');
  if (!hostUser) {
    const hash = bcrypt.hashSync('host123', 10);
    db.prepare('INSERT INTO users (name, username, password, role) VALUES (?, ?, ?, ?)').run('System Host (Owner)', 'host', hash, 'host');
  }

  const principalUser = db.prepare('SELECT id FROM users WHERE username = ?').get('principal');
  if (!principalUser) {
    const hash = bcrypt.hashSync('principal123', 10);
    db.prepare('INSERT INTO users (name, username, password, role) VALUES (?, ?, ?, ?)').run('Principal (SAGES Devkar)', 'principal', hash, 'principal');
  }

  // Default demo teacher + user
  const teacherUser = db.prepare('SELECT id FROM users WHERE username = ?').get('teacher');
  if (!teacherUser) {
    let t = db.prepare('SELECT id FROM teachers WHERE employee_id = ?').get('TCH-001');
    if (!t) {
      const tr = db.prepare('INSERT INTO teachers (employee_id, name, email, phone, subject, qualification, joining_date) VALUES (?,?,?,?,?,?,?)')
        .run('TCH-001', 'Priya Sharma', 'priya.sharma@sagesdevkar.in', '9876543210', 'Science & Mathematics', 'M.Sc., B.Ed.', '2022-07-01');
      t = { id: tr.lastInsertRowid };
    }
    const hash = bcrypt.hashSync('teacher123', 10);
    db.prepare('INSERT INTO users (name, username, password, role, linked_id) VALUES (?, ?, ?, ?, ?)')
      .run('Priya Sharma', 'teacher', hash, 'teacher', t.id);
  }

  // Default demo student + user
  const studentUser = db.prepare('SELECT id FROM users WHERE username = ?').get('student');
  if (!studentUser) {
    const cls10 = db.prepare(`SELECT id FROM classes WHERE name = 'Class 10' AND section = 'A'`).get() || db.prepare('SELECT id FROM classes LIMIT 1').get();
    let s = db.prepare('SELECT id, class_id FROM students WHERE admission_no = ?').get('SAGES-2025-001');
    if (!s) {
      const sr = db.prepare('INSERT INTO students (admission_no, name, roll_no, class_id, gender, category, father_name, guardian_phone, admission_date) VALUES (?,?,?,?,?,?,?,?,?)')
        .run('SAGES-2025-001', 'Aarav Verma', '1', cls10 ? cls10.id : 1, 'Male', 'OBC', 'Rajesh Verma', '9826012345', '2024-07-01');
      s = { id: sr.lastInsertRowid, class_id: cls10 ? cls10.id : 1 };
    }
    const hash = bcrypt.hashSync('student123', 10);
    db.prepare('INSERT INTO users (name, username, password, role, linked_id, class_id) VALUES (?, ?, ?, ?, ?, ?)')
      .run('Aarav Verma', 'student', hash, 'student', s.id, s.class_id);
  }

  // Sample notices & SAGES Devkar festivals/events
  const noticeCount = db.prepare('SELECT COUNT(*) as c FROM notices').get();
  if (noticeCount.c === 0) {
    const adminUser = db.prepare(`SELECT id FROM users WHERE username = 'admin'`).get();
    db.prepare('INSERT INTO notices (title, content, category, priority, posted_by) VALUES (?,?,?,?,?)').run(
      'Welcome to PM SHRI SAGES Devkar School Management System',
      'Separate portals are now live for Admin, Teachers, and Students. Teachers can check in to classrooms and schedule PTMs!',
      'General', 'high', adminUser.id
    );
    db.prepare('INSERT INTO notices (title, content, category, posted_by) VALUES (?,?,?,?)').run(
      'Academic Year 2025-26 Begins',
      'All classes from Class 1 to 12 follow NEP 2020 experiential learning & STEAM activities.',
      'Academic', adminUser.id
    );
  }

  const eventCount = db.prepare('SELECT COUNT(*) as c FROM events').get();
  if (eventCount.c <= 2) {
    const existing = db.prepare('SELECT COUNT(*) as c FROM events WHERE event_type = ?').get('festival').c;
    if (existing === 0) {
      db.prepare('INSERT INTO events (title, description, event_date, event_time, venue, incharge, event_type) VALUES (?,?,?,?,?,?,?)').run(
        'Hareli Festival & Green School Drive', 'Traditional Chhattisgarh Hareli celebration with tree plantation and Gedi competition.', '2026-08-04', '09:00 AM', 'School Ground', 'Priya Sharma', 'festival'
      );
      db.prepare('INSERT INTO events (title, description, event_date, event_time, venue, incharge, event_type) VALUES (?,?,?,?,?,?,?)').run(
        'Janmashtami Cultural Function', 'Dahi Handi, cultural dance, and fancy dress competition for Primary & Middle wings.', '2026-08-26', '10:00 AM', 'Assembly Hall', 'Cultural Committee', 'festival'
      );
      db.prepare('INSERT INTO events (title, description, event_date, event_time, venue, incharge, event_type) VALUES (?,?,?,?,?,?,?)').run(
        'Annual Day & Prize Distribution', 'Annual cultural showcase, science exhibition, and Class 10 toppers felicitation.', '2026-12-20', '11:00 AM', 'Main Auditorium', 'Principal & Staff', 'function'
      );
      db.prepare('INSERT INTO events (title, description, event_date, event_time, venue, incharge, event_type) VALUES (?,?,?,?,?,?,?)').run(
        'Student Parliament Election', 'Democratic student council elections for Head Boy, Head Girl, and House Captains.', '2026-07-25', '09:30 AM', 'SAGES Campus', 'Social Science Dept', 'function'
      );
    }
  }

  const meetingCount = db.prepare('SELECT COUNT(*) as c FROM meetings').get();
  if (meetingCount.c === 0) {
    const adminUser = db.prepare(`SELECT id FROM users WHERE username = 'admin'`).get();
    const cls10 = db.prepare(`SELECT id FROM classes WHERE name = 'Class 10' AND section = 'A'`).get();
    db.prepare('INSERT INTO meetings (title, type, meeting_date, meeting_time, venue, class_id, agenda, organizer_id, status) VALUES (?,?,?,?,?,?,?,?,?)').run(
      'Parent-Teacher Meeting (Class 10)', 'ptm', '2026-12-05', '10:00 AM', 'Class 10-A Room', cls10 ? cls10.id : null,
      'Board exam preparation review, attendance discussion, and Unit Test results.', adminUser.id, 'scheduled'
    );
    db.prepare('INSERT INTO meetings (title, type, meeting_date, meeting_time, venue, agenda, organizer_id, status) VALUES (?,?,?,?,?,?,?,?)').run(
      'Monthly Staff & NEP 2020 Review Meeting', 'staff', '2026-12-02', '02:30 PM', 'Staff Room',
      'Review classroom check-in compliance, STEAM lab schedule, and upcoming Annual Day duties.', adminUser.id, 'scheduled'
    );
  }

  const hwCount = db.prepare('SELECT COUNT(*) as c FROM homework').get();
  if (hwCount.c === 0) {
    const cls10 = db.prepare(`SELECT id FROM classes WHERE name = 'Class 10' AND section = 'A'`).get();
    const t = db.prepare(`SELECT id FROM teachers LIMIT 1`).get();
    if (cls10 && t) {
      db.prepare('INSERT INTO homework (class_id, teacher_id, subject, title, description, due_date) VALUES (?,?,?,?,?,?)').run(
        cls10.id, t.id, 'Science', 'Chapter 6: Life Processes Notes', 'Complete all NCERT exercise questions 1 to 10 in your Science fair notebook.', '2026-12-03'
      );
    }
  }

  // Sample library books & transport routes
  const bookCount = db.prepare('SELECT COUNT(*) as c FROM library_books').get().c;
  if (bookCount === 0) {
    db.prepare('INSERT INTO library_books (title, author, isbn, category, total_copies, available_copies, shelf) VALUES (?,?,?,?,?,?,?)').run(
      'NCERT Science Class 10', 'NCERT', '978-8174506368', 'Textbook', 25, 24, 'Rack A-1'
    );
    db.prepare('INSERT INTO library_books (title, author, isbn, category, total_copies, available_copies, shelf) VALUES (?,?,?,?,?,?,?)').run(
      'Wings of Fire', 'Dr. A.P.J. Abdul Kalam', '978-8173711466', 'Biography', 10, 10, 'Rack B-3'
    );
    db.prepare('INSERT INTO library_books (title, author, isbn, category, total_copies, available_copies, shelf) VALUES (?,?,?,?,?,?,?)').run(
      'Oxford English Dictionary', 'Oxford Press', '978-0199571123', 'Reference', 8, 8, 'Rack C-1'
    );
  }

  const routeCount = db.prepare('SELECT COUNT(*) as c FROM transport_routes').get().c;
  if (routeCount === 0) {
    db.prepare('INSERT INTO transport_routes (route_name, bus_number, driver_name, driver_phone, stops, timing, monthly_fee) VALUES (?,?,?,?,?,?,?)').run(
      'Route 1: Devkar - Saja Road', 'CG-25-G-0412', 'Ramesh Yadav', '9826111222', 'Saja Chowk → Mohgaon → Devkar Bus Stand → SAGES Campus', '07:30 AM - 02:30 PM', 500
    );
    db.prepare('INSERT INTO transport_routes (route_name, bus_number, driver_name, driver_phone, stops, timing, monthly_fee) VALUES (?,?,?,?,?,?,?)').run(
      'Route 2: Bemetara - Parpodi', 'CG-25-G-0415', 'Suresh Sahu', '9826333444', 'Parpodi → Khairjhiti → Ward 03 → SAGES Campus', '07:20 AM - 02:40 PM', 600
    );
  }

  // Sample CCTV Camera slots for Principal & Host
  const camCount = db.prepare('SELECT COUNT(*) as c FROM cctv_cameras').get().c;
  if (camCount === 0) {
    db.prepare('INSERT INTO cctv_cameras (name, location, stream_url, stream_type, status) VALUES (?,?,?,?,?)').run(
      'Main Gate & Entrance', 'Ward 03 Campus Gate', '', 'mjpeg', 'online'
    );
    db.prepare('INSERT INTO cctv_cameras (name, location, stream_url, stream_type, status) VALUES (?,?,?,?,?)').run(
      'Class 10-A Smart Classroom', 'First Floor Block A', '', 'mjpeg', 'online'
    );
    db.prepare('INSERT INTO cctv_cameras (name, location, stream_url, stream_type, status) VALUES (?,?,?,?,?)').run(
      'Computer & ICT Lab', 'Ground Floor Wing B', '', 'mjpeg', 'online'
    );
  }

  console.log('✅ Database initialized successfully');
}

initDB();
module.exports = db;
