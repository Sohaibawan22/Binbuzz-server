const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const driverSchema = new mongoose.Schema(
  {
    // Public ID (e.g., D001). For self-signup, we can generate this or use email.
    id: { type: String, unique: true, sparse: true },
    firstName: { type: String },
    lastName: { type: String },
    name: { type: String, required: true }, // Full name for compatibility
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    phone: { type: String },
    cnic: { type: String },
    vehicle: { type: String, default: 'Not Assigned' },
    route: { type: String, default: 'N/A' },
    sector: { type: String, default: 'Unassigned' },
    currentRoute: { type: String, default: 'Unassigned' },
    status: { type: String, enum: ['On Route', 'Off Duty', 'On Break', 'pending', 'active'], default: 'pending' },
    role: { type: String, default: 'driver' },
    isOnDuty: { type: Boolean, default: false },
    lastUpdate: { type: String, default: 'N/A' },
    zonalManagerId: { type: mongoose.Schema.Types.ObjectId, ref: 'ZonalManager', default: null },
    latitude: { type: Number, default: 32.5839 },
    longitude: { type: Number, default: 71.5255 },
  },
  { timestamps: true }
);

// Hash password before saving
driverSchema.pre('save', async function (next) {
  // Sync fields
  if (this.currentRoute && this.currentRoute !== 'Unassigned') {
    this.sector = this.currentRoute;
    this.route = this.currentRoute;
  } else if (this.sector && this.sector !== 'Unassigned') {
    this.currentRoute = this.sector;
    this.route = this.sector;
  }

  if (!this.isModified('password')) return next();
  this.password = await bcrypt.hash(this.password, 10);

  // Set name if only firstName/lastName are provided
  if (!this.name && this.firstName) {
    this.name = `${this.firstName} ${this.lastName || ''}`.trim();
  }

  next();
});

// Compare password method
driverSchema.methods.comparePassword = async function (candidatePassword) {
  return await bcrypt.compare(candidatePassword, this.password);
};

module.exports = mongoose.model('Driver', driverSchema);

