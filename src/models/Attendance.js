const mongoose = require('mongoose');

const attendanceSchema = new mongoose.Schema(
  {
    sweeperId: { type: mongoose.Schema.Types.ObjectId, ref: 'SweeperUser', required: true },
    date: { type: String, required: true }, // YYYY-MM-DD
    timestamp: { type: Date, default: Date.now },
    latitude: { type: Number },
    longitude: { type: Number },
    faceVerified: { type: Boolean, default: false },
    deviceInfo: { type: mongoose.Schema.Types.Mixed, default: null },
    status: { type: String, enum: ['present', 'absent'], default: 'present' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Attendance', attendanceSchema);
