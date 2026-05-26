const mongoose = require('mongoose');

const dutyLocationSchema = new mongoose.Schema(
  {
    sweeperId: { type: mongoose.Schema.Types.ObjectId, ref: 'SweeperUser', required: true },
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'ZonalManager' },
    title: { type: String, required: true },
    description: { type: String, default: '' },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    streetId: { type: mongoose.Schema.Types.ObjectId, ref: 'Street', default: null },
    dutyType: {
      type: String,
      enum: ['sweeping', 'garbage-collection', 'drain-cleaning', 'other', 'general', 'General'],
      default: 'sweeping',
    },
    status: { type: String, enum: ['pending', 'in-progress', 'completed'], default: 'pending' },
    beforePhoto: { type: String, default: '' },
    afterPhoto: { type: String, default: '' },
    approvalStatus: { 
      type: String, 
      enum: ['none', 'pending', 'approved', 'rejected'], 
      default: 'none' 
    },
    rejectionReason: { type: String, default: '' },
    scheduledDate: { type: Date },
    completedAt: { type: Date, default: null },
    completionLatitude: { type: Number, default: null },
    completionLongitude: { type: Number, default: null },
    completionDeviceInfo: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('DutyLocation', dutyLocationSchema);
