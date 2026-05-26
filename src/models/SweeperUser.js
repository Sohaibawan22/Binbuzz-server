const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const sweeperUserSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true },
    employeeId: { type: String, unique: true, sparse: true },
    phone: { type: String, default: '' },
    password: { type: String, required: true },
    role: { type: String, default: 'sweeper' },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
    },
    rejectionReason: { type: String, default: '' },
    sectorId: { type: mongoose.Schema.Types.ObjectId, ref: 'Sector', default: null },
    zonalManagerId: { type: mongoose.Schema.Types.ObjectId, ref: 'ZonalManager', default: null },
    faceImage: { type: String, default: '' }, // base64
    fcmToken: { type: String, default: '' },
    approvedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

// Hash password before saving
sweeperUserSchema.pre('save', async function (next) {
  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 10);
  next();
});

// Compare password method
sweeperUserSchema.methods.comparePassword = async function (candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.model('SweeperUser', sweeperUserSchema);
