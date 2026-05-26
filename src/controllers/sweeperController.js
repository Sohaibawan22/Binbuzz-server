const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const Sweeper = require('../models/Sweeper'); // Admin perception of sweeper
const SweeperUser = require('../models/SweeperUser'); // Sweeper App user
const SweeperSector = require('../models/SweeperSector');
const Attendance = require('../models/Attendance');
const DutyLog = require('../models/DutyLog');
const DutyLocation = require('../models/DutyLocation');
const SweeperNotification = require('../models/SweeperNotification');
const SweeperAlert = require('../models/SweeperAlert');
const ZonalManager = require('../models/ZonalManager');
const LocationLog = require('../models/LocationLog');
const Street = require('../models/Street');
const Sector = require('../models/Sector');
const { haversine, distanceToSegment } = require('../utils/haversine');
const { compareImages } = require('../utils/imageCompare');
const { sendFCMNotification } = require('../utils/fcmNotify');

const JWT_SECRET = process.env.JWT_SECRET || 'binbuzz-secret-key-2026';

// ── HELPER: Normalize Coordinates (handles legacy incorrect scale) ──
function normCoord(val, isLat) {
  if (val === undefined || val === null) return null;
  let v = Number(val);
  const limit = isLat ? 90 : 180;
  while (Math.abs(v) > limit && v !== 0) v /= 10;
  return v;
}

// ── HELPER: Calculate Distance to Duty Geofence ──
const calculateDistanceToDuty = (lat, lng, street, sector, dutyLocation) => {
  const latitude = normCoord(lat, true);
  const longitude = normCoord(lng, false);

  let distance = 0;
  let radiusMeters = 10;
  let geofenceType = 'sector';

  if (street) {
    geofenceType = 'street';
    radiusMeters = 10; // Forced to 10m as requested for precision
    
    // If street has two points defined, check distance to segment
    if (street.startLatitude != null && street.endLatitude != null) {
      distance = distanceToSegment(
        latitude, longitude, 
        normCoord(street.startLatitude, true), normCoord(street.startLongitude, false), 
        normCoord(street.endLatitude, true), normCoord(street.endLongitude, false)
      );
    } else {
      // Fallback to street midpoint
      distance = haversine(
        latitude, longitude, 
        normCoord(street.latitude, true), normCoord(street.longitude, false)
      );
    }
  } else if (dutyLocation && dutyLocation.latitude != null && dutyLocation.longitude != null) {
    // If no street but dutyLocation has explicit coordinates (point duty)
    geofenceType = 'point';
    radiusMeters = 10;
    distance = haversine(
      latitude, longitude,
      normCoord(dutyLocation.latitude, true), normCoord(dutyLocation.longitude, false)
    );
  } else if (sector) {
    distance = haversine(
      latitude, longitude, 
      normCoord(sector.centerLatitude, true), normCoord(sector.centerLongitude, false)
    );
    radiusMeters = 10; // Cap fallback to 10m for strict duty enforcement
    geofenceType = 'sector';
  }

  return { distance, radiusMeters, geofenceType, withinRange: distance <= radiusMeters };
};

const enrichSweeperRecord = async (base) => {
  const sweeperObj = { ...base };
  const suId = sweeperObj.sweeperUserId;
  if (!suId) return sweeperObj;

  const duty = await DutyLocation.findOne({
    sweeperId: suId,
    $or: [
      { status: { $in: ['pending', 'in-progress'] } },
      { approvalStatus: 'pending' },
    ],
  })
    .populate('streetId')
    .sort({ createdAt: -1 });

  if (duty) {
    sweeperObj.dutyLocation = duty.streetId?.name || duty.title || 'Assigned';
    sweeperObj.activeDutyId = duty._id;
    sweeperObj.dutyStatus = duty.status;
    sweeperObj.approvalStatus = duty.approvalStatus;
    sweeperObj.beforePhoto = duty.beforePhoto;
    sweeperObj.afterPhoto = duty.afterPhoto;
    sweeperObj.rejectionReason = duty.rejectionReason;
    sweeperObj.dutyTitle = duty.title;
    sweeperObj.dutyDescription = duty.description;
    sweeperObj.completedAt = duty.completedAt;
    sweeperObj.completionLatitude = duty.completionLatitude;
    sweeperObj.completionLongitude = duty.completionLongitude;
  }

  const latestLoc = await LocationLog.findOne({ sweeperId: suId }).sort({ timestamp: -1 });
  if (latestLoc) {
    sweeperObj.latitude = latestLoc.latitude;
    sweeperObj.longitude = latestLoc.longitude;
    sweeperObj.lastSeen = latestLoc.timestamp;
  }
  return sweeperObj;
};

exports.getSweepers = async (req, res) => {
  try {
    const { sector, managerId } = req.query;
    let sectorDoc = null;

    if (managerId && mongoose.Types.ObjectId.isValid(managerId)) {
      sectorDoc = await Sector.findOne({ managerId });
    }
    if (!sectorDoc && sector && sector !== 'Unassigned') {
      sectorDoc = await Sector.findOne({ name: new RegExp(`^${sector}$`, 'i') });
    }

    const sectorName = sectorDoc?.name || (sector && sector !== 'Unassigned' ? sector : null);

    const legacyFilters = [{ status: { $ne: 'Pending' } }];
    if (sectorName) {
      const sectorRegex = new RegExp(`^${sectorName}$`, 'i');
      legacyFilters.push({ $or: [{ sector: sectorRegex }, { area: sectorRegex }] });
    }
    if (managerId && mongoose.Types.ObjectId.isValid(managerId)) {
      legacyFilters.push({ zonalManagerId: managerId });
    }
    const legacyQuery = legacyFilters.length > 1 ? { $and: legacyFilters } : legacyFilters[0];

    const legacySweepers = await Sweeper.find(legacyQuery).sort({ createdAt: -1 });

    let suQuery = { status: 'approved' };
    if (managerId && mongoose.Types.ObjectId.isValid(managerId)) {
      suQuery = {
        status: 'approved',
        $or: [
          { zonalManagerId: managerId },
          ...(sectorDoc ? [{ sectorId: sectorDoc._id }] : []),
        ],
      };
    } else if (sectorDoc) {
      suQuery.sectorId = sectorDoc._id;
    }

    const sweeperUsers = await SweeperUser.find(suQuery)
      .populate('sectorId', 'name')
      .sort({ createdAt: -1 });

    const byUserId = new Map();

    for (const su of sweeperUsers) {
      const sectorLabel = su.sectorId?.name || sectorName || 'Unassigned';
      byUserId.set(su._id.toString(), {
        id: su.employeeId || su._id.toString(),
        sweeperUserId: su._id.toString(),
        name: su.name,
        status: 'On Duty',
        sector: sectorLabel,
        area: sectorLabel,
        zonalManagerId: su.zonalManagerId,
      });
    }

    for (const s of legacySweepers) {
      const su = await SweeperUser.findOne({
        $or: [
          { name: s.name },
          { employeeId: s.id },
          ...(mongoose.Types.ObjectId.isValid(s.id) ? [{ _id: s.id }] : []),
        ],
      });
      const key = su?._id?.toString() || `legacy-${s._id}`;
      const existing = byUserId.get(key) || {};
      byUserId.set(key, {
        ...existing,
        ...s.toObject(),
        id: s.id || existing.id || su?.employeeId || su?._id?.toString(),
        sweeperUserId: su?._id?.toString() || existing.sweeperUserId,
        name: s.name || existing.name,
        sector: s.sector || s.area || existing.sector || 'Unassigned',
        area: s.area || s.sector || existing.area || 'Unassigned',
      });
    }

    const enrichedSweepers = await Promise.all(
      Array.from(byUserId.values()).map((row) => enrichSweeperRecord(row))
    );

    res.json({ success: true, data: enrichedSweepers });
  } catch (err) {
    console.error('getSweepers error:', err);
    res.status(500).json({ success: false, error: 'Failed to fetch sweepers' });
  }
};

