const mongoose = require('mongoose');
const Bin = require('../models/Bin');
const Driver = require('../models/Driver');
const Sweeper = require('../models/Sweeper');
const SweeperUser = require('../models/SweeperUser');
const SweeperSector = require('../models/SweeperSector');
const SweeperNotification = require('../models/SweeperNotification');
const ZonalManager = require('../models/ZonalManager');
const Sector = require('../models/Sector');
const DutyLocation = require('../models/DutyLocation');
const { sendFCMNotification } = require('../utils/fcmNotify');

const parseAssignedSectors = (driverLike = {}) => {
  const raw = [driverLike.currentRoute, driverLike.sector, driverLike.route]
    .filter(Boolean)
    .join(',');
  return [...new Set(
    raw
      .split(/[;,|]/)
      .map((s) => s.trim())
      .filter((s) => s && s !== 'Unassigned' && s !== 'N/A')
  )];
};

const buildSectorQuery = (sectors = []) => {
  const regexes = sectors.map((sector) => new RegExp(`^${sector}$`, 'i'));
  if (!regexes.length) return null;
  return {
    $or: [
      { sector: { $in: regexes } },
      { sectorName: { $in: regexes } }
    ]
  };
};

const getDriverAssignedSectors = async (driverDoc) => {
  const fromDriver = parseAssignedSectors(driverDoc || {});
  let fromSectorDocs = [];
  if (driverDoc?._id) {
    const sectorDocs = await Sector.find({ driverId: driverDoc._id }).select('name -_id');
    fromSectorDocs = sectorDocs.map((s) => String(s.name || '').trim()).filter(Boolean);
  }
  return [...new Set([...fromDriver, ...fromSectorDocs])];
};

exports.getDashboardStats = async (req, res) => {
  try {
    const { sector } = req.query;
    let query = {};

    if (sector && sector !== 'Unassigned') {
      const sectorRegex = new RegExp(`^${sector}$`, 'i');
      query = {
        $or: [
          { sector: sectorRegex },
          { route: sectorRegex },
          { area: sectorRegex },
          { sectorName: sectorRegex }
        ]
      };
    }

    const totalDustbins = await Bin.countDocuments(query);
    const fullBins = await Bin.countDocuments({ ...query, level: { $gte: 80 } });
    const partialBins = await Bin.countDocuments({ ...query, level: { $gte: 30, $lt: 80 } });
    const emptyBins = await Bin.countDocuments({ ...query, level: { $lt: 30 } });

    const driversOnDuty = await Driver.countDocuments({ ...query, status: 'On Route' });
    const sweepersOnDuty = await Sweeper.countDocuments({
      ...query,
      status: { $in: ['On Duty', 'Assigned Duty', 'Present'] },
    });

    let sweepersPresent = sweepersOnDuty;
    if (sector && sector !== 'Unassigned') {
      const sectorDoc = await Sector.findOne({ name: new RegExp(`^${sector}$`, 'i') });
      if (sectorDoc) {
        const mobileCount = await SweeperUser.countDocuments({
          status: 'approved',
          sectorId: sectorDoc._id,
        });
        sweepersPresent = Math.max(sweepersOnDuty, mobileCount);
      }
    }

    // Fetch pending approvals and active alerts
    const pendingApprovals = await DutyLocation.find({ approvalStatus: 'pending' })
      .sort({ completedAt: -1 })
      .limit(3)
      .populate('sweeperId', 'name')
      .populate('streetId', 'name');

    const recentFullBins = await Bin.find({ ...query, level: { $gte: 80 } })
      .sort({ lastUpdated: -1 })
      .limit(3);

    const activities = [];
    
    pendingApprovals.forEach(d => {
      activities.push({
        id: `approval-${d._id}`,
        type: 'approval',
        message: `${d.sweeperId?.name || 'A sweeper'} submitted work for approval`,
        location: d.streetId?.name || 'Assigned Area',
        time: d.completedAt ? new Date(d.completedAt).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) : 'Recently',
        status: 'warning',
        timestamp: d.completedAt ? new Date(d.completedAt).getTime() : 0
      });
    });

    recentFullBins.forEach(b => {
      activities.push({
        id: `bin-${b._id}`,
        type: 'alert',
        message: `Bin Alert: Critical fill level (${Math.round(b.level)}%)`,
        location: b.location || b.area || 'Sector',
        time: b.lastUpdated ? new Date(b.lastUpdated).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'}) : 'Recently',
        status: 'critical',
        timestamp: b.lastUpdated ? new Date(b.lastUpdated).getTime() : 0
      });
    });

    activities.sort((a, b) => b.timestamp - a.timestamp);
    const recentActivity = activities.slice(0, 4);

    res.json({
      success: true,
      data: {
        stats: {
          totalDustbins,
          fullBins,
          partialBins,
          emptyBins,
          activeAlerts: fullBins,
          driversOnDuty,
          sweepersPresent
        },
        recentActivity: recentActivity.length > 0 ? recentActivity : [
          { id: 'fallback-1', message: 'Monitoring systems active', location: sector || 'Central', time: 'Just now', status: 'info' }
        ]
      }
    });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching dashboard stats', error: error.message });
  }
};

