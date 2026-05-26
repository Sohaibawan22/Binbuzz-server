const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const ZonalManager = require('../models/ZonalManager');
const Sector = require('../models/Sector');
const Driver = require('../models/Driver');
const Sweeper = require('../models/Sweeper');
const SweeperUser = require('../models/SweeperUser');
const Bin = require('../models/Bin');

const JWT_SECRET = process.env.JWT_SECRET || 'binbuzz-secret-key-2026';

exports.checkStatus = async (req, res) => {
  try {
    const { username, password } = req.body;

    const manager = await ZonalManager.findOne({ username });
    if (!manager || !(await manager.comparePassword(password))) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    if (manager.status === 'approved') {
      const token = jwt.sign(
        { id: manager._id, role: manager.role },
        JWT_SECRET,
        { expiresIn: '7d' }
      );
      return res.json({
        success: true,
        status: 'approved',
        data: {
          user: {
            id: manager._id,
            name: manager.name,
            email: manager.email,
            username: manager.username,
            phone: manager.phone,
            role: manager.role,
            status: manager.status,
            sector: manager.sector,
          },
          token,
        },
      });
    }

    res.json({ success: true, status: manager.status });
  } catch (error) {
    res.status(500).json({ message: 'Error checking status', error: error.message });
  }
};

exports.signup = async (req, res) => {
  try {
    const { name, username, email, password, phone, role } = req.body;

    // Check if email already exists
    const [managerEmail, driverEmail] = await Promise.all([
      ZonalManager.findOne({ email }),
      Driver.findOne({ email })
    ]);

    if (managerEmail || driverEmail) {
      return res.status(400).json({ message: 'Email address is already registered.' });
    }

    const existingUsername = await ZonalManager.findOne({ username });
    if (existingUsername) {
      return res.status(400).json({ message: 'Username is already taken. Please try another.' });
    }

    const manager = await ZonalManager.create({
      name,
      username,
      email,
      password,
      sector: 'Unassigned',
      phone: phone || '',
      status: 'pending',
    });

    const token = jwt.sign(
      { id: manager._id, role: 'zonal_manager' },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.status(201).json({
      success: true,
      status: 'pending',
      message: 'Registration successful. Please wait for admin approval.',
      data: {
        user: {
          id: manager._id,
          name: manager.name,
          email: manager.email,
          username: manager.username,
          phone: manager.phone,
          role: manager.role,
          status: manager.status,
          sector: manager.sector,
        },
        token
      },
      user: {
        id: manager._id,
        name: manager.name,
        email: manager.email,
        username: manager.username,
        phone: manager.phone,
        role: manager.role,
        status: manager.status,
        sector: manager.sector,
      },
      token
    });
  } catch (error) {
    console.error('Manager Signup Error:', error);
    res.status(500).json({ message: 'Error creating account', error: error.message });
  }
};

exports.login = async (req, res) => {
  try {
    const { username, email, password } = req.body;
    const identifier = username || email;

    if (!identifier) {
      return res.status(400).json({ message: 'Username or email is required' });
    }

    let user = await ZonalManager.findOne({ $or: [{ username: identifier }, { email: identifier }] });
    let role = 'zonal_manager';

    // If not found, and we need to handle drivers in same login (compatibility), 
    // we should probably have a separate login for drivers or handle it here.
    // existing auth.js handled both. To keep compatibility, we'll keep the logic that checks both models.
    if (!user) {
      user = await Driver.findOne({ email: identifier });
      role = 'driver';
    }

    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ message: 'Invalid credentials' });
    }

    if (user.status === 'pending') {
      const token = jwt.sign(
        { id: user._id, role: user.role || role },
        JWT_SECRET,
        { expiresIn: '7d' }
      );
      return res.status(200).json({
        success: true,
        message: 'Your account is pending admin approval.',
        status: 'pending',
        data: { user: { id: user._id, name: user.name, email: user.email, role, status: user.status }, token },
        user: { id: user._id, name: user.name, email: user.email, role, status: user.status },
        token
      });
    }

    if (user.status === 'rejected') {
      return res.status(403).json({
        message: 'Your account has been rejected by the admin.',
        status: 'rejected',
        data: { user: { id: user._id, name: user.name, email: user.email, role, status: user.status } }
      });
    }

    const token = jwt.sign(
      { id: user._id, role: user.role || role },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    const responseData = {
      id: user._id,
      name: user.name,
      email: user.email,
      username: user.username,
      phone: user.phone,
      role: user.role || role,
      status: user.status,
      sector: user.sector,
      ...(role === 'driver' ? { firstName: user.firstName, lastName: user.lastName, cnic: user.cnic } : {})
    };

    res.json({
      success: true,
      data: {
        user: responseData,
        token,
      },
      user: responseData,
      token
    });
  } catch (error) {
    console.error('Login Error:', error);
    res.status(500).json({ message: 'Login error', error: error.message });
  }
};

exports.getMe = async (req, res) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) return res.status(401).json({ message: 'No token provided' });

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, JWT_SECRET);

    let user = await ZonalManager.findById(decoded.id).select('-password');
    if (!user) {
      user = await Driver.findById(decoded.id).select('-password');
    }

    if (!user) return res.status(404).json({ message: 'User not found' });

    res.json({ success: true, data: user, user }); 
  } catch (error) {
    res.status(401).json({ message: 'Invalid token' });
  }
};

exports.getPendingManagers = async (_req, res) => {
  try {
    const managers = await ZonalManager.find({ status: 'pending' }).select('-password');
    res.json({ success: true, data: managers });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching pending managers', error: error.message });
  }
};