exports.getPendingSweepers = async (_req, res) => {
  try {
    const sweepers = await SweeperUser.find({ status: 'pending' });
    const legacyPending = await Sweeper.find({ status: 'Pending' });

    // Merge them and map properties so the frontend sees what it expects
    const merged = [
      ...sweepers.map(s => ({ ...s.toObject(), id: s._id, area: 'Unassigned' })),
      ...legacyPending.map(s => ({ ...s.toObject(), _id: s._id }))
    ];

    res.json({ success: true, data: merged });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to fetch pending sweepers' });
  }
};

exports.approveSweeper = async (req, res) => {
  try {
    let sweeperUser = null;
    if (mongoose.Types.ObjectId.isValid(req.params.id)) {
      sweeperUser = await SweeperUser.findById(req.params.id);
    }

    if (sweeperUser) {
      sweeperUser.status = 'approved';
      sweeperUser.approvedAt = new Date();

      let sectorDoc = null;
      if (sweeperUser.zonalManagerId) {
        sectorDoc = await Sector.findOne({ managerId: sweeperUser.zonalManagerId });
      }
      if (!sectorDoc) {
        sectorDoc = await Sector.findOne();
      }
      if (sectorDoc) {
        sweeperUser.sectorId = sectorDoc._id;
        sweeperUser.zonalManagerId = sectorDoc.managerId || sweeperUser.zonalManagerId;
      }

      await sweeperUser.save();

      const sectorLabel = sectorDoc?.name || 'Unassigned';
      try {
        await Sweeper.findOneAndUpdate(
          {
            $or: [
              { id: sweeperUser.employeeId || sweeperUser._id.toString() },
              { name: sweeperUser.name },
            ],
          },
          {
            id: sweeperUser.employeeId || sweeperUser._id.toString(),
            name: sweeperUser.name,
            sector: sectorLabel,
            area: sectorLabel,
            status: 'On Duty',
            zonalManagerId: sectorDoc?.managerId || sweeperUser.zonalManagerId,
          },
          { upsert: true, new: true }
        );
      } catch (err) {
        console.warn('Legacy Sweeper upsert failed:', err.message);
      }

      const io = req.app.get('io');
      if (io) {
        io.emit('sweeper_updated', { type: 'approved', data: sweeperUser });
        io.emit('data_updated', { resource: 'sweepers' });
      }

      return res.json({ success: true, data: { ...sweeperUser.toObject(), id: sweeperUser._id } });
    }

    // Fallback to legacy
    let sweeper = await Sweeper.findOne({ id: req.params.id });
    if (!sweeper && mongoose.Types.ObjectId.isValid(req.params.id)) {
      sweeper = await Sweeper.findById(req.params.id);
    }
    if (!sweeper) return res.status(404).json({ success: false, error: 'Sweeper not found' });

    sweeper.status = 'On Duty';
    await sweeper.save();

    const io = req.app.get('io');
    if (io) {
      io.emit('sweeper_updated', { type: 'approved', data: sweeper });
      io.emit('data_updated', { resource: 'sweepers' });
    }
    res.json({ success: true, data: sweeper });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to approve sweeper' });
  }
};

exports.createSweeper = async (req, res) => {
  try {
    const sweeper = await Sweeper.create(req.body);
    const io = req.app.get('io');
    if (io) {
      io.emit('sweeper_updated', { type: 'created', data: sweeper });
      io.emit('data_updated', { resource: 'sweepers' });
    }
    res.status(201).json({ success: true, data: sweeper });
  } catch (err) {
    res.status(400).json({ success: false, error: 'Failed to create sweeper', details: err.message });
  }
};

exports.updateSweeper = async (req, res) => {
  try {
    const sweeper = await Sweeper.findOne({ id: req.params.id }) || await Sweeper.findById(req.params.id);
    if (!sweeper) return res.status(404).json({ success: false, error: 'Sweeper not found' });

    Object.assign(sweeper, req.body);
    await sweeper.save();

    const io = req.app.get('io');
    if (io) {
      io.emit('sweeper_updated', { type: 'updated', data: sweeper });
      io.emit('data_updated', { resource: 'sweepers' });
    }

    res.json({ success: true, data: sweeper });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to update sweeper', details: err.message });
  }
};

