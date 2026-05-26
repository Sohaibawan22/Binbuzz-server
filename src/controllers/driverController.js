const jwt = require('jsonwebtoken');
const Driver = require('../models/Driver');
const ZonalManager = require('../models/ZonalManager');

const JWT_SECRET = process.env.JWT_SECRET || 'binbuzz-secret-key-2026';

const syncDriverDutyLog = async (driverId, isOnDuty) => {
  try {
    const DriverDutyLog = require('../models/DriverDutyLog');
    if (isOnDuty) {
      const activeLog = await DriverDutyLog.findOne({ driverId, status: 'active' });
      if (!activeLog) {
        const options = { year: 'numeric', month: 'short', day: 'numeric' };
        const todayStr = new Date().toLocaleDateString('en-US', options);
        await DriverDutyLog.create({
          driverId,
          date: todayStr,
          startTime: new Date(),
          status: 'active'
        });
        console.log(`🚀 [Driver Duty] Started active duty log for driver ${driverId}`);
      }
    } else {
      const activeLog = await DriverDutyLog.findOne({ driverId, status: 'active' });
      if (activeLog) {
        activeLog.status = 'completed';
        activeLog.endTime = new Date();
        
        const diffMs = activeLog.endTime - activeLog.startTime;
        const diffHrs = Math.floor(diffMs / 3600000);
        const diffMins = Math.floor((diffMs % 3600000) / 60000);
        activeLog.duration = `${diffHrs}h ${diffMins}m`;
        
        const count = activeLog.collections ? activeLog.collections.length : 0;
        activeLog.binsCount = count;
        activeLog.distance = `${(count * 1.2).toFixed(1)} km`;
        
        await activeLog.save();
        console.log(`🚀 [Driver Duty] Completed duty log for driver ${driverId}. Bins: ${count}`);
      }
    }
  } catch (err) {
    console.error('Error syncing driver duty log:', err);
  }
};

