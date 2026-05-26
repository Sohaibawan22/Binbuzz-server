const mongoose = require('mongoose');

const streetSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    startLatitude: { type: Number, default: null },
    startLongitude: { type: Number, default: null },
    endLatitude: { type: Number, default: null },
    endLongitude: { type: Number, default: null },
    sectorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Sector', required: true },
    zonalManagerId: { type: mongoose.Schema.Types.ObjectId, ref: 'ZonalManager', default: null },
    radiusMeters: { type: Number, default: 10 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'ZonalManager', default: null },
  },
  { timestamps: true }
);

streetSchema.index({ sectorId: 1, name: 1 }, { unique: true });

module.exports = mongoose.model('Street', streetSchema);