// Sweeper App specific logic from sweeperAuth.js
exports.sweeperSignup = async (req, res) => {
  try {
    const { name, email, employeeId, phone, password, confirmPassword, faceImage } = req.body;

    console.log(`📡 [API] Incoming Sweeper Signup: ${name} (${email})`);
    if (faceImage) {
      console.log(`🖼️  [API] Face image received. Length: ${faceImage.length} characters.`);
    } else {
      console.warn(`⚠️  [API] No face image received in signup request.`);
    }

    if (!name || !email || !phone || !password) {
      return res.status(400).json({ message: 'All fields are required.' });
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ message: 'Invalid email format.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ message: 'Password must be at least 8 characters.' });
    }
    if (confirmPassword && password !== confirmPassword) {
      return res.status(400).json({ message: 'Passwords do not match.' });
    }

    const existing = await SweeperUser.findOne({ email });
    if (existing) {
      return res.status(400).json({ message: 'Email is already registered.' });
    }

    if (employeeId) {
      const existingEmpId = await SweeperUser.findOne({ employeeId });
      if (existingEmpId) {
        return res.status(400).json({ message: 'Employee ID is already taken.' });
      }
    }

    console.log(`💾 [API] Attempting to create SweeperUser in database...`);
    const sweeper = await SweeperUser.create({
      name,
      email,
      employeeId: employeeId?.trim() || undefined,
      phone,
      password,
      faceImage: faceImage || '',
      role: 'sweeper',
      status: 'pending',
    });
    console.log(`✅ [API] SweeperUser created successfully: ${sweeper._id}`);

    const io = req.app.get('io');
    if (io) {
      io.emit('sweeper_signup', { data: sweeper });
      io.emit('data_updated', { resource: 'pending_sweepers' });
    }

    return res.status(201).json({
      success: true,
      message: 'Registration submitted. Awaiting admin approval.',
      data: {
        id: sweeper._id,
        name: sweeper.name,
        email: sweeper.email,
        employeeId: sweeper.employeeId,
        status: sweeper.status,
      },
    });
  } catch (err) {
    console.error('Sweeper Signup Error:', err);
    res.status(500).json({ message: 'Server error during signup.', error: err.message });
  }
};