exports.getPendingSweepersAdmin = async (_req, res) => {
  try {
    const sweepers = await SweeperUser.find({ status: 'pending' })
      .select('-password')
      .sort({ createdAt: -1 });
    return res.json({ success: true, data: sweepers });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching pending sweepers.', error: err.message });
  }
};

exports.getAllSweepersAdmin = async (_req, res) => {
  try {
    const sweepers = await SweeperUser.find()
      .select('-password')
      .populate('sectorId', 'name centerLatitude centerLongitude radiusMeters')
      .populate('zonalManagerId', 'name email phone')
      .sort({ createdAt: -1 });
    return res.json({ success: true, data: sweepers });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching all sweepers.', error: err.message });
  }
};

exports.approveSweeperAdmin = async (req, res) => {
  try {
    const { sweeperId, sectorId, zonalManagerId } = req.body;

    const sweeper = await SweeperUser.findById(sweeperId);
    if (!sweeper) return res.status(404).json({ message: 'Sweeper not found.' });

    sweeper.status = 'approved';
    sweeper.approvedAt = new Date();

    // ── Assign sector ──────────────────────────────────────────────────────
    if (sectorId) sweeper.sectorId = sectorId;

    // ── Auto-link zonalManagerId ───────────────────────────────────────────
    // Priority 1: explicit zonalManagerId passed from admin panel
    // Priority 2: auto-lookup from the sector's assigned manager
    if (zonalManagerId) {
      sweeper.zonalManagerId = zonalManagerId;
    } else if (sectorId) {
      // Look up the sector to find its zonal manager automatically
      const sector = await Sector.findById(sectorId);
      if (sector && sector.managerId) {
        sweeper.zonalManagerId = sector.managerId;
      }
    }

    await sweeper.save();

    // ── Update Sector with new Sweeper ─────────────────────────────────────
    if (sectorId) {
      await Sector.findByIdAndUpdate(
        sectorId,
        { $addToSet: { sweeperIds: sweeper._id } }
      );
    }

    // ── Sync with legacy Sweeper record for Zonal Manager app ─────────────
    try {
      const sectorObj = await Sector.findById(sectorId);
      const updateData = {
        id: sweeper.employeeId || sweeper._id.toString(),
        name: sweeper.name,
        area: sectorObj ? sectorObj.name : 'Unassigned',
        sector: sectorObj ? sectorObj.name : 'Unassigned',
        status: 'On Duty',
        zonalManagerId: sweeper.zonalManagerId
      };

      const query = sweeper.employeeId 
        ? { $or: [{ id: sweeper.employeeId }, { name: sweeper.name }] }
        : { name: sweeper.name };

      await Sweeper.findOneAndUpdate(
        query,
        updateData,
        { upsert: true, new: true, setDefaultsOnInsert: true }
      );
    } catch (legacyErr) {
      console.warn('Legacy Sweeper sync failed:', legacyErr.message);
    }

    // ── Send approval notification to sweeper ──────────────────────────────
    await SweeperNotification.create({
      sweeperId,
      message: 'Your BinBuzz account has been approved! You can now login and start your duties.',
      type: 'approval',
    });

    if (sweeper.fcmToken) {
      await sendFCMNotification(
        sweeper.fcmToken,
        '✅ Account Approved',
        'Your BinBuzz account has been approved! You can now login.'
      );
    }

    // ── Notify zonal manager about new sweeper ─────────────────────────────
    if (sweeper.zonalManagerId) {
      const manager = await ZonalManager.findById(sweeper.zonalManagerId);
      if (manager && manager.fcmToken) {
        await sendFCMNotification(
          manager.fcmToken,
          '👷 New Sweeper Assigned',
          `${sweeper.name} has been assigned to your sector.`
        );
      }
    }

    // Re-fetch with populated fields for response
    const populated = await SweeperUser.findById(sweeperId)
      .select('-password')
      .populate('sectorId', 'name centerLatitude centerLongitude radiusMeters')
      .populate('zonalManagerId', 'name email phone');

    const io = req.app.get('io');
    if (io) {
      io.emit('sweeper_updated', { type: 'approved', data: populated });
      io.emit('data_updated', { resource: 'sweepers' });
      if (sectorId) {
        io.emit('data_updated', { resource: 'sectors' });
      }
    }

    return res.json({ success: true, message: 'Sweeper approved.', data: populated });
  } catch (err) {
    res.status(500).json({ message: 'Error approving sweeper.', error: err.message });
  }
};

