const mongoose = require('mongoose');

const sectorSchema = new mongoose.Schema(
    {
        name: { type: String, required: true, unique: true },
        driverId: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver', default: null },
        sweeperIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'SweeperUser' }],
        managerId: { type: mongoose.Schema.Types.ObjectId, ref: 'ZonalManager', default: null },

        // ── Legacy circle-based geofence (kept for backward compatibility) ──
        centerLatitude: { type: Number, default: 32.5839 },
        centerLongitude: { type: Number, default: 71.5255 },
        radiusMeters: { type: Number, default: 1000 },

        // ── GeoJSON Polygon boundary (4-point quadrilateral) ──
        // Stored as a standard GeoJSON Polygon for $geoWithin / $geoIntersects queries.
        // coordinates format: [ [ [lng, lat], [lng, lat], [lng, lat], [lng, lat], [lng, lat] ] ]
        // NOTE: First and last coordinate MUST be identical to close the polygon ring.
        boundary: {
            type: {
                type: String,
                enum: ['Polygon'],
                default: 'Polygon',
            },
            coordinates: {
                type: [[[Number]]],  // Array of LinearRing(s), each is array of [lng, lat] pairs
                default: undefined,
            },
        },
    },
    { timestamps: true }
);

// ── 2dsphere index on the boundary field for geospatial queries ──
sectorSchema.index({ boundary: '2dsphere' });

module.exports = mongoose.model('Sector', sectorSchema);
