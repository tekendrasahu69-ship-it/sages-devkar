# 🏫 PM SHRI SAGES Devkar — School Management System

> School Management Portal for **PM SHRI Swami Atmanand Government English Medium School (SAGES), Devkar**  
> Block Saja, District Bemetara, Chhattisgarh | UDISE: 22231212609

---

## 🚀 Features

- **Dashboard** — Live stats, notices, events, recent admissions
- **Student Management** — Full CRUD with search & class filters
- **Teacher/Staff Management** — Staff directory with profiles
- **Attendance** — Daily class-wise marking + monthly summary
- **Examinations** — Create exams, enter marks, auto-grade (A+ to F)
- **Notice Board** — Post categorized announcements
- **Timetable** — Class-wise period grid (Mon–Sat)
- **Fee Management** — Track fees for Class 9–12 students
- **Classes** — Manage classes, sections, class teachers
- **Events** — School calendar events
- **Settings** — School profile, user management, password change

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Backend | Node.js + Express |
| Database | SQLite (better-sqlite3) |
| Auth | JWT (Role-based: Admin / Teacher / Student) |
| Frontend | HTML5 + CSS3 + Vanilla JS (SPA) |

---

## 📦 Setup (Local)

```bash
# Clone / open the project folder
cd sages-devkar

# Install dependencies
pnpm install

# Set environment variables (copy .env.example)
cp .env.example .env

# Start the server
pnpm start
# or for development with auto-reload:
pnpm dev
```

Open: **http://localhost:3000**

---

## 🔐 Default Login Credentials

| Role | Username | Password |
|------|----------|----------|
| **Admin** | `admin` | `admin123` |

> ⚠️ **Change the admin password immediately after first login!**

---

## 🌐 Deploy to Railway (Free)

1. Push project to GitHub
2. Go to [railway.app](https://railway.app) → New Project → Deploy from GitHub
3. Select this repo
4. Add environment variable: `JWT_SECRET=your_secure_secret_here`
5. Deploy! Railway auto-detects Node.js.

---

## 📡 API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/login` | Login |
| GET | `/api/dashboard/stats` | Dashboard stats |
| GET/POST/PUT/DELETE | `/api/students` | Student CRUD |
| GET/POST/PUT/DELETE | `/api/teachers` | Teacher CRUD |
| GET/POST | `/api/attendance` | Mark attendance |
| GET | `/api/attendance/summary` | Monthly summary |
| GET/POST/PUT/DELETE | `/api/exams` | Exam CRUD |
| GET/POST | `/api/exams/:id/results` | Exam results |
| GET/POST/PUT/DELETE | `/api/notices` | Notices |
| GET/POST/PUT/DELETE | `/api/fees` | Fee records |
| GET/POST | `/api/timetable` | Timetable |
| GET/POST/PUT/DELETE | `/api/classes` | Classes |
| GET/PUT | `/api/settings` | School settings |
| GET/POST/DELETE | `/api/settings/users` | User management |
| GET/POST/PUT/DELETE | `/api/events` | Events |

---

## 📁 Project Structure

```
sages-devkar/
├── src/
│   ├── server.js           # Express app entry
│   ├── db/
│   │   └── database.js     # SQLite init & schema
│   ├── middleware/
│   │   └── auth.js         # JWT auth middleware
│   └── routes/
│       ├── auth.js
│       ├── students.js
│       ├── teachers.js
│       ├── attendance.js
│       ├── exams.js
│       ├── notices.js
│       ├── fees.js
│       ├── timetable.js
│       ├── classes.js
│       ├── dashboard.js
│       ├── settings.js
│       └── events.js
├── public/
│   └── index.html          # SPA frontend
├── data/
│   └── school.db           # SQLite database (auto-created)
├── .env
├── package.json
├── Procfile
└── railway.json
```

---

## 📞 School Contact

- **Email:** saemsdevkar@gmail.com
- **Instagram:** PM SHRI SAGES Devkar
- **Admissions:** cgschool.in
- **District Portal:** Bemetara Official Website

---

*Developed for PM SHRI SAGES Devkar | Govt. of Chhattisgarh School Education*
