const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Bin = require('./src/models/Bin');
const Sector = require('./src/models/Sector');

dotenv.config();

async function debug() {
  await mongoose.connect(process.env.MONGO_URI);
  
  const sectors = await Sector.find().limit(5);
  console.log('--- SECTORS ---');
  sectors.forEach(s => {
    console.log(`ID: ${s._id}, Name: ${s.name}, Boundary: ${s.boundary ? 'Exists' : 'None'}`);
  });

  const bins = await Bin.find().limit(5);
  console.log('\n--- BINS ---');
  bins.forEach(b => {
    console.log(`ID: ${b.binId}, Sector: ${b.sector}, GeoLocation: ${b.geoLocation ? 'Exists' : 'None'}, Lat/Lng: ${b.latitude}/${b.longitude}`);
  });

  process.exit(0);
}

debug();