exports.rejectSweeperAdmin = async (req, res) => {
  try {
    const { sweeperId, reason } = req.body;

    const sweeper = await SweeperUser.findById(sweeperId);
    if (!sweeper) return res.status(404).json({ message: 'Sweeper not found.' });

    sweeper.status = 'rejected';
    sweeper.rejectionReason = reason || 'No reason specified.';
    await sweeper.save();

    await SweeperNotification.create({
      sweeperId,
      message: `Your account has been rejected. Reason: ${sweeper.rejectionReason}`,
      type: 'rejection',
    });

    if (sweeper.fcmToken) {
      await sendFCMNotification(sweeper.fcmToken, '❌ Account Rejected', sweeper.rejectionReason);
    }

    const io = req.app.get('io');
    if (io) {
      io.emit('sweeper_updated', { type: 'rejected', data: sweeper });
      io.emit('data_updated', { resource: 'sweepers' });
    }

    return res.json({ success: true, message: 'Sweeper rejected.', data: sweeper });
  } catch (err) {
    res.status(500).json({ message: 'Error rejecting sweeper.', error: err.message });
  }
};

exports.getSweeperSectors = async (_req, res) => {
  try {
    const sectors = await Sector.find()
      .populate('managerId', 'name email');
    // Map managerId to zonalManagerId for frontend compatibility
    const mapped = sectors.map(s => ({
      _id: s._id,
      name: s.name,
      centerLatitude: s.centerLatitude,
      centerLongitude: s.centerLongitude,
      radiusMeters: s.radiusMeters,
      zonalManagerId: s.managerId || null,
    }));
    return res.json({ success: true, data: mapped });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching sectors.', error: err.message });
  }
};

exports.createSweeperSector = async (req, res) => {
  try {
    const { name, centerLatitude, centerLongitude, radiusMeters, zonalManagerId } = req.body;
    const sector = await SweeperSector.create({ name, centerLatitude, centerLongitude, radiusMeters, zonalManagerId });
    const io = req.app.get('io');
    if (io) {
      io.emit('sector_updated', { type: 'created', data: sector });
      io.emit('data_updated', { resource: 'sectors' });
    }
    return res.status(201).json({ success: true, message: 'Sector created.', data: sector });
  } catch (err) {
    res.status(500).json({ message: 'Error creating sector.', error: err.message });
  }
};

// ─────────────────────────────────────
// BIN MANAGEMENT
// ─────────────────────────────────────

exports.getDriverBins = async (req, res) => {
  try {
    if (req.auth?.role === 'driver' && req.params.id !== req.auth.id) {
      return res.status(403).json({ success: false, error: 'Access denied for requested driver' });
    }

    const driver = await Driver.findById(req.params.id) || await Driver.findOne({ id: req.params.id });
    if (!driver) return res.status(404).json({ success: false, error: 'Driver not found' });

    const sectors = await getDriverAssignedSectors(driver);
    if (!sectors.length) {
      return res.json({ success: true, data: [] });
    }

    const bins = await Bin.find(buildSectorQuery(sectors));
    res.json({ success: true, data: bins });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to fetch driver bins' });
  }
};

