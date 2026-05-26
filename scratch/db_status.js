const mongoose = require('mongoose');
const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, '../.env') });

const Bin = require('../src/models/Bin');
const Driver = require('../src/models/Driver');
const Sweeper = require('../src/models/Sweeper');
const Sector = require('../src/models/Sector');

async function checkDB() {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log('✅ Connected to MongoDB');

    const bins = await Bin.countDocuments();
    const drivers = await Driver.countDocuments();
    const sweepers = await Sweeper.countDocuments();
    const sectors = await Sector.countDocuments();

    console.log(`📊 DB Summary:`);
    console.log(`- Bins: ${bins}`);
    console.log(`- Drivers: ${drivers}`);
    console.log(`- Sweepers: ${sweepers}`);
    console.log(`- Sectors: ${sectors}`);

    if (bins > 0) {
      const sample = await Bin.findOne();
      console.log('Sample Bin:', JSON.stringify(sample, null, 2));
    }

    await mongoose.disconnect();
  } catch (err) {
    console.error('❌ Error:', err);
  }
}

checkDB();
