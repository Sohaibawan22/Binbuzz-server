const mongoose = require('mongoose');

const driverDutyLogSchema = new mongoose.Schema(
  {
    driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', required: true },
    date: { type: String, required: true }, // Format: "Oct 24, 2023" or similar human readable date
    startTime: { type: Date, required: true },
    endTime: { type: Date, default: null },
    status: { type: String, enum: ['active', 'completed'], default: 'active' },
    binsCount: { type: Number, default: 0 },
    duration: { type: String, default: '--' },
    distance: { type: String, default: '0.0 km' },
    collections: [
      {
        binId: { type: String },
        number: { type: String },
        location: { type: String },
        latitude: { type: Number },
        longitude: { type: Number },
        collectedAt: { type: Date, default: Date.now }
      }
    ]
  },
  { timestamps: true }
);

module.exports = mongoose.model('DriverDutyLog', driverDutyLogSchema);