exports.getMyDriverBins = async (req, res) => {
  try {
    const driver = await Driver.findById(req.auth.id);
    if (!driver) return res.status(404).json({ success: false, error: 'Driver not found' });

    const sectors = await getDriverAssignedSectors(driver);
    if (!sectors.length) {
      return res.json({ success: true, data: [] });
    }

    const bins = await Bin.find(buildSectorQuery(sectors)).sort({ level: -1, updatedAt: -1 });
    return res.json({ success: true, data: bins, sectors });
  } catch (_err) {
    return res.status(500).json({ success: false, error: 'Failed to fetch my driver bins' });
  }
};

exports.getBinsBySector = async (req, res) => {
  try {
    const sector = req.params.name;
    if (req.auth?.role === 'driver') {
      const driver = await Driver.findById(req.auth.id).select('sector route currentRoute');
      if (!driver) return res.status(404).json({ success: false, error: 'Driver not found' });
      const assigned = (await getDriverAssignedSectors(driver)).map((s) => s.toLowerCase());
      if (!assigned.includes(sector.toLowerCase())) {
        return res.status(403).json({ success: false, error: 'Access denied for requested sector' });
      }
    }

    const sectorRegex = new RegExp(`^${sector}$`, 'i');
    const bins = await Bin.find({
      $or: [
        { sector: sectorRegex },
        { sectorName: sectorRegex }
      ]
    });
    res.json({ success: true, data: bins });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to fetch sector bins' });
  }
};

exports.getMyUrgentBins = async (req, res) => {
  try {
    const driver = await Driver.findById(req.auth.id).select('sector route currentRoute');
    if (!driver) return res.status(404).json({ success: false, error: 'Driver not found' });

    const assignedSectors = await getDriverAssignedSectors(driver);
    if (!assignedSectors.length) {
      return res.json({ success: true, data: [] });
    }

    const sectorQuery = buildSectorQuery(assignedSectors);
    const bins = await Bin.find({
      level: { $gte: 90 },
      ...sectorQuery
    }).sort({ level: -1, updatedAt: -1 });

    return res.json({ success: true, data: bins, sectors: assignedSectors });
  } catch (_err) {
    return res.status(500).json({ success: false, error: 'Failed to fetch urgent bins' });
  }
};

exports.getUrgentBins = async (_req, res) => {
  try {
    let query = { level: { $gte: 80 } };
    if (_req.auth?.role === 'driver') {
      const driver = await Driver.findById(_req.auth.id).select('sector route currentRoute');
      const assignedSectors = await getDriverAssignedSectors(driver || {});
      if (!assignedSectors.length) {
        return res.json({ success: true, data: [] });
      }
      query = {
        ...query,
        ...buildSectorQuery(assignedSectors)
      };
    }
    const bins = await Bin.find(query).sort({ level: -1 });
    res.json({ success: true, data: bins });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to fetch urgent bins' });
  }
};

exports.getAllBins = async (req, res) => {
  try {
    const { sector } = req.query;
    let query = {};

    if (sector && sector !== 'Unassigned' && sector !== 'all') {
      const sectorRegex = new RegExp(`^${sector}$`, 'i');
      query = {
        $or: [
          { sector: sectorRegex },
          { sectorName: sectorRegex }
        ]
      };

      const sectorDoc = await Sector.findOne({ name: sectorRegex });
      if (sectorDoc && sectorDoc.boundary && sectorDoc.boundary.coordinates) {
        query.$or.push({
          geoLocation: {
            $geoWithin: {
              $geometry: sectorDoc.boundary
            }
          }
        });
      }
    }

    const bins = await Bin.find(query).sort({ createdAt: -1 });
    res.json({ success: true, data: bins });
  } catch (err) {
    console.error('Error fetching bins:', err);
    res.status(500).json({ success: false, error: 'Failed to fetch bins' });
  }
};

exports.createBin = async (req, res) => {
  try {
    const bin = await Bin.create(req.body);
    const io = req.app.get('io');
    if (io) {
      io.emit('bin-update', bin);
      io.emit('data_updated', { resource: 'bins' });
    }

    res.status(201).json({ success: true, data: bin });
  } catch (err) {
    res.status(400).json({ success: false, error: 'Failed to create bin', details: err.message });
  }
};

