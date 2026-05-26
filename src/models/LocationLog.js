const mongoose = require('mongoose');

const locationLogSchema = new mongoose.Schema(
  {
    sweeperId: { type: mongoose.Schema.Types.ObjectId, ref: 'SweeperUser', required: true },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    timestamp: { type: Date, default: Date.now },
    outOfSector: { type: Boolean, default: false },
    distanceFromSector: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('LocationLog', locationLogSchema);
