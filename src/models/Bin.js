const mongoose = require('mongoose');

const binSchema = new mongoose.Schema(
  {
    binId: { type: String, required: true, unique: true }, // public facing id
    location: { type: String, required: true },
    level: { type: Number, required: true, min: 0, max: 100 },
    fillLevel: { type: Number, min: 0, max: 100 }, // alias for level
    sector: { type: String, required: true },
    status: { type: String, required: true },
    color: { type: String, default: '#3498db' },
    button: { type: String, default: 'DISPATCH' },
    latitude: { type: Number, required: true },
    longitude: { type: Number, required: true },
    assignedSweeper: { type: mongoose.Schema.Types.ObjectId, ref: 'Sweeper', default: null },
    assignedSweeperName: { type: String, default: 'Not Assigned' },

    // ── GeoJSON Point for geospatial queries ($geoWithin, $geoIntersects) ──
    geoLocation: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      coordinates: {
        type: [Number],   // [longitude, latitude]
        default: undefined,
      },
    },
  },
  { timestamps: true }
);

// ── 2dsphere index on geoLocation for spatial queries ──
binSchema.index({ geoLocation: '2dsphere' });

binSchema.pre('save', function (next) {
  if (this.level !== undefined) {
    this.fillLevel = this.level;
  }
  // Auto-sync geoLocation from latitude/longitude
  if (this.latitude !== undefined && this.longitude !== undefined) {
    this.geoLocation = {
      type: 'Point',
      coordinates: [this.longitude, this.latitude],
    };
  }
  next();
});

module.exports = mongoose.model('Bin', binSchema);
