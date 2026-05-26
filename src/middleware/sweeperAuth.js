const jwt = require('jsonwebtoken');
const JWT_SECRET = process.env.JWT_SECRET || 'binbuzz-secret-key-2026';

function sweeperAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Authorization token required' });
  }
  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (decoded.role !== 'sweeper') {
      return res.status(403).json({ message: 'Access denied: sweeper role required' });
    }
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
}

module.exports = sweeperAuth;
