const mongoose = require('mongoose');
const Sector = require('../models/Sector');
const Street = require('../models/Street');
const ZonalManager = require('../models/ZonalManager');

async function getManagerSector(managerId) {
  if (!managerId || !mongoose.Types.ObjectId.isValid(managerId)) return null;
  
  // 1. Try finding sector explicitly assigned by managerId
  let sector = await Sector.findOne({ managerId: new mongoose.Types.ObjectId(managerId) });
  if (sector) return sector;

  // 2. Fallback: look up the ZonalManager to check their sector name
  const manager = await ZonalManager.findById(managerId);
  if (manager && manager.sector && manager.sector !== 'Unassigned') {
    sector = await Sector.findOne({ name: new RegExp(`^${manager.sector.trim()}$`, 'i') });
    if (sector) {
      // Auto-heal/sync: link this manager to their sector in the Sector collection
      sector.managerId = manager._id;
      await sector.save();
      return sector;
    }
  }
  return null;
}

async function getManagerSectorOrFail(managerId) {
  const sector = await getManagerSector(managerId);
  if (!sector) {
    const err = new Error('No sector assigned to this zonal manager.');
    err.status = 403;
    throw err;
  }
  return sector;
}

async function assertSectorOwnedByManager(sectorId, managerId) {
  const sector = await getManagerSectorOrFail(managerId);
  if (sectorId && sector._id.toString() !== sectorId.toString()) {
    const err = new Error('You can only access streets in your assigned sector.');
    err.status = 403;
    throw err;
  }
  return sector;
}

async function assertStreetOwnedByManager(streetId, managerId) {
  const sector = await getManagerSectorOrFail(managerId);
  const street = await Street.findById(streetId);
  if (!street || !street.sectorId || street.sectorId.toString() !== sector._id.toString()) {
    const err = new Error('Street not found in your sector.');
    err.status = 403;
    throw err;
  }
  return { sector, street };
}

module.exports = {
  getManagerSector,
  getManagerSectorOrFail,
  assertSectorOwnedByManager,
  assertStreetOwnedByManager,
};

