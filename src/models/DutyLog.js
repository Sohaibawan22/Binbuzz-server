const mongoose = require('mongoose');

const dutyLogSchema = new mongoose.Schema(
  {
    sweeperId: { type: mongoose.Schema.Types.ObjectId, ref: 'SweeperUser', required: true },
    sectorId: { type: mongoose.Schema.Types.ObjectId, ref: 'SweeperSector' },
    dutyLocationId: { type: mongoose.Schema.Types.ObjectId, ref: 'DutyLocation', default: null },
    streetId: { type: mongoose.Schema.Types.ObjectId, ref: 'Street', default: null },
    date: { type: String, required: true }, // YYYY-MM-DD
    startTime: { type: Date, required: true },
    endTime: { type: Date, default: null },
    totalHoursWorked: { type: Number, default: 0 },
    status: { type: String, enum: ['active', 'completed'], default: 'active' },
    earlyEnd: { type: Boolean, default: false },
    startLatitude: { type: Number },
    startLongitude: { type: Number },
  },
  { timestamps: true }
);

module.exports = mongoose.model('DutyLog', dutyLogSchema);
