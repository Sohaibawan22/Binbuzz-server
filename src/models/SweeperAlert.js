const mongoose = require('mongoose');

const sweeperAlertSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['out-of-sector', 'early-end-duty', 'full-bin', 'general'],
      required: true,
    },
    sweeperId: { type: mongoose.Schema.Types.ObjectId, ref: 'SweeperUser', required: false },
    zonalManagerId: { type: mongoose.Schema.Types.ObjectId, ref: 'ZonalManager' },
    message: { type: String, required: true },
    distance: { type: Number, default: 0 },
    latitude: { type: Number },
    longitude: { type: Number },
    hoursWorked: { type: Number, default: 0 },
    timestamp: { type: Date, default: Date.now },
    resolved: { type: Boolean, default: false },
    resolvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('SweeperAlert', sweeperAlertSchema);