exports.updateBin = async (req, res) => {
  try {
    const { id } = req.params;
    const bin = await Bin.findByIdAndUpdate(
      mongoose.Types.ObjectId.isValid(id) ? id : null,
      req.body,
      { new: true }
    ) || await Bin.findOneAndUpdate({ binId: id }, req.body, { new: true });

    if (!bin) return res.status(404).json({ success: false, error: 'Bin not found' });
    
    const io = req.app.get('io');
    if (io) {
      io.emit('bin-update', bin);
      io.emit('data_updated', { resource: 'bins' });
    }


    res.json({ success: true, data: bin });
  } catch (err) {
    res.status(400).json({ success: false, error: 'Failed to update bin', details: err.message });
  }
};

exports.getBinById = async (req, res) => {
  try {
    const { id } = req.params;
    const mongoose = require('mongoose');
    let bin = null;

    if (mongoose.Types.ObjectId.isValid(id)) {
      bin = await Bin.findById(id);
    }
    if (!bin) {
      bin = await Bin.findOne({ binId: id });
    }
    if (!bin) {
      return res.status(404).json({ success: false, error: 'Bin not found' });
    }

    // Fetch related sector info
    const sector = await Sector.findOne({
      $or: [
        { name: new RegExp(`^${bin.sector}$`, 'i') },
      ],
    }).populate('driverId').populate('managerId').populate('sweeperIds');

    res.json({
      success: true,
      data: {
        bin,
        sector: sector || null,
        manager: sector?.managerId || null,
        driver: sector?.driverId || null,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to fetch bin details', details: err.message });
  }
};

exports.markBinCleaned = async (req, res) => {
  try {
    const { id } = req.params;
    const mongoose = require('mongoose');
    let bin = null;

    if (mongoose.Types.ObjectId.isValid(id)) {
      bin = await Bin.findById(id);
    }
    if (!bin) {
      bin = await Bin.findOne({ binId: id });
    }
    if (!bin) {
      return res.status(404).json({ success: false, error: 'Bin not found' });
    }

    bin.level = 0;
    bin.fillLevel = 0;
    bin.status = 'empty';
    bin.color = '#2ecc71';
    bin.button = 'NO ACTION NEEDED';
    await bin.save();

    // Track collection in driver's active duty log
    const driverId = req.body.driverId || (req.auth && req.auth.id);
    if (driverId) {
      try {
        const DriverDutyLog = require('../models/DriverDutyLog');
        let activeLog = await DriverDutyLog.findOne({ driverId, status: 'active' });
        
        // If they did not start duty explicitly but are collecting a bin, automatically start a session for them!
        if (!activeLog) {
          const options = { year: 'numeric', month: 'short', day: 'numeric' };
          const todayStr = new Date().toLocaleDateString('en-US', options);
          activeLog = await DriverDutyLog.create({
            driverId,
            date: todayStr,
            startTime: new Date(),
            status: 'active'
          });
        }
        
        // Avoid duplicate log of the same bin within a very short time (e.g. 5 minutes)
        const alreadyLogged = activeLog.collections.some(
          (c) => String(c.binId) === String(bin._id || bin.binId) && 
                 (new Date() - new Date(c.collectedAt)) < 300000
        );
        
        if (!alreadyLogged) {
          activeLog.collections.push({
            binId: String(bin._id || bin.binId),
            number: bin.binId || bin.number || 'N/A',
            location: bin.location || 'Unknown Area',
            latitude: bin.latitude || 32.5839,
            longitude: bin.longitude || 71.5255,
            collectedAt: new Date()
          });
          activeLog.binsCount = activeLog.collections.length;
          activeLog.distance = `${(activeLog.collections.length * 1.2).toFixed(1)} km`;
          await activeLog.save();
          console.log(`💾 [Collection] Recorded Bin #${bin.binId} collection under Driver ${driverId} active duty log`);
        }
      } catch (err) {
        console.error('Error logging driver bin collection:', err);
      }
    }

    const io = req.app.get('io');
    if (io) {
      io.emit('bin-update', bin);
      io.emit('data_updated', { resource: 'bins' });
    }

    res.json({ success: true, message: 'Bin marked as cleaned', data: bin });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to mark bin as cleaned', details: err.message });
  }
};

exports.sendBinAlert = async (req, res) => {
  try {
    const { id } = req.params;
    const mongoose = require('mongoose');
    let bin = null;

    if (mongoose.Types.ObjectId.isValid(id)) {
      bin = await Bin.findById(id);
    }
    if (!bin) {
      bin = await Bin.findOne({ binId: id });
    }
    if (!bin) {
      return res.status(404).json({ success: false, error: 'Bin not found' });
    }

    // Find the sector and its assigned driver and manager
    const sector = await Sector.findOne({
      $or: [{ name: new RegExp(`^${bin.sector}$`, 'i') }],
    }).populate('driverId').populate('managerId');

    const io = req.app.get('io');

    // Emit a socket event so connected drivers get the alert
    if (io) {
      const sectorRoom = `sector:${String(bin.sector || '').toLowerCase()}`;
      const payload = {
        binId: bin.binId,
        level: bin.level,
        sector: bin.sector,
        location: bin.location,
        message: `Bin #${bin.binId} needs attention! Fill level: ${bin.level}%`,
        driverId: sector?.driverId?._id || null,
        timestamp: new Date(),
        data: bin,
        action: 'navigate'
      };
      io.to(sectorRoom).emit('bin-alert', payload);
      if (sector?.driverId?._id) {
        io.to(`user:${String(sector.driverId._id)}`).emit('bin-alert', payload);
      }
    }

    // Create persistent database alert for Zonal Manager
    try {
      const SweeperAlert = require('../models/SweeperAlert');
      const managerId = sector?.managerId?._id || sector?.managerId || null;
      
      await SweeperAlert.create({
        type: 'full-bin',
        zonalManagerId: managerId,
        message: `Manual Alert: Bin #${bin.binId} needs attention! Fill level: ${bin.level}% at ${bin.location}`,
        latitude: bin.latitude,
        longitude: bin.longitude,
        timestamp: new Date()
      });
      console.log(`💾 [Alert] Persistent manual bin alert created for Bin #${bin.binId}`);
    } catch (alertErr) {
      console.warn('Failed to create persistent manual alert:', alertErr.message);
    }

    // If driver has FCM token, send push notification
    if (sector?.driverId?.fcmToken) {
      try {
        await sendFCMNotification(
          sector.driverId.fcmToken,
          '🚨 Bin Alert',
          `Bin #${bin.binId} in ${bin.sector} needs attention! Fill level: ${bin.level}%`
        );
      } catch (fcmErr) {
        console.warn('FCM notification failed:', fcmErr.message);
      }
    }

    res.json({
      success: true,
      message: `Alert sent for Bin #${bin.binId}`,
      driver: sector?.driverId
        ? { name: [sector.driverId.firstName, sector.driverId.lastName].filter(Boolean).join(' ') || sector.driverId.name }
        : null,
    });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to send alert', details: err.message });
  }
};

// ─────────────────────────────────────
// SECTOR MANAGEMENT (General)
// ─────────────────────────────────────

exports.getAllSectors = async (_req, res) => {
  try {
    const sectors = await Sector.find()
      .populate('driverId')
      .populate('sweeperIds')
      .populate('managerId');
    res.json({ success: true, data: sectors });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to fetch sectors' });
  }
};

exports.getSectorById = async (req, res) => {
  try {
    const sector = await Sector.findById(req.params.id)
      .populate('driverId')
      .populate('sweeperIds')
      .populate('managerId');
    if (!sector) return res.status(404).json({ success: false, error: 'Sector not found' });
    res.json({ success: true, data: sector });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to fetch sector' });
  }
};

exports.createSector = async (req, res) => {
  try {
    const { name, driverId, sweeperIds, managerId, boundaryCoords } = req.body;
    const existing = await Sector.findOne({ name });
    if (existing) return res.status(400).json({ success: false, error: 'Sector with this name already exists' });

    if (Array.isArray(boundaryCoords) && boundaryCoords.length >= 4) {
      // GeoJSON Polygon: [ [ [lng, lat], [lng, lat], [lng, lat], [lng, lat], [lng, lat] ] ]
      const ring = boundaryCoords
        .filter(c => c && (c.lat !== '' && c.lng !== '') && !isNaN(parseFloat(c.lat)) && !isNaN(parseFloat(c.lng)))
        .map(c => [parseFloat(c.lng), parseFloat(c.lat)]);
      
      if (ring.length >= 4) {
        // Close the ring if not already closed
        const first = ring[0];
        const last = ring[ring.length - 1];
        if (first[0] !== last[0] || first[1] !== last[1]) {
          ring.push([...first]);
        }
        
        boundary = {
          type: 'Polygon',
          coordinates: [ring]
        };
      }
    }

    const sector = await Sector.create({
      name,
      driverId: driverId || null,
      sweeperIds: sweeperIds || [],
      managerId: managerId || null,
      boundary: boundary
    });

    if (managerId) {
      await ZonalManager.findByIdAndUpdate(managerId, { sector: name, status: 'approved' });
      if (driverId) await Driver.findByIdAndUpdate(driverId, { route: name, sector: name, zonalManagerId: managerId });
      if (sweeperIds && sweeperIds.length > 0) {
        const sweeperIdStrings = sweeperIds.map(id => id.toString());
        await Sweeper.updateMany({ $or: [{ _id: { $in: sweeperIds } }, { id: { $in: sweeperIdStrings } }] }, { area: name, sector: name, zonalManagerId: managerId });
        await SweeperUser.updateMany({ _id: { $in: sweeperIds } }, { sectorId: sector._id, zonalManagerId: managerId });
      }
    }

    const io = req.app.get('io');
    if (io) {
      io.emit('sector_updated', { type: 'created', data: sector });
      io.emit('data_updated', { resource: 'sectors' });
    }

    res.status(201).json({ success: true, data: sector });
  } catch (err) {
    res.status(400).json({ success: false, error: 'Failed to create sector', details: err.message });
  }
};

exports.updateSector = async (req, res) => {
  try {
    const { name, driverId, sweeperIds, managerId, boundaryCoords } = req.body;
    const sector = await Sector.findById(req.params.id);
    if (!sector) return res.status(404).json({ success: false, error: 'Sector not found' });

    if (name) sector.name = name;
    if (driverId !== undefined) sector.driverId = driverId;
    if (sweeperIds !== undefined) sector.sweeperIds = sweeperIds;
    if (managerId !== undefined) sector.managerId = managerId;

    if (Array.isArray(boundaryCoords) && boundaryCoords.length >= 4) {
      const ring = boundaryCoords
        .filter(c => c && (c.lat !== '' && c.lng !== '') && !isNaN(parseFloat(c.lat)) && !isNaN(parseFloat(c.lng)))
        .map(c => [parseFloat(c.lng), parseFloat(c.lat)]);
      
      if (ring.length >= 4) {
        const first = ring[0];
        const last = ring[ring.length - 1];
        if (first[0] !== last[0] || first[1] !== last[1]) {
          ring.push([...first]);
        }
        sector.boundary = {
          type: 'Polygon',
          coordinates: [ring]
        };
      }
    }

    await sector.save();

    if (sector.managerId) {
      await ZonalManager.findByIdAndUpdate(sector.managerId, { sector: sector.name, status: 'approved' });
      if (sector.driverId) {
        await Driver.findByIdAndUpdate(sector.driverId, { route: sector.name, sector: sector.name, zonalManagerId: sector.managerId });
      }
      if (sector.sweeperIds && sector.sweeperIds.length > 0) {
        const sweeperIdStrings = sector.sweeperIds.map(id => id.toString());
        await Sweeper.updateMany({ $or: [{ _id: { $in: sector.sweeperIds } }, { id: { $in: sweeperIdStrings } }] }, { area: sector.name, sector: sector.name, zonalManagerId: sector.managerId });
        // Update the mobile app SweeperUser accounts too
        await SweeperUser.updateMany({ _id: { $in: sector.sweeperIds } }, { sectorId: sector._id, zonalManagerId: sector.managerId });
      }
    }

    const io = req.app.get('io');
    if (io) {
      io.emit('sector_updated', { type: 'updated', data: sector });
      io.emit('data_updated', { resource: 'sectors' });
    }

    res.json({ success: true, data: sector });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to update sector', details: err.message });
  }
};

exports.deleteSector = async (req, res) => {
  try {
    const sector = await Sector.findByIdAndDelete(req.params.id);
    if (!sector) return res.status(404).json({ success: false, error: 'Sector not found' });
    
    const io = req.app.get('io');
    if (io) {
      io.emit('sector_updated', { type: 'deleted', id: req.params.id });
      io.emit('data_updated', { resource: 'sectors' });
    }

    res.json({ success: true, message: 'Sector deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to delete sector' });
  }
};
