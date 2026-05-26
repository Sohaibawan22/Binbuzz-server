const express = require('express');
const geofenceController = require('../controllers/geofenceController');

const router = express.Router();

// ── Sector Boundary ──
// GET  /api/geofence/sector/:sectorId/boundary   → fetch boundary for map rendering
router.get('/sector/:sectorId/boundary', geofenceController.getSectorBoundary);

// ── Bins Within Sector ──
// GET  /api/geofence/sector/:sectorId/bins        → fetch bins inside sector polygon
router.get('/sector/:sectorId/bins', geofenceController.getBinsWithinSector);

// ── Point-in-Sector Check ──
// POST /api/geofence/check-point                  → verify if a GPS point is inside a sector
router.post('/check-point', geofenceController.checkPointInSector);

// ── Driver Sector Check (for Start Duty gating) ──
// POST /api/geofence/driver-sector-check          → verify if a driver is inside their assigned sector
router.post('/driver-sector-check', geofenceController.checkDriverInSector);

// ── Geofenced Attendance ──
// POST /api/attendance/mark                       → mark attendance with geofence validation
router.post('/attendance/mark', geofenceController.markGeofencedAttendance);

module.exports = router;
