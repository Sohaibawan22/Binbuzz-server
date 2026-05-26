const jwt = require('jsonwebtoken');
const JWT_SECRET = process.env.JWT_SECRET || 'binbuzz-secret-key-2026';

function zonalManagerAuth(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Authorization token required' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const role = decoded.role;

    if (role !== 'zonal_manager' && role !== 'zonalManager') {
      return res.status(403).json({ message: 'Access denied: zonal_manager role required' });
    }

    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
}

module.exports = zonalManagerAuth;

