const router = require('express').Router();
const db = require('../db/database');
const { authenticate, authorize } = require('../middleware/auth');

router.use(authenticate);

router.get('/books', (req, res) => {
  const { search } = req.query;
  let q = 'SELECT * FROM library_books WHERE 1=1';
  const params = [];
  if (search) {
    q += ' AND (title LIKE ? OR author LIKE ? OR category LIKE ?)';
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }
  res.json(db.prepare(q + ' ORDER BY title').all(...params));
});

router.post('/books', authorize('admin', 'teacher'), (req, res) => {
  const { title, author, isbn, category, total_copies, shelf } = req.body;
  if (!title) return res.status(400).json({ error: 'Book title required' });
  const copies = parseInt(total_copies) || 1;
  const r = db.prepare('INSERT INTO library_books (title, author, isbn, category, total_copies, available_copies, shelf) VALUES (?,?,?,?,?,?,?)')
    .run(title, author || null, isbn || null, category || 'Textbook', copies, copies, shelf || null);
  res.json({ id: r.lastInsertRowid, message: 'Book added to library' });
});

router.delete('/books/:id', authorize('admin'), (req, res) => {
  db.prepare('DELETE FROM library_books WHERE id = ?').run(req.params.id);
  res.json({ message: 'Book removed' });
});

router.get('/issues', (req, res) => {
  let q = `
    SELECT bi.*, lb.title as book_title, lb.author
    FROM book_issues bi
    JOIN library_books lb ON bi.book_id = lb.id
    WHERE 1=1
  `;
  const params = [];
  if (req.user.role === 'student') {
    q += ' AND bi.user_id = ?';
    params.push(req.user.id);
  }
  res.json(db.prepare(q + ' ORDER BY bi.id DESC').all(...params));
});

router.post('/issue', authorize('admin', 'teacher'), (req, res) => {
  const { book_id, borrower_name, borrower_role, due_date } = req.body;
  if (!book_id || !borrower_name) return res.status(400).json({ error: 'book_id and borrower_name required' });
  const book = db.prepare('SELECT * FROM library_books WHERE id = ?').get(book_id);
  if (!book || book.available_copies < 1) return res.status(400).json({ error: 'No available copies' });

  const today = new Date().toISOString().split('T')[0];
  db.prepare('INSERT INTO book_issues (book_id, borrower_name, borrower_role, issue_date, due_date) VALUES (?,?,?,?,?)')
    .run(book_id, borrower_name, borrower_role || 'student', today, due_date || null);
  db.prepare('UPDATE library_books SET available_copies = available_copies - 1 WHERE id = ?').run(book_id);
  res.json({ message: 'Book issued successfully' });
});

router.post('/return/:id', authorize('admin', 'teacher'), (req, res) => {
  const issue = db.prepare('SELECT * FROM book_issues WHERE id = ?').get(req.params.id);
  if (!issue || issue.status === 'returned') return res.status(400).json({ error: 'Invalid issue record' });
  const today = new Date().toISOString().split('T')[0];
  db.prepare(`UPDATE book_issues SET status = 'returned', return_date = ? WHERE id = ?`).run(today, req.params.id);
  db.prepare('UPDATE library_books SET available_copies = available_copies + 1 WHERE id = ?').run(issue.book_id);
  res.json({ message: 'Book returned' });
});

module.exports = router;
