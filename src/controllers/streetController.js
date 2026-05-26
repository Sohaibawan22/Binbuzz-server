const Street = require('../models/Street');
const Sector = require('../models/Sector');
const {
  getManagerSector,
  getManagerSectorOrFail,
  assertSectorOwnedByManager,
  assertStreetOwnedByManager,
} = require('../utils/streetAccess');

const handleError = (res, err) => {
  const status = err.status || 500;
  res.status(status).json({
    success: false,
    message: err.message || 'Street operation failed',
    error: err.message,
  });
};

/** GET /api/streets?managerId= — streets for logged-in manager's sector only */
exports.getStreets = async (req, res) => {
  try {
    const managerId = req.user?.id || req.query.managerId;
    const sector = await getManagerSectorOrFail(managerId);
    const streets = await Street.find({ sectorId: sector._id }).sort({ createdAt: -1 });
    return res.json({ success: true, data: streets, sector: { _id: sector._id, name: sector.name } });
  } catch (err) {
    handleError(res, err);
  }
};

/** GET /api/streets/sector/:sectorId — streets by sector (manager must own sector) */
exports.getStreetsBySector = async (req, res) => {
  try {
    const managerId = req.user?.id;
    const sector = await assertSectorOwnedByManager(req.params.sectorId, managerId);
    const streets = await Street.find({ sectorId: sector._id }).sort({ createdAt: -1 });
    return res.json({
      success: true,
      data: streets,
      sector: {
        _id: sector._id,
        name: sector.name,
        centerLatitude: sector.centerLatitude,
        centerLongitude: sector.centerLongitude,
        boundary: sector.boundary,
      },
    });
  } catch (err) {
    handleError(res, err);
  }
};

exports.getStreetById = async (req, res) => {
  try {
    const managerId = req.user?.id;
    const { street } = await assertStreetOwnedByManager(req.params.id, managerId);
    return res.json({ success: true, data: street });
  } catch (err) {
    handleError(res, err);
  }
};

exports.createStreet = async (req, res) => {
  try {
    const managerId = req.user?.id || req.body.createdBy;
    const sector = await getManagerSectorOrFail(managerId);

    const {
      name,
      latitude,
      longitude,
      startLatitude,
      startLongitude,
      endLatitude,
      endLongitude,
      radiusMeters,
    } = req.body;

    if (!name?.trim()) {
      return res.status(400).json({ success: false, message: 'Street name is required' });
    }

    let finalLat = latitude;
    let finalLng = longitude;
    if (finalLat == null && startLatitude != null && endLatitude != null) {
      finalLat = (Number(startLatitude) + Number(endLatitude)) / 2;
    }
    if (finalLng == null && startLongitude != null && endLongitude != null) {
      finalLng = (Number(startLongitude) + Number(endLongitude)) / 2;
    }
    if (finalLat == null || finalLng == null) {
      return res.status(400).json({
        success: false,
        message: 'Coordinates or start/end points are required',
      });
    }

    const street = await Street.create({
      name: String(name).trim(),
      latitude: finalLat,
      longitude: finalLng,
      startLatitude: startLatitude ?? null,
      startLongitude: startLongitude ?? null,
      endLatitude: endLatitude ?? null,
      endLongitude: endLongitude ?? null,
      radiusMeters: radiusMeters ?? 10,
      sectorId: sector._id,
      zonalManagerId: managerId,
      createdBy: managerId,
    });

    return res.status(201).json({ success: true, data: street });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(400).json({ success: false, message: 'A street with this name already exists in your sector.' });
    }
    handleError(res, err);
  }
};

exports.updateStreet = async (req, res) => {
  try {
    const managerId = req.user?.id;
    const { street: existing } = await assertStreetOwnedByManager(req.params.id, managerId);

    const {
      name,
      latitude,
      longitude,
      startLatitude,
      startLongitude,
      endLatitude,
      endLongitude,
      radiusMeters,
    } = req.body;

    const startLat = startLatitude !== undefined ? startLatitude : existing.startLatitude;
    const startLng = startLongitude !== undefined ? startLongitude : existing.startLongitude;
    const endLat = endLatitude !== undefined ? endLatitude : existing.endLatitude;
    const endLng = endLongitude !== undefined ? endLongitude : existing.endLongitude;

    let finalLat = latitude !== undefined ? latitude : existing.latitude;
    let finalLng = longitude !== undefined ? longitude : existing.longitude;
    if (startLat != null && endLat != null && startLng != null && endLng != null) {
      finalLat = (Number(startLat) + Number(endLat)) / 2;
      finalLng = (Number(startLng) + Number(endLng)) / 2;
    }

    const updated = await Street.findByIdAndUpdate(
      req.params.id,
      {
        ...(name !== undefined ? { name: String(name).trim() } : {}),
        latitude: finalLat,
        longitude: finalLng,
        ...(startLatitude !== undefined ? { startLatitude } : {}),
        ...(startLongitude !== undefined ? { startLongitude } : {}),
        ...(endLatitude !== undefined ? { endLatitude } : {}),
        ...(endLongitude !== undefined ? { endLongitude } : {}),
        ...(radiusMeters !== undefined ? { radiusMeters } : {}),
      },
      { new: true }
    );

    return res.json({ success: true, data: updated });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(400).json({ success: false, message: 'A street with this name already exists in your sector.' });
    }
    handleError(res, err);
  }
};

exports.deleteStreet = async (req, res) => {
  try {
    const managerId = req.user?.id;
    await assertStreetOwnedByManager(req.params.id, managerId);
    const deleted = await Street.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ success: false, message: 'Street not found' });
    return res.json({ success: true, message: 'Street deleted' });
  } catch (err) {
    handleError(res, err);
  }
};