exports.sweeperLogin = async (req, res) => {
  try {
    const { email, password, fcmToken } = req.body;
    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    const sweeper = await SweeperUser.findOne({ email }).populate('sectorId');
    if (!sweeper || !(await sweeper.comparePassword(password))) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    if (sweeper.status === 'pending') {
      return res.status(403).json({
        message: 'Your account is pending admin approval.',
        status: 'pending',
      });
    }

    if (sweeper.status === 'rejected') {
      return res.status(403).json({
        message: 'Your account has been rejected. Contact your supervisor.',
        status: 'rejected',
        reason: sweeper.rejectionReason,
      });
    }

    if (sweeper.status === 'approved' && !sweeper.sectorId) {
      return res.status(403).json({
        message: 'Approved but no sector assigned yet. Contact your zonal manager.',
        status: 'no-sector',
      });
    }

    const token = jwt.sign(
      { id: sweeper._id, role: 'sweeper' },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    if (fcmToken) {
      sweeper.fcmToken = fcmToken;
      await sweeper.save();
    }

    const sector = sweeper.sectorId;

    return res.json({
      success: true,
      token,
      user: {
        _id: sweeper._id,
        name: sweeper.name,
        email: sweeper.email,
        employeeId: sweeper.employeeId,
        phone: sweeper.phone,
        role: sweeper.role,
        status: sweeper.status,
        sector: sector
          ? {
            _id: sector._id,
            name: sector.name,
            centerLatitude: sector.centerLatitude,
            centerLongitude: sector.centerLongitude,
            radiusMeters: sector.radiusMeters,
            boundary: sector.boundary,
          }
          : null,
        faceEnrolled: !!sweeper.faceImage,
        approvedAt: sweeper.approvedAt,
      },
    });
  } catch (err) {
    console.error('Sweeper Login Error:', err);
    res.status(500).json({ message: 'Server error during login.', error: err.message });
  }
};

// Logic from sweeperMap.js
exports.assignDuty = async (req, res) => {
  try {
    const {
      sweeperId,
      assignedBy,
      streetId,
      streetIds,
      title,
      description,
      latitude,
      longitude,
      dutyType,
      scheduledDate,
    } = req.body;
    if (!sweeperId) {
      return res.status(400).json({
        success: false,
        message: 'sweeperId is required to assign duty.'
      });
    }

    let actualSweeperId = null;

    // 1. Try finding by ObjectId directly in SweeperUser
    if (mongoose.Types.ObjectId.isValid(sweeperId)) {
      const su = await SweeperUser.findById(sweeperId);
      if (su) {
        actualSweeperId = su._id;
        console.log(`✅ [DutyAssign] Found SweeperUser by _id: ${actualSweeperId}`);
      }
    }

    // 2. Try finding by employeeId string if not found
    if (!actualSweeperId) {
      const su = await SweeperUser.findOne({ employeeId: sweeperId });
      if (su) {
        actualSweeperId = su._id;
        console.log(`✅ [DutyAssign] Found SweeperUser by employeeId: ${actualSweeperId}`);
      }
    }

    // 3. Try legacy lookup (finding by legacy id string then matching name to SweeperUser)
    if (!actualSweeperId) {
      const legacySweeper = await Sweeper.findOne({ id: sweeperId }) || (mongoose.Types.ObjectId.isValid(sweeperId) ? await Sweeper.findById(sweeperId) : null);
      if (legacySweeper) {
        console.log(`🔍 [DutyAssign] Legacy Sweeper found (${legacySweeper.name}), resolving to SweeperUser...`);
        const su = await SweeperUser.findOne({ name: legacySweeper.name });
        if (su) {
          actualSweeperId = su._id;
          console.log(`✅ [DutyAssign] Resolved legacy sweeper to SweeperUser _id: ${actualSweeperId}`);
        }
      }
    }

    // 4. Validate we found a valid SweeperUser
    if (!actualSweeperId) {
      console.warn(`❌ [DutyAssign] Could not resolve sweeperId: ${sweeperId} to any SweeperUser.`);
      return res.status(404).json({
        success: false,
        message: 'Sweeper user account not found. Duty can only be assigned to sweepers who have registered and been approved on the mobile app.'
      });
    }

    const { getManagerSectorOrFail } = require('../utils/streetAccess');
    const managerId = assignedBy || req.user?.id || null;
    let managerSector = null;
    if (managerId) {
      try {
        managerSector = await getManagerSectorOrFail(managerId);
      } catch (sectorErr) {
        console.warn('[DutyAssign] Manager sector lookup:', sectorErr.message);
      }
    }

    const resolvedStreetIds = Array.isArray(streetIds) && streetIds.length
      ? streetIds
      : (streetId ? [streetId] : []);

    const dutyStreets = [];
    for (const sid of resolvedStreetIds) {
      const dutyStreet = await Street.findById(sid);
      if (!dutyStreet) {
        return res.status(404).json({ success: false, message: `Street not found: ${sid}` });
      }
      if (managerSector && dutyStreet.sectorId?.toString() !== managerSector._id.toString()) {
        return res.status(403).json({
          success: false,
          message: 'You can only assign streets from your assigned sector.',
        });
      }
      dutyStreets.push(dutyStreet);
    }

    const effectiveAssignedBy = managerId;
    const suWithSector = await SweeperUser.findById(actualSweeperId).populate('sectorId');
    const fallbackLat = suWithSector?.sectorId?.centerLatitude || 0;
    const fallbackLng = suWithSector?.sectorId?.centerLongitude || 0;

    const createOneDuty = async (dutyStreet) => {
      let finalLat = latitude || fallbackLat;
      let finalLng = longitude || fallbackLng;
      if (dutyStreet) {
        finalLat = dutyStreet.latitude;
        finalLng = dutyStreet.longitude;
      }
      const dutyTitle = dutyStreet && dutyStreets.length > 1
        ? `${title} — ${dutyStreet.name}`
        : title;

      return DutyLocation.create({
        sweeperId: actualSweeperId,
        assignedBy: effectiveAssignedBy,
        title: dutyTitle,
        description,
        latitude: finalLat,
        longitude: finalLng,
        streetId: dutyStreet?._id || null,
        dutyType: dutyType || 'general',
        scheduledDate: scheduledDate ? new Date(scheduledDate) : new Date(),
        status: 'pending',
      });
    };

    let createdDuties = [];
    if (dutyStreets.length > 0) {
      createdDuties = await Promise.all(dutyStreets.map((s) => createOneDuty(s)));
    } else {
      createdDuties = [await createOneDuty(null)];
    }

    await SweeperNotification.create({
      sweeperId: actualSweeperId,
      message: dutyStreets.length > 1
        ? `New duty assigned (${dutyStreets.length} streets): ${title}`
        : `New duty assigned: ${title}`,
      type: 'duty-assigned',
    });

    try {
      const su = await SweeperUser.findById(actualSweeperId);
      if (su) {
        const legacyId = su.employeeId || su._id.toString();
        await Sweeper.findOneAndUpdate(
          {
            $or: [
              { id: legacyId },
              { id: su.employeeId || '' },
              { name: su.name }
            ]
          },
          { status: 'Assigned Duty' },
          { new: true }
        );
      }
    } catch (legacyErr) {
      console.warn('Legacy status update failed in assignDuty:', legacyErr.message);
    }

    const io = req.app.get('io');
    if (io) {
      for (const dutyLocation of createdDuties) {
        io.emit('duty_assigned', { sweeperId: actualSweeperId.toString(), duty: dutyLocation });
      }
      io.emit('data_updated', { resource: 'duty_locations', sweeperId: actualSweeperId.toString() });
      io.emit('data_updated', { resource: 'sweepers' });
    }

    return res.status(201).json({
      success: true,
      message: createdDuties.length > 1
        ? `Duty assigned across ${createdDuties.length} streets.`
        : 'Duty assigned successfully.',
      data: createdDuties.length === 1 ? createdDuties[0] : createdDuties,
    });
  } catch (err) {
    console.error('Error in assignDuty:', err);
    res.status(500).json({ success: false, message: 'Error assigning duty.', error: err.message });
  }
};

// ─────────────────────────────────────
// ATTENDANCE LOGIC
// ─────────────────────────────────────

exports.checkAttendanceLocation = async (req, res) => {
  try {
    const { sweeperId, latitude, longitude } = req.body;
    
    // Explicit validation to block suspicious or invalid coordinates
    if (latitude === undefined || longitude === undefined || (latitude === 0 && longitude === 0)) {
      return res.status(400).json({ message: 'Invalid or missing GPS coordinates.' });
    }

    const sweeper = await SweeperUser.findById(sweeperId).populate('sectorId');
    if (!sweeper || !sweeper.sectorId) {
      return res.status(404).json({ message: 'Sweeper or sector not found.' });
    }

    const dutyLocation = await DutyLocation.findOne({
      sweeperId,
      status: { $in: ['pending', 'in-progress'] },
    }).sort({ scheduledDate: -1, createdAt: -1 });

    // 1 & 2. Check geofence
    const street = dutyLocation?.streetId ? await Street.findById(dutyLocation.streetId) : null;
    const sector = await Sector.findById(sweeper.sectorId._id || sweeper.sectorId);
    
    const { distance, radiusMeters, geofenceType, withinRange } = calculateDistanceToDuty(latitude, longitude, street, sector, dutyLocation);

    return res.json({
      success: true,
      withinRange,
      distance: Math.round(distance),
      radiusMeters,
      geofenceType,
    });
  } catch (err) {
    res.status(500).json({ message: 'Error checking location.', error: err.message });
  }
};

exports.verifyFace = async (req, res) => {
  try {
    const { sweeperId, faceImage } = req.body;
    const sweeper = await SweeperUser.findById(sweeperId);
    if (!sweeper) return res.status(404).json({ message: 'Sweeper not found.' });
    if (!sweeper.faceImage) {
      return res.status(400).json({ message: 'No enrolled face found for this sweeper.' });
    }

    const { similarity, matched } = await compareImages(sweeper.faceImage, faceImage);
    return res.json({ success: true, matched, confidence: similarity });
  } catch (err) {
    res.status(500).json({ message: 'Error verifying face.', error: err.message });
  }
};

exports.markAttendance = async (req, res) => {
  try {
    const { sweeperId, latitude, longitude, faceVerified, deviceInfo } = req.body;
    
    // Explicit validation to block suspicious or invalid coordinates
    if (latitude === undefined || longitude === undefined || (latitude === 0 && longitude === 0)) {
      return res.status(400).json({ message: 'Invalid or missing GPS coordinates.' });
    }

    const sweeper = await SweeperUser.findById(sweeperId).populate('sectorId');
    if (!sweeper || !sweeper.sectorId) {
      return res.status(404).json({ message: 'Sweeper or sector not found.' });
    }

    // Determine which geofence applies
    const dutyLocation = await DutyLocation.findOne({
      sweeperId,
      status: { $in: ['pending', 'in-progress'] },
    }).sort({ scheduledDate: -1, createdAt: -1 });

    // Fetch the full sector document to check for boundary polygon
    const sectorDoc = await Sector.findById(sweeper.sectorId._id || sweeper.sectorId);
    const street = dutyLocation?.streetId ? await Street.findById(dutyLocation.streetId) : null;

    let { withinRange, distance, radiusMeters, geofenceType } = calculateDistanceToDuty(latitude, longitude, street, sectorDoc, dutyLocation);

    if (!withinRange) {
      return res.status(403).json({
        message: 'You are too far from the assigned location.',
        withinRange: false,
        geofenceType,
        distance: Math.round(distance),
        radiusMeters,
      });
    }

    const today = new Date().toISOString().split('T')[0];

    const existing = await Attendance.findOne({ sweeperId, date: today });
    if (existing) {
      return res.status(400).json({ message: 'Attendance already marked for today.' });
    }

    const attendance = await Attendance.create({
      sweeperId,
      date: today,
      timestamp: new Date(),
      latitude,
      longitude,
      faceVerified: faceVerified || false,
      deviceInfo: deviceInfo || null,
      status: 'present',
    });

    return res.json({ success: true, message: 'Attendance marked!', data: attendance });
  } catch (err) {
    res.status(500).json({ message: 'Error marking attendance.', error: err.message });
  }
};

exports.getTodayAttendance = async (req, res) => {
  try {
    const today = new Date().toISOString().split('T')[0];
    const attendance = await Attendance.findOne({ sweeperId: req.params.sweeperId, date: today });
    return res.json({
      success: true,
      marked: !!attendance,
      status: attendance ? attendance.status : 'not-marked',
      data: attendance,
    });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching attendance.', error: err.message });
  }
};

// ─────────────────────────────────────
// DUTY LOGIC
// ─────────────────────────────────────

exports.startDuty = async (req, res) => {
  try {
    const { sweeperId, latitude, longitude } = req.body;
    const sweeper = await SweeperUser.findById(sweeperId);
    if (!sweeper) return res.status(404).json({ message: 'Sweeper not found.' });

    const existing = await DutyLog.findOne({ sweeperId, status: 'active' });
    if (existing) {
      return res.status(400).json({ message: 'Already on duty.', data: existing });
    }

    // Enforce street/sector geofence at duty start.
    if (latitude === undefined || longitude === undefined || (latitude === 0 && longitude === 0)) {
      return res.status(400).json({ message: 'Valid latitude and longitude are required to start duty' });
    }

    const dutyLocation = await DutyLocation.findOne({
      sweeperId,
      status: { $in: ['pending', 'in-progress'] },
    }).sort({ scheduledDate: -1, createdAt: -1 });

    // Fetch sector center for fallback.
    const sweeperWithSector = await SweeperUser.findById(sweeperId).populate('sectorId');
    if (!sweeperWithSector?.sectorId) {
      return res.status(404).json({ message: 'Sweeper sector not found.' });
    }

    const street = dutyLocation?.streetId ? await Street.findById(dutyLocation.streetId) : null;
    const sectorDoc = await Sector.findById(sweeperWithSector.sectorId._id || sweeperWithSector.sectorId);

    let { withinRange, distance, radiusMeters, geofenceType } = calculateDistanceToDuty(latitude, longitude, street, sectorDoc, dutyLocation);

    if (!withinRange) {
      return res.status(403).json({
        message: 'You are too far from the assigned location.',
        withinRange: false,
        geofenceType,
        distance: Math.round(distance),
        radiusMeters,
      });
    }

    const today = new Date().toISOString().split('T')[0];
    const dutyLog = await DutyLog.create({
      sweeperId,
      sectorId: sweeper.sectorId,
      dutyLocationId: dutyLocation?._id || null,
      streetId: dutyLocation?.streetId || null,
      date: today,
      startTime: new Date(),
      status: 'active',
      startLatitude: latitude,
      startLongitude: longitude,
    });

    // Mark the selected duty as in-progress for accurate geofence enforcement later.
    if (dutyLocation?._id) {
      dutyLocation.status = 'in-progress';
      await dutyLocation.save();
    }

    try {
      const legacyId = sweeper.employeeId || sweeper._id.toString();
      await Sweeper.findOneAndUpdate(
        { id: legacyId },
        { status: 'On Duty' },
        { new: true }
      );
    } catch (legacyErr) {
      console.warn('Legacy sweeper status update failed (startDuty):', legacyErr.message);
    }

    const io = req.app.get('io');
    if (io) {
      io.emit('sweeper_status_changed', { sweeperId: sweeperId.toString(), status: 'On Duty' });
      io.emit('data_updated', { resource: 'sweepers' });
      io.emit('data_updated', { resource: 'duty_locations', sweeperId: sweeperId.toString() });
    }

    return res.json({ success: true, message: 'Duty started!', data: dutyLog });
  } catch (err) {
    res.status(500).json({ message: 'Error starting duty.', error: err.message });
  }
};

exports.endDuty = async (req, res) => {
  try {
    const { sweeperId, earlyEnd } = req.body;
    const dutyLog = await DutyLog.findOne({ sweeperId, status: 'active' });
    if (!dutyLog) return res.status(404).json({ message: 'No active duty found.' });

    const endTime = new Date();
    const totalMs = endTime - dutyLog.startTime;
    const totalHoursWorked = parseFloat((totalMs / (1000 * 60 * 60)).toFixed(2));
    const isEarlyEnd = totalHoursWorked < 8;

    dutyLog.endTime = endTime;
    dutyLog.totalHoursWorked = totalHoursWorked;
    dutyLog.status = 'completed';
    dutyLog.earlyEnd = earlyEnd || isEarlyEnd;
    await dutyLog.save();

    try {
      const sweeper = await SweeperUser.findById(sweeperId);
      if (sweeper) {
        const legacyId = sweeper.employeeId || sweeper._id.toString();
        await Sweeper.findOneAndUpdate(
          { id: legacyId },
          { status: 'Off Duty' },
          { new: true }
        );
      }
    } catch (legacyErr) {
      console.warn('Legacy sweeper status update failed (endDuty):', legacyErr.message);
    }

    const io = req.app.get('io');
    if (io) {
      io.emit('sweeper_status_changed', { sweeperId: sweeperId.toString(), status: 'Off Duty' });
      io.emit('data_updated', { resource: 'sweepers' });
      io.emit('data_updated', { resource: 'duty_locations', sweeperId: sweeperId.toString() });
    }

    if (isEarlyEnd) {
      try {
        const sweeper = await SweeperUser.findById(sweeperId).populate('zonalManagerId');
        if (sweeper && sweeper.zonalManagerId) {
          const manager = await ZonalManager.findById(sweeper.zonalManagerId);
          if (manager && manager.fcmToken) {
            await sendFCMNotification(
              manager.fcmToken,
              '⚠️ Early Duty End',
              `${sweeper.name} ended duty early after ${totalHoursWorked}h`
            );
          }
          await SweeperNotification.create({
            sweeperId,
            message: `You ended duty early after ${totalHoursWorked}h. This has been reported.`,
            type: 'general',
          });
        }
      } catch (fcmErr) {
        console.warn('FCM early end notification failed:', fcmErr.message);
      }
    }

    return res.json({
      success: true,
      message: 'Duty ended.',
      data: { ...dutyLog.toObject(), totalHoursWorked, earlyEnd: isEarlyEnd },
    });
  } catch (err) {
    res.status(500).json({ message: 'Error ending duty.', error: err.message });
  }
};

exports.getActiveDuty = async (req, res) => {
  try {
    const sweeperId = req.params.sweeperId;
    const [dutyLog, pendingLocations] = await Promise.all([
      DutyLog.findOne({ sweeperId, status: 'active' }).populate('streetId', 'name latitude longitude radiusMeters startLatitude startLongitude endLatitude endLongitude'),
      DutyLocation.find({
        sweeperId,
        status: { $in: ['pending', 'in-progress'] },
        $nor: [{ approvalStatus: 'pending', afterPhoto: { $ne: '' } }],
      })
        .populate('streetId', 'name latitude longitude radiusMeters startLatitude startLongitude endLatitude endLongitude')
        .sort({ scheduledDate: 1 }),
    ]);

    const awaitingReview = await DutyLocation.findOne({
      sweeperId,
      status: 'in-progress',
      approvalStatus: 'pending',
      afterPhoto: { $ne: '' },
    });

    return res.json({
      success: true,
      active: !!dutyLog,
      data: dutyLog,
      pendingLocations: pendingLocations || [],
      awaitingReview: !!awaitingReview,
      awaitingNewDuty: !dutyLog && pendingLocations.length === 0 && !awaitingReview,
    });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching active duty.', error: err.message });
  }
};

exports.completeDutyLocation = async (req, res) => {
  try {
    const { dutyLocationId, latitude, longitude, deviceInfo } = req.body;
    const dutyLocation = await DutyLocation.findById(dutyLocationId);
    if (!dutyLocation) return res.status(404).json({ message: 'Duty location not found.' });

    if (!dutyLocation.afterPhoto) {
      return res.status(400).json({ message: 'Upload a completion photo before marking duty complete.' });
    }

    let latToCheck = latitude;
    let lngToCheck = longitude;
    if (latToCheck === undefined || lngToCheck === undefined) {
      const lastLog = await LocationLog.findOne({ sweeperId: dutyLocation.sweeperId }).sort({ timestamp: -1 });
      if (!lastLog) return res.status(400).json({ message: 'No recent location found to validate geofence.' });
      latToCheck = lastLog.latitude;
      lngToCheck = lastLog.longitude;
    }

    const sweeperWithSector = await SweeperUser.findById(dutyLocation.sweeperId).populate('sectorId');
    if (!sweeperWithSector?.sectorId) {
      return res.status(404).json({ message: 'Sweeper sector not found.' });
    }

    const street = dutyLocation.streetId ? await Street.findById(dutyLocation.streetId) : null;
    const sectorDoc = await Sector.findById(sweeperWithSector.sectorId._id || sweeperWithSector.sectorId);
    let { withinRange, distance, radiusMeters, geofenceType } = calculateDistanceToDuty(latToCheck, lngToCheck, street, sectorDoc, dutyLocation);

    if (!withinRange) {
      return res.status(403).json({
        message: 'You are too far from the assigned location.',
        withinRange: false,
        geofenceType,
        distance: Math.round(distance),
        radiusMeters,
      });
    }

    const now = new Date();
    dutyLocation.completionLatitude = latToCheck;
    dutyLocation.completionLongitude = lngToCheck;
    dutyLocation.completionDeviceInfo = deviceInfo || null;
    dutyLocation.completedAt = now;
    dutyLocation.approvalStatus = dutyLocation.approvalStatus === 'none' ? 'pending' : dutyLocation.approvalStatus;
    await dutyLocation.save();

    const io = req.app.get('io');
    if (io) {
      io.emit('duty_completed', { sweeperId: dutyLocation.sweeperId.toString(), duty: dutyLocation });
      io.emit('data_updated', { resource: 'duty_approval', dutyId: dutyLocation._id, managerId: dutyLocation.assignedBy });
      io.emit('data_updated', { resource: 'duty_locations', sweeperId: dutyLocation.sweeperId.toString() });
    }

    return res.json({ success: true, message: 'Work submitted for manager review.', data: dutyLocation });
  } catch (err) {
    res.status(500).json({ message: 'Error completing duty.', error: err.message });
  }
};

exports.getDutyHistory = async (req, res) => {
  try {
    const logs = await DutyLog.find({ sweeperId: req.params.sweeperId, status: 'completed' })
      .sort({ date: -1 })
      .limit(30);
    const totalDays = logs.length;
    const avgHours = totalDays > 0
      ? parseFloat((logs.reduce((a, l) => a + l.totalHoursWorked, 0) / totalDays).toFixed(2))
      : 0;
    return res.json({ success: true, logs, totalDays, avgHours });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching duty history.', error: err.message });
  }
};

// ─────────────────────────────────────
// PROFILE LOGIC
// ─────────────────────────────────────

exports.getProfile = async (req, res) => {
  try {
    const sweeper = await SweeperUser.findById(req.params.sweeperId)
      .select('-password -faceImage')
      .populate('sectorId', 'name centerLatitude centerLongitude radiusMeters boundary')
      .populate('zonalManagerId', 'name email phone');

    if (!sweeper) return res.status(404).json({ message: 'Sweeper not found.' });

    const dutyLogs = await DutyLog.find({ sweeperId: sweeper._id, status: 'completed' });
    const totalDays = dutyLogs.length;
    const avgHours = totalDays > 0
      ? parseFloat((dutyLogs.reduce((a, l) => a + l.totalHoursWorked, 0) / totalDays).toFixed(2))
      : 0;

    return res.json({
      success: true,
      data: {
        ...sweeper.toObject(),
        faceEnrolled: true,
        dutyStats: { totalDays, avgHours },
      },
    });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching profile.', error: err.message });
  }
};

exports.enrollFace = async (req, res) => {
  try {
    const { sweeperId, faceImage } = req.body;
    const sweeper = await SweeperUser.findByIdAndUpdate(
      sweeperId,
      { faceImage },
      { new: true }
    ).select('-password');

    if (!sweeper) return res.status(404).json({ message: 'Sweeper not found.' });
    return res.json({ success: true, message: 'Face enrolled.', faceEnrolled: true });
  } catch (err) {
    res.status(500).json({ message: 'Error enrolling face.', error: err.message });
  }
};

// ─────────────────────────────────────
// LOCATION & ALERTS LOGIC
// ─────────────────────────────────────

exports.updateLocation = async (req, res) => {
  try {
    const { sweeperId, latitude, longitude } = req.body;
    const sweeper = await SweeperUser.findById(sweeperId).populate('sectorId');
    if (!sweeper || !sweeper.sectorId) return res.status(404).json({ message: 'Sweeper or sector not found.' });

    const sector = sweeper.sectorId;
    const activeDuty = await DutyLocation.findOne({
      sweeperId,
      status: 'in-progress'
    }).populate('streetId');

    const { distance, geofenceType, withinRange } = calculateDistanceToDuty(latitude, longitude, activeDuty?.streetId, sector);
    let finalWithinRange = withinRange;
    let finalGeofenceType = geofenceType;
    let finalDistance = distance;

    if (!finalWithinRange) {
      const sectorDoc = await Sector.findById(sector._id || sector);
      if (sectorDoc?.boundary && sectorDoc.boundary.coordinates) {
        const { isPointInPolygon } = require('./geofenceController');
        finalWithinRange = isPointInPolygon({ lat: latitude, lng: longitude }, sectorDoc.boundary);
        if (finalWithinRange) {
          finalGeofenceType = 'polygon-sector';
          finalDistance = 0;
        }
      }
    }

    const outOfPosition = !finalWithinRange;

    const log = await LocationLog.create({
      sweeperId, 
      latitude, 
      longitude, 
      timestamp: new Date(), 
      outOfSector: outOfPosition, 
      distanceFromSector: Math.round(finalDistance)
    });

    if (outOfPosition) {
      // Avoid spamming alerts (max once every 5 minutes)
      const existingAlert = await SweeperAlert.findOne({
        sweeperId, 
        type: 'out-of-position', 
        resolved: false,
        timestamp: { $gte: new Date(Date.now() - 5 * 60 * 1000) }
      });

      if (!existingAlert) {
        await SweeperAlert.create({
          type: 'out-of-position', 
          sweeperId, 
          zonalManagerId: sweeper.zonalManagerId,
          message: `${sweeper.name} is out of assigned ${finalGeofenceType}, ${Math.round(finalDistance)}m away`,
          distance: Math.round(finalDistance), 
          latitude, 
          longitude, 
          timestamp: new Date()
        });

        if (sweeper.fcmToken) await sendFCMNotification(sweeper.fcmToken, '⚠️ Duty Alert', `You are outside your assigned ${finalGeofenceType} boundary`);
        
        if (sweeper.zonalManagerId) {
          const manager = await ZonalManager.findById(sweeper.zonalManagerId);
          if (manager && manager.fcmToken) {
            await sendFCMNotification(manager.fcmToken, '⚠️ Sweeper Out of Position', `${sweeper.name} is ${Math.round(finalDistance)}m outside their assigned ${finalGeofenceType}`);
          }
        }
        
        await SweeperNotification.create({ 
          sweeperId, 
          message: `⚠️ You are outside your assigned ${finalGeofenceType} (${Math.round(finalDistance)}m away)`, 
          type: 'out-of-position' 
        });
      }
    } else {
      // If back in position, resolve any open out-of-position alerts
      await SweeperAlert.updateMany(
        { sweeperId, type: 'out-of-position', resolved: false }, 
        { resolved: true, resolvedAt: new Date() }
      );
    }

    return res.json({ 
      success: true, 
      outOfPosition, 
      distance: Math.round(finalDistance), 
      geofenceType: finalGeofenceType, 
      data: log 
    });
  } catch (err) {
    console.error('Error in updateLocation:', err.message);
    res.status(500).json({ message: 'Error updating location.', error: err.message });
  }
};

exports.getManagerAlerts = async (req, res) => {
  try {
    const alerts = await SweeperAlert.find({ zonalManagerId: req.params.zonalManagerId })
      .populate('sweeperId', 'name employeeId').sort({ timestamp: -1 }).limit(50);
    return res.json({ success: true, data: alerts });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching alerts.', error: err.message });
  }
};

exports.getSweeperAlerts = async (req, res) => {
  try {
    const alerts = await SweeperAlert.find({ sweeperId: req.params.sweeperId, resolved: false }).sort({ timestamp: -1 });
    return res.json({ success: true, data: alerts });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching sweeper alerts.', error: err.message });
  }
};

exports.resolveAlert = async (req, res) => {
  try {
    const { alertId } = req.body;
    const alert = await SweeperAlert.findByIdAndUpdate(alertId, { resolved: true, resolvedAt: new Date() }, { new: true });
    if (!alert) return res.status(404).json({ message: 'Alert not found.' });
    return res.json({ success: true, message: 'Alert resolved.', data: alert });
  } catch (err) {
    res.status(500).json({ message: 'Error resolving alert.', error: err.message });
  }
};

// ─────────────────────────────────────
// NOTIFICATIONS LOGIC
// ─────────────────────────────────────

exports.getNotifications = async (req, res) => {
  try {
    const { sweeperId } = req.params;
    const notifications = await SweeperNotification.find({ sweeperId }).sort({ createdAt: -1 }).limit(50);
    const unreadCount = notifications.filter((n) => !n.read).length;
    return res.json({ success: true, data: notifications, unreadCount });
  } catch (err) {
    res.status(500).json({ message: 'Error fetching notifications.', error: err.message });
  }
};

exports.markNotificationsRead = async (req, res) => {
  try {
    const { sweeperId } = req.body;
    await SweeperNotification.updateMany({ sweeperId, read: false }, { read: true });
    return res.json({ success: true, message: 'All notifications marked as read.' });
  } catch (err) {
    res.status(500).json({ message: 'Error marking notifications.', error: err.message });
  }
};

exports.clearAllNotifications = async (req, res) => {
  try {
    const { sweeperId } = req.body;
    if (!sweeperId) {
      return res.status(400).json({ message: 'sweeperId is required' });
    }
    const result = await SweeperNotification.deleteMany({ sweeperId });
    return res.json({
      success: true,
      message: 'All alerts cleared.',
      deletedCount: result.deletedCount,
    });
  } catch (err) {
    res.status(500).json({ message: 'Error clearing notifications.', error: err.message });
  }
};

exports.getDutyLocations = async (req, res) => {
  try {
    const { sweeperId } = req.params;
    const { status } = req.query;
    
    console.log(`🔍 [API] Fetching duties for sweeperId: ${sweeperId}, status: ${status || 'any'}`);

    const filter = {};
    if (mongoose.Types.ObjectId.isValid(sweeperId)) {
      filter.sweeperId = new mongoose.Types.ObjectId(sweeperId);
    } else {
      filter.sweeperId = sweeperId;
    }

    if (status) filter.status = status;

    const locations = await DutyLocation.find(filter)
      .populate('streetId', 'name latitude longitude radiusMeters startLatitude startLongitude endLatitude endLongitude')
      .sort({ scheduledDate: -1 });

    console.log(`✅ [API] Found ${locations.length} duties for sweeper ${sweeperId}`);
    return res.json({ success: true, data: locations });
  } catch (err) {
    console.error(`❌ [API] Error fetching duty locations for ${req.params.sweeperId}:`, err.message);
    res.status(500).json({ message: 'Error fetching duty locations.', error: err.message });
  }
};

// ── PHOTO UPLOAD & APPROVAL ──

exports.uploadDutyPhoto = async (req, res) => {
  try {
    const { dutyId, type, photo, latitude, longitude, deviceInfo } = req.body; // type: 'before' | 'after'
    if (!['before', 'after'].includes(type)) return res.status(400).json({ message: 'Invalid photo type' });

    const duty = await DutyLocation.findById(dutyId);
    if (!duty) return res.status(404).json({ message: 'Duty not found' });

    if (type === 'before') {
      duty.beforePhoto = photo;
    } else {
      if (latitude === undefined || longitude === undefined) {
        return res.status(400).json({ message: 'latitude and longitude are required for completion photo' });
      }

      const sweeperWithSector = await SweeperUser.findById(duty.sweeperId).populate('sectorId');
      if (!sweeperWithSector?.sectorId) {
        return res.status(404).json({ message: 'Sweeper sector not found.' });
      }

      const street = duty.streetId ? await Street.findById(duty.streetId) : null;
      const sectorDoc = await Sector.findById(sweeperWithSector.sectorId._id || sweeperWithSector.sectorId);
      let { withinRange, distance, radiusMeters, geofenceType } = calculateDistanceToDuty(latitude, longitude, street, sectorDoc);

      if (!withinRange && sectorDoc?.boundary?.coordinates) {
        const { isPointInPolygon } = require('./geofenceController');
        withinRange = isPointInPolygon({ lat: latitude, lng: longitude }, sectorDoc.boundary);
        if (withinRange) {
          geofenceType = 'polygon';
          distance = 0;
        }
      }

      if (!withinRange) {
        return res.status(403).json({
          message: 'You are too far from the assigned location.',
          withinRange: false,
          geofenceType,
          distance: Math.round(distance),
          radiusMeters,
        });
      }

      duty.afterPhoto = photo;
      duty.completionLatitude = latitude;
      duty.completionLongitude = longitude;
      duty.completionDeviceInfo = deviceInfo || null;
      duty.completedAt = new Date();
      duty.approvalStatus = 'pending';
    }

    await duty.save();

    const io = req.app.get('io');
    if (io && type === 'after') {
      io.emit('data_updated', { resource: 'duty_approval', dutyId: duty._id, managerId: duty.assignedBy });
    }

    return res.json({ success: true, message: `${type} photo uploaded`, data: duty });
  } catch (err) {
    res.status(500).json({ message: 'Error uploading photo', error: err.message });
  }
};

exports.approveDutyWork = async (req, res) => {
  try {
    const { dutyId, status, reason } = req.body; // status: 'approved' | 'rejected'
    if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ message: 'Invalid status' });

    const duty = await DutyLocation.findById(dutyId);
    if (!duty) return res.status(404).json({ message: 'Duty not found' });

    duty.approvalStatus = status;
    duty.rejectionReason = reason || '';

    if (status === 'approved') {
      duty.status = 'completed';
      duty.completedAt = duty.completedAt || new Date();
    }

    await duty.save();

    const sweeper = await SweeperUser.findById(duty.sweeperId);
    if (sweeper) {
      const legacyId = sweeper.employeeId || sweeper._id.toString();
      await Sweeper.findOneAndUpdate(
        { $or: [{ id: legacyId }, { name: sweeper.name }] },
        { status: status === 'approved' ? 'On Duty' : 'Assigned Duty' },
        { new: true }
      );
    }

    await SweeperNotification.create({
      sweeperId: duty.sweeperId,
      message:
        status === 'approved'
          ? 'Your work was approved. Please wait for a new duty assignment from your zonal manager.'
          : `Work rejected: ${reason || duty.rejectionReason || 'Please redo the duty.'}`,
      type: status === 'approved' ? 'approval' : 'rejection',
    });

    const io = req.app.get('io');
    if (io) {
      io.emit('data_updated', {
        resource: 'duty_status_update',
        dutyId: duty._id,
        sweeperId: duty.sweeperId.toString(),
      });
      io.emit('data_updated', {
        resource: 'duty_locations',
        sweeperId: duty.sweeperId.toString(),
      });
      io.emit('data_updated', { resource: 'sweepers' });
      if (status === 'approved') {
        io.emit('duty_completed', { sweeperId: duty.sweeperId.toString(), duty });
      }
    }

    return res.json({ success: true, message: `Duty ${status}`, data: duty });
  } catch (err) {
    res.status(500).json({ message: 'Error approving duty', error: err.message });
  }
};

exports.deleteSweeper = async (req, res) => {
  try {
    const sweeper = await Sweeper.findOneAndDelete({ id: req.params.id }) || await Sweeper.findByIdAndDelete(req.params.id);
    
    if (mongoose.Types.ObjectId.isValid(req.params.id)) {
      await SweeperUser.findByIdAndDelete(req.params.id);
    } else {
      await SweeperUser.findOneAndDelete({ employeeId: req.params.id });
    }

    const io = req.app.get('io');
    if (io) {
      io.emit('sweeper_updated', { type: 'deleted', id: req.params.id });
      io.emit('data_updated', { resource: 'sweepers' });
    }
    res.json({ success: true, message: 'Sweeper deleted successfully' });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to delete sweeper', details: err.message });
  }
};
