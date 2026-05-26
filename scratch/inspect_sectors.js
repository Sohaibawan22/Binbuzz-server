const mongoose = require('mongoose');
const dotenv = require('dotenv');
const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);
const Sector = require('../src/models/Sector');

dotenv.config();

async function run() {
  await mongoose.connect(process.env.MONGO_URI);
  const sectors = await Sector.find().lean();
  console.log('SECTORS IN DB:', JSON.stringify(sectors, null, 2));
  process.exit(0);
}
run();
