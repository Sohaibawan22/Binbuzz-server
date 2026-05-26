const jwt = require('jsonwebtoken');
const Driver = require('../models/Driver');
const ZonalManager = require('../models/ZonalManager');

const JWT_SECRET = process.env.JWT_SECRET || 'binbuzz-secret-key-2026';

const extractBearerToken = (authHeader = '') => {
  if (!authHeader.startsWith('Bearer ')) return null;
  return authHeader.slice(7);
};

const requireAuth = async (req, res, next) => {
  try {
    const token = extractBearerToken(req.headers.authorization);
    if (!token) return res.status(401).json({ success: false, error: 'No token provided' });

    const decoded = jwt.verify(token, JWT_SECRET);
    const [driver, manager] = await Promise.all([
      Driver.findById(decoded.id).select('-password'),
      ZonalManager.findById(decoded.id).select('-password'),
    ]);

    const user = driver || manager;
    if (!user) return res.status(401).json({ success: false, error: 'Invalid token user' });

    req.auth = {
      id: String(user._id),
      role: decoded.role || user.role,
      user,
    };
    return next();
  } catch (_error) {
    return res.status(401).json({ success: false, error: 'Invalid token' });
  }
};

const requireDriver = async (req, res, next) => {
  await requireAuth(req, res, () => {
    const role = req.auth?.role;
    if (role !== 'driver') {
      return res.status(403).json({ success: false, error: 'Driver access required' });
    }
    return next();
  });
};

module.exports = {
  requireAuth,
  requireDriver,
};
