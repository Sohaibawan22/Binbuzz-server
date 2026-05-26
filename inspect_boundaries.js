const mongoose = require('mongoose');
const dotenv = require('dotenv');
const Sector = require('./src/models/Sector');

dotenv.config();

async function inspect() {
  await mongoose.connect(process.env.MONGO_URI);
  const sectors = await Sector.find();
  sectors.forEach(s => {
    console.log(`Sector: ${s.name}`);
    console.log(`  Boundary Type: ${s.boundary?.type}`);
    console.log(`  Coords Length: ${s.boundary?.coordinates?.length}`);
    if (s.boundary?.coordinates?.[0]) {
      console.log(`  Points in Ring: ${s.boundary.coordinates[0].length}`);
    }
  });
  process.exit(0);
}

inspect();