exports.signup = async (req, res) => {
  try {
    const { firstName, lastName, email, password, phone, cnic, name } = req.body;

    const [managerEmail, driverEmail] = await Promise.all([
      ZonalManager.findOne({ email }),
      Driver.findOne({ email })
    ]);

    if (managerEmail || driverEmail) {
      return res.status(400).json({ message: 'Email address is already registered.' });
    }

    const driver = await Driver.create({
      firstName,
      lastName,
      name: name || `${firstName} ${lastName}`.trim(),
      email,
      password,
      phone,
      cnic,
      status: 'pending',
      role: 'driver'
    });

    const token = jwt.sign(
      { id: driver._id, role: 'driver' },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    const io = req.app.get('io');
    if (io) {
      io.emit('driver_signup', { data: driver });
      io.emit('data_updated', { resource: 'pending_drivers' });
    }

    return res.status(201).json({
      success: true,
      status: 'pending',
      message: 'Registration successful. Please wait for admin approval.',
      data: {
        user: {
          id: driver._id,
          name: driver.name,
          firstName: driver.firstName,
          lastName: driver.lastName,
          email: driver.email,
          phone: driver.phone,
          cnic: driver.cnic,
          role: driver.role,
          status: driver.status,
          sector: driver.sector,
        },
        token
      },
      user: {
        id: driver._id,
        name: driver.name,
        firstName: driver.firstName,
        lastName: driver.lastName,
        email: driver.email,
        phone: driver.phone,
        cnic: driver.cnic,
        role: driver.role,
        status: driver.status,
        sector: driver.sector,
      },
      token
    });
  } catch (error) {
    console.error('Driver Signup Error:', error);
    res.status(500).json({ message: 'Error creating account', error: error.message });
  }
};

exports.getDrivers = async (req, res) => {
  try {
    const { sector } = req.query;
    let query = { status: { $ne: 'pending' } };
    if (sector && sector !== 'Unassigned') {
      const sectorRegex = new RegExp(`^${sector}$`, 'i');
      query = {
        status: { $ne: 'pending' },
        $or: [
          { sector: sectorRegex },
          { route: sectorRegex }
        ]
      };
    }
    const drivers = await Driver.find(query).sort({ createdAt: -1 });
    res.json({ success: true, data: drivers });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to fetch drivers' });
  }
};

exports.getPendingDrivers = async (_req, res) => {
  try {
    const drivers = await Driver.find({ status: 'pending' });
    res.json({ success: true, data: drivers });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to fetch pending drivers' });
  }
};

exports.approveDriver = async (req, res) => {
  try {
    const driver = await Driver.findOne({ id: req.params.id }) || await Driver.findById(req.params.id);
    if (!driver) return res.status(404).json({ success: false, error: 'Driver not found' });

    driver.status = 'Off Duty';
    await driver.save();

    const io = req.app.get('io');
    if (io) {
      io.emit('driver_updated', { type: 'approved', data: driver });
      io.emit('data_updated', { resource: 'drivers' });
    }

    const token = jwt.sign(
      { id: driver._id, role: 'driver' },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    res.json({
      success: true,
      data: driver,
      user: driver,
      token
    });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to approve driver' });
  }
};

exports.updateDutyStatus = async (req, res) => {
  try {
    const { isOnDuty } = req.body;
    const driver = await Driver.findById(req.params.id) || await Driver.findOne({ id: req.params.id });

    if (!driver) return res.status(404).json({ success: false, error: 'Driver not found' });

    driver.isOnDuty = isOnDuty;
    driver.status = isOnDuty ? 'On Route' : 'Off Duty';
    await driver.save();

    await syncDriverDutyLog(driver._id, isOnDuty);

    const io = req.app.get('io');
    if (io) {
      io.emit('driver_updated', { type: 'duty_change', data: driver });
      io.emit('data_updated', { resource: 'drivers' });
    }

    res.json({ success: true, data: driver });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to update duty status' });
  }
};

exports.createDriver = async (req, res) => {
  try {
    const driver = await Driver.create(req.body);
    const io = req.app.get('io');
    if (io) {
      io.emit('driver_updated', { type: 'created', data: driver });
      io.emit('data_updated', { resource: 'drivers' });
    }
    res.status(201).json({ success: true, data: driver });
  } catch (err) {
    res.status(400).json({ success: false, error: 'Failed to create driver', details: err.message });
  }
};

exports.updateDriver = async (req, res) => {
  try {
    const driver = await Driver.findOne({ id: req.params.id }) || await Driver.findById(req.params.id);
    if (!driver) return res.status(404).json({ success: false, error: 'Driver not found' });

    Object.assign(driver, req.body);

    if (req.body.hasOwnProperty('isOnDuty')) {
      driver.status = req.body.isOnDuty ? 'On Route' : 'Off Duty';
    }

    await driver.save();

    if (req.body.hasOwnProperty('isOnDuty')) {
      await syncDriverDutyLog(driver._id, req.body.isOnDuty);
    }

    const io = req.app.get('io');
    if (io) {
      io.emit('driver_updated', { type: 'updated', data: driver });
      io.emit('data_updated', { resource: 'drivers' });
    }

    res.json({ success: true, data: driver });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to update driver', details: err.message });
  }
};

exports.deleteDriver = async (req, res) => {
  try {
    const driver = await Driver.findOneAndDelete({ id: req.params.id }) || await Driver.findByIdAndDelete(req.params.id);
    if (!driver) return res.status(404).json({ success: false, error: 'Driver not found' });

    const io = req.app.get('io');
    if (io) {
      io.emit('driver_updated', { type: 'deleted', id: req.params.id });
      io.emit('data_updated', { resource: 'drivers' });
    }
    res.json({ success: true, message: 'Driver deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to delete driver', details: err.message });
  }
};

exports.getDriverHistory = async (req, res) => {
  try {
    const DriverDutyLog = require('../models/DriverDutyLog');
    const logs = await DriverDutyLog.find({ driverId: req.params.id })
      .sort({ createdAt: -1 });

    res.json({ success: true, data: logs });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to fetch driver history', details: err.message });
  }
};
