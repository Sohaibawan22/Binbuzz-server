const mongoose = require('mongoose');

const sweeperNotificationSchema = new mongoose.Schema(
  {
    sweeperId: { type: mongoose.Schema.Types.ObjectId, ref: 'SweeperUser', required: true },
    message: { type: String, required: true },
    type: {
      type: String,
      enum: ['duty-assigned', 'approval', 'rejection', 'out-of-sector', 'general'],
      default: 'general',
    },
    read: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
  }
);

module.exports = mongoose.model('SweeperNotification', sweeperNotificationSchema);
