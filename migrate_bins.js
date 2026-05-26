const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Bin = require('./src/models/Bin');

dotenv.config();

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/binbuzz';

async function migrate() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(MONGO_URI);
    console.log('Connected!');

    const bins = await Bin.find({ geoLocation: { $exists: false } });
    console.log(`Found ${bins.length} bins to migrate.`);

    for (const bin of bins) {
      if (bin.latitude !== undefined && bin.longitude !== undefined) {
        bin.geoLocation = {
          type: 'Point',
          coordinates: [bin.longitude, bin.latitude],
        };
        await bin.save();
        console.log(`Migrated bin: ${bin.binId}`);
      }
    }

    console.log('Migration complete!');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

migrate();
