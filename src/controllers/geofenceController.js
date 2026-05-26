const mongoose = require('mongoose');
const Sector = require('../models/Sector');
const Bin = require('../models/Bin');
const Attendance = require('../models/Attendance');
const SweeperUser = require('../models/SweeperUser');
const Driver = require('../models/Driver');
const { haversine } = require('../utils/haversine');

// ─────────────────────────────────────────────────────────────
// HELPER: Build a GeoJSON Polygon from 4 pairs of coordinates
// Input:  [ { lat, lng }, { lat, lng }, { lat, lng }, { lat, lng } ]
// Output: GeoJSON Polygon object (auto-closes the ring)
// ─────────────────────────────────────────────────────────────
const buildPolygonFromCoords = (coords) => {
  if (!Array.isArray(coords) || coords.length < 3) {
    throw new Error('At least 3 coordinate pairs are required to form a polygon.');
  }

  // GeoJSON uses [longitude, latitude] ordering
  const ring = coords.map((c) => [parseFloat(c.lng || c.longitude), parseFloat(c.lat || c.latitude)]);

  // Close the ring (first point === last point)
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([...first]);
  }

  return {
    type: 'Polygon',
    coordinates: [ring],
  };
};

// ─────────────────────────────────────────────────────────────
// HELPER: Check if a point is inside a polygon using ray-casting
// (Client-side fallback when MongoDB geo-query isn't suitable)
// ─────────────────────────────────────────────────────────────
const isPointInPolygon = (point, polygon) => {
  if (!polygon || !polygon.coordinates || !polygon.coordinates[0]) return false;

  const ring = polygon.coordinates[0]; // outer ring
  const x = point.lng || point.longitude;
  const y = point.lat || point.latitude;

  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1];
    const xj = ring[j][0], yj = ring[j][1];

    const intersect = ((yi > y) !== (yj > y)) &&
      (x < (xj - xi) * (y - yi) / (yj - yi) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
};

// ─────────────────────────────────────────────────────────────
// 1. GET BINS WITHIN A SECTOR BOUNDARY ($geoWithin)
//    GET /api/geofence/sector/:sectorId/bins
// ─────────────────────────────────────────────────────────────
exports.getBinsWithinSector = async (req, res) => {
  try {
    const { sectorId } = req.params;

    const sector = await Sector.findById(sectorId);
    if (!sector) {
      return res.status(404).json({ success: false, error: 'Sector not found' });
    }

    // If sector has a GeoJSON boundary, use $geoWithin
    if (sector.boundary && sector.boundary.coordinates) {
      const bins = await Bin.find({
        geoLocation: {
          $geoWithin: {
            $geometry: sector.boundary,
          },
        },
      }).sort({ level: -1 });

      return res.json({
        success: true,
        data: bins,
        boundary: sector.boundary,
        geofenceType: 'polygon',
      });
    }

    // Fallback: use legacy text-based sector matching
    const sectorRegex = new RegExp(`^${sector.name}$`, 'i');
    const bins = await Bin.find({
      $or: [
        { sector: sectorRegex },
        { sectorName: sectorRegex },
      ],
    }).sort({ level: -1 });

    return res.json({
      success: true,
      data: bins,
      boundary: null,
      geofenceType: 'legacy',
    });
  } catch (err) {
    console.error('Error in getBinsWithinSector:', err.message);
    res.status(500).json({ success: false, error: 'Failed to fetch bins within sector', details: err.message });
  }
};

