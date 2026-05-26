const mongoose = require('mongoose');

const sweeperSectorSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true },
    centerLatitude: { type: Number, required: true },
    centerLongitude: { type: Number, required: true },
    radiusMeters: { type: Number, default: 500 },
    zonalManagerId: { type: mongoose.Schema.Types.ObjectId, ref: 'ZonalManager', default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('SweeperSector', sweeperSectorSchema);