exports.getAllManagers = async (_req, res) => {
  try {
    const managers = await ZonalManager.find({ status: 'approved' }).select('-password');
    res.json({ success: true, data: managers });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching managers', error: error.message });
  }
};

exports.approveManager = async (req, res) => {
  try {
    const { sector } = req.body;
    const targetId = req.params.id;
    let manager;

    if (mongoose.Types.ObjectId.isValid(targetId)) {
      manager = await ZonalManager.findById(targetId);
    }

    if (!manager) {
      manager = await ZonalManager.findOne({
        $or: [{ username: targetId }, { email: targetId }]
      });
    }

    if (!manager) return res.status(404).json({ message: 'Manager not found with ID: ' + targetId });

    manager.status = 'approved';
    if (sector) manager.sector = sector;
    await manager.save();

    if (sector) {
      const resourceFilter = {
        $or: [
          { sector: sector },
          { route: new RegExp(sector, 'i') },
          { area: new RegExp(sector, 'i') }
        ]
      };

      const [drivers, sweepers] = await Promise.all([
        Driver.find(resourceFilter),
        Sweeper.find(resourceFilter),
        Driver.updateMany(resourceFilter, { sector, zonalManagerId: manager._id }),
        Sweeper.updateMany(resourceFilter, { sector, zonalManagerId: manager._id }),
        Bin.updateMany(resourceFilter, { sector })
      ]);

      const updatedSector = await Sector.findOneAndUpdate(
        { name: sector },
        {
          name: sector,
          managerId: manager._id,
          driverId: drivers.length > 0 ? drivers[0]._id : null,
          sweeperIds: sweepers.map(s => s._id)
        },
        { upsert: true, new: true }
      );

      // Sync with mobile app accounts (SweeperUser)
      if (sweepers.length > 0) {
        const sweeperNames = sweepers.map(s => s.name);
        await SweeperUser.updateMany(
          { name: { $in: sweeperNames } },
          { sectorId: updatedSector._id, zonalManagerId: manager._id }
        );
      }
    }

    const io = req.app.get('io');
    if (io) {
      io.emit('manager_approved', {
        managerId: manager._id,
        username: manager.username,
        sector: manager.sector,
      });
    }

    res.json({ success: true, message: 'Manager approved', data: manager });
  } catch (error) {
    console.error('Approval Error:', error);
    res.status(500).json({ message: 'Error approving manager', error: error.message });
  }
};

exports.rejectManager = async (req, res) => {
  try {
    const targetId = req.params.id;
    let manager;

    if (mongoose.Types.ObjectId.isValid(targetId)) {
      manager = await ZonalManager.findById(targetId);
    }

    if (!manager) {
      manager = await ZonalManager.findOne({
        $or: [{ username: targetId }, { email: targetId }]
      });
    }

    if (!manager) return res.status(404).json({ message: 'Manager not found' });

    manager.status = 'rejected';
    await manager.save();

    const io = req.app.get('io');
    if (io) {
      io.emit('manager_rejected', { managerId: manager._id, username: manager.username });
    }

    res.json({ success: true, message: 'Manager rejected', data: manager });
  } catch (error) {
    console.error('Rejection Error:', error);
    res.status(500).json({ message: 'Error rejecting manager', error: error.message });
  }
};

exports.getPerformance = async (req, res) => {
  try {
    const { id } = req.params;
    const manager = await ZonalManager.findById(id);
    if (!manager) return res.status(404).json({ message: 'Manager not found' });

    const sector = manager.sector || 'Unassigned';
    
    // In case sector is a regex or string, we handle common filtering
    const sectorFilter = { sector: sector !== 'Unassigned' ? sector : { $exists: true } };

    const [bins, sweepers, drivers] = await Promise.all([
      Bin.find(sectorFilter),
      Sweeper.find(sectorFilter),
      Driver.find(sectorFilter)
    ]);

    const fullCount = bins.filter(b => (b.fillLevel || b.level) >= 80).length;
    
    const stats = {
      totalBins: bins.length,
      fullBins: fullCount,
      partialBins: bins.filter(b => (b.fillLevel || b.level) >= 40 && (b.fillLevel || b.level) < 80).length,
      cleanBins: bins.filter(b => (b.fillLevel || b.level) < 40).length,
      totalSweepers: sweepers.length,
      totalDrivers: drivers.length,
      efficiency: bins.length > 0 ? Math.round(((bins.length - fullCount) / bins.length) * 100) : 100,
      sectorName: sector
    };

    res.json({ success: true, data: stats });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Error fetching performance', error: error.message });
  }
};

exports.deleteManager = async (req, res) => {
  try {
    const manager = await ZonalManager.findByIdAndDelete(req.params.id) || await ZonalManager.findOneAndDelete({ username: req.params.id });
    if (!manager) return res.status(404).json({ success: false, error: 'Manager not found' });

    await Sector.updateMany({ managerId: req.params.id }, { managerId: null });
    await Driver.updateMany({ zonalManagerId: req.params.id }, { zonalManagerId: null });
    await Sweeper.updateMany({ zonalManagerId: req.params.id }, { zonalManagerId: null });
    await SweeperUser.updateMany({ zonalManagerId: req.params.id }, { zonalManagerId: null });

    const io = req.app.get('io');
    if (io) {
      io.emit('manager_deleted', { id: req.params.id });
      io.emit('data_updated', { resource: 'managers' });
    }
    res.json({ success: true, message: 'Manager deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to delete manager', details: err.message });
  }
};
