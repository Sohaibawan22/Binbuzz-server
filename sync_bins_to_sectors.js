const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Bin = require('./src/models/Bin');
const Sector = require('./src/models/Sector');

dotenv.config();

async function cleanup() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGO_URI);
    console.log('Connected!');

    const sectors = await Sector.find({ 'boundary.coordinates': { $exists: true } });
    console.log(`Found ${sectors.length} sectors with boundaries.`);

    for (const sector of sectors) {
      console.log(`Syncing bins for sector: ${sector.name}`);
      
      const binsInside = await Bin.find({
        geoLocation: {
          $geoWithin: {
            $geometry: sector.boundary,
          },
        },
      });

      console.log(`  -> Found ${binsInside.length} bins inside ${sector.name}`);

      for (const bin of binsInside) {
        if (bin.sector !== sector.name) {
          console.log(`     Updating bin ${bin.binId}: ${bin.sector} -> ${sector.name}`);
          bin.sector = sector.name;
          await bin.save();
        }
      }
    }

    console.log('Data synchronization complete!');
    process.exit(0);
  } catch (err) {
    console.error('Cleanup failed:', err);
    process.exit(1);
  }
}

cleanup();