// ─────────────────────────────────────────────────────────────
// 2. CHECK IF A POINT IS INSIDE A SECTOR ($geoIntersects)
//    POST /api/geofence/check-point
//    Body: { latitude, longitude, sectorId }
// ─────────────────────────────────────────────────────────────
exports.checkPointInSector = async (req, res) => {
  try {
    const { latitude, longitude, sectorId } = req.body;

    if (latitude === undefined || longitude === undefined) {
      return res.status(400).json({ success: false, error: 'latitude and longitude are required' });
    }

    const sector = await Sector.findById(sectorId);
    if (!sector) {
      return res.status(404).json({ success: false, error: 'Sector not found' });
    }

    // If sector has a GeoJSON boundary, use $geoIntersects
    if (sector.boundary && sector.boundary.coordinates) {
      const result = await Sector.findOne({
        _id: sectorId,
        boundary: {
          $geoIntersects: {
            $geometry: {
              type: 'Point',
              coordinates: [parseFloat(longitude), parseFloat(latitude)],
            },
          },
        },
      });

      const withinBoundary = !!result;

      return res.json({
        success: true,
        withinBoundary,
        geofenceType: 'polygon',
        sectorName: sector.name,
      });
    }

    // Fallback: legacy circle-based check
    const distance = haversine(latitude, longitude, sector.centerLatitude, sector.centerLongitude);
    const withinBoundary = distance <= sector.radiusMeters;

    return res.json({
      success: true,
      withinBoundary,
      distance: Math.round(distance),
      radiusMeters: sector.radiusMeters,
      geofenceType: 'circle',
      sectorName: sector.name,
    });
  } catch (err) {
    console.error('Error in checkPointInSector:', err.message);
    res.status(500).json({ success: false, error: 'Failed to check point in sector', details: err.message });
  }
};

// ─────────────────────────────────────────────────────────────
// 3. GEOFENCED ATTENDANCE MARK (POST /api/attendance/mark)
//    - Takes user's current lat/lng
//    - Uses $geoIntersects to verify if point lies within assigned sector boundary
//    - Throws 'Outside Boundary' error if not inside
// ─────────────────────────────────────────────────────────────
exports.markGeofencedAttendance = async (req, res) => {
  try {
    const { userId, userRole, latitude, longitude, faceVerified } = req.body;

    if (latitude === undefined || longitude === undefined) {
      return res.status(400).json({ success: false, message: 'latitude and longitude are required' });
    }

    // Determine the user and their assigned sector
    let user = null;
    let sectorId = null;

    if (userRole === 'driver') {
      user = await Driver.findById(userId);
      if (!user) return res.status(404).json({ success: false, message: 'Driver not found' });

      // Find sector assigned to this driver
      const sector = await Sector.findOne({ driverId: user._id });
      if (!sector) return res.status(404).json({ success: false, message: 'No sector assigned to this driver' });
      sectorId = sector._id;
    } else {
      // Sweeper
      user = await SweeperUser.findById(userId).populate('sectorId');
      if (!user) return res.status(404).json({ success: false, message: 'Sweeper not found' });
      if (!user.sectorId) return res.status(404).json({ success: false, message: 'No sector assigned to this sweeper' });
      sectorId = user.sectorId._id || user.sectorId;
    }

    const sector = await Sector.findById(sectorId);
    if (!sector) return res.status(404).json({ success: false, message: 'Assigned sector not found' });

    // ── GEOFENCE VALIDATION ──
    let withinBoundary = false;
    let geofenceType = 'circle';
    let distance = null;

    if (sector.boundary && sector.boundary.coordinates) {
      // Use $geoIntersects for polygon boundary validation
      const result = await Sector.findOne({
        _id: sectorId,
        boundary: {
          $geoIntersects: {
            $geometry: {
              type: 'Point',
              coordinates: [parseFloat(longitude), parseFloat(latitude)],
            },
          },
        },
      });

      withinBoundary = !!result;
      geofenceType = 'polygon';
    } else {
      // Fallback: legacy circle-based check
      distance = haversine(latitude, longitude, sector.centerLatitude, sector.centerLongitude);
      withinBoundary = distance <= sector.radiusMeters;
    }

    if (!withinBoundary) {
      return res.status(403).json({
        success: false,
        message: 'Outside Boundary — You must be physically present within your assigned sector to mark attendance.',
        withinBoundary: false,
        geofenceType,
        ...(distance !== null ? { distance: Math.round(distance), radiusMeters: sector.radiusMeters } : {}),
        sectorName: sector.name,
      });
    }

    // ── CHECK FOR DUPLICATE ──
    const today = new Date().toISOString().split('T')[0];
    const existing = await Attendance.findOne({
      sweeperId: userId,
      date: today,
    });

    if (existing) {
      return res.status(400).json({ success: false, message: 'Attendance already marked for today.' });
    }

    // ── MARK ATTENDANCE ──
    const attendance = await Attendance.create({
      sweeperId: userId,
      date: today,
      timestamp: new Date(),
      latitude,
      longitude,
      faceVerified: faceVerified || false,
      status: 'present',
    });

    return res.json({
      success: true,
      message: 'Attendance marked successfully!',
      data: attendance,
      geofenceType,
      sectorName: sector.name,
    });
  } catch (err) {
    console.error('Error in markGeofencedAttendance:', err.message);
    res.status(500).json({ success: false, message: 'Error marking attendance.', error: err.message });
  }
};

