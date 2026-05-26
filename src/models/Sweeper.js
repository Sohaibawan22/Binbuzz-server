const mongoose = require('mongoose');

const sweeperSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    area: { type: String, required: true },
    sector: { type: String, default: 'Unassigned' },
    status: { type: String, enum: ['On Duty', 'Off Duty', 'On Route', 'Pending', 'Assigned Duty'], default: 'Pending' },
    actionBtn: { type: String, default: 'View Log' },
    zonalManagerId: { type: mongoose.Schema.Types.ObjectId, ref: 'ZonalManager', default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Sweeper', sweeperSchema);

