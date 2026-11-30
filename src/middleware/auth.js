const jwt = require('jsonwebtoken');
const JWT_SECRET = process.env.JWT_SECRET || 'sages_secret';

function authenticate(req, res, next) {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token provided' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired token' });
  }
}

function authorize(...roles) {
  return (req, res, next) => {
    const r = req.user.role;
    if (r === 'host') return next();
    if (roles.includes('admin') && r === 'principal') return next();
    if (!roles.includes(r))
      return res.status(403).json({ error: 'Access denied' });
    next();
  };
}

module.exports = { authenticate, authorize };