// ─────────────────────────────────────────────────────────────
// 4. GET SECTOR BOUNDARY (for map rendering)
//    GET /api/geofence/sector/:sectorId/boundary
// ─────────────────────────────────────────────────────────────
exports.getSectorBoundary = async (req, res) => {
  try {
    const { sectorId } = req.params;
    const sector = await Sector.findById(sectorId)
      .populate('driverId')
      .populate('managerId')
      .populate('sweeperIds');

    if (!sector) {
      return res.status(404).json({ success: false, error: 'Sector not found' });
    }

    return res.json({
      success: true,
      data: {
        _id: sector._id,
        name: sector.name,
        boundary: sector.boundary || null,
        centerLatitude: sector.centerLatitude,
        centerLongitude: sector.centerLongitude,
        radiusMeters: sector.radiusMeters,
        driverId: sector.driverId,
        managerId: sector.managerId,
        sweeperIds: sector.sweeperIds,
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, error: 'Failed to fetch sector boundary', details: err.message });
  }
};

// ─────────────────────────────────────────────────────────────
// 5. CHECK IF DRIVER IS INSIDE THEIR ASSIGNED SECTOR
//    POST /api/geofence/driver-sector-check
//    Body: { driverId, latitude, longitude }
// ─────────────────────────────────────────────────────────────
exports.checkDriverInSector = async (req, res) => {
  try {
    const { driverId, latitude, longitude } = req.body;

    if (!driverId || latitude === undefined || longitude === undefined) {
      return res.status(400).json({ success: false, error: 'driverId, latitude and longitude are required' });
    }

    const driver = await Driver.findById(driverId);
    if (!driver) return res.status(404).json({ success: false, error: 'Driver not found' });

    // Find sector assigned to this driver (by driverId field or by sector name match)
    let sector = await Sector.findOne({ driverId: driver._id });
    if (!sector && (driver.sector && driver.sector !== 'Unassigned')) {
      sector = await Sector.findOne({ name: new RegExp(`^${driver.sector}$`, 'i') });
    }

    if (!sector) {
      return res.json({
        success: true,
        withinBoundary: false,
        message: 'No sector assigned to this driver',
        noSector: true,
      });
    }

    let withinBoundary = false;
    let geofenceType = 'circle';
    let distance = null;

    if (sector.boundary && sector.boundary.coordinates) {
      // GeoJSON polygon check
      const result = await Sector.findOne({
        _id: sector._id,
        boundary: {
          $geoIntersects: {
            $geometry: {
              type: 'Point',
              coordinates: [parseFloat(longitude), parseFloat(latitude)],
            },
          },
        },
      });
      withinBoundary = !!result;
      geofenceType = 'polygon';
    } else {
      // Fallback: circle-based check
      distance = haversine(latitude, longitude, sector.centerLatitude, sector.centerLongitude);
      withinBoundary = distance <= sector.radiusMeters;
      geofenceType = 'circle';
    }

    return res.json({
      success: true,
      withinBoundary,
      geofenceType,
      sectorName: sector.name,
      ...(distance !== null ? { distance: Math.round(distance), radiusMeters: sector.radiusMeters } : {}),
    });
  } catch (err) {
    console.error('Error in checkDriverInSector:', err.message);
    res.status(500).json({ success: false, error: 'Failed to check driver sector', details: err.message });
  }
};

// Export helpers for use in other controllers
exports.buildPolygonFromCoords = buildPolygonFromCoords;
exports.isPointInPolygon = isPointInPolygon;
