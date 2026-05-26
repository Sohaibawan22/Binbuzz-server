const mongoose = require('mongoose');
const dotenv   = require('dotenv');
const dns      = require('dns');
const bcrypt   = require('bcryptjs');

dns.setServers(['8.8.8.8', '1.1.1.1']);

const Bin          = require('./models/Bin');
const Driver       = require('./models/Driver');
const Sweeper      = require('./models/Sweeper');
const Sector       = require('./models/Sector');
const ZonalManager = require('./models/ZonalManager');
const SweeperUser  = require('./models/SweeperUser');

dotenv.config();
const MONGO_URI = process.env.MONGO_URI;

// ─── DATA ────────────────────────────────────────────────────────────────────

const sectorsData = [
  { name: 'Muhammadi Town', centerLatitude: 32.5884, centerLongitude: 71.5746, radiusMeters: 800 },
  { name: 'Bilal Town',     centerLatitude: 32.5828, centerLongitude: 71.5731, radiusMeters: 700 },
  { name: 'Shaheen Town',   centerLatitude: 32.5842, centerLongitude: 71.5642, radiusMeters: 900 },
  { name: 'Green Town',     centerLatitude: 32.5883, centerLongitude: 71.5721, radiusMeters: 600 },
  { name: 'Watta Khel',     centerLatitude: 32.5678, centerLongitude: 71.5145, radiusMeters: 1200 },
];

const binsData = [
  { binId: 'MT-01', location: 'Street Number 1',           level: 85,  sector: 'Muhammadi Town', status: 'High Alert', color: '#d35400', latitude: 32.5878, longitude: 71.5740 },
  { binId: 'MT-02', location: 'Street Number 3',           level: 40,  sector: 'Muhammadi Town', status: 'Empty',      color: '#2ecc71', latitude: 32.5882, longitude: 71.5750 },
  { binId: 'MT-03', location: 'Street Number 5',           level: 100, sector: 'Muhammadi Town', status: 'FULL!',      color: '#c0392b', latitude: 32.5890, longitude: 71.5760 },
  { binId: 'MT-04', location: 'Sammar St',                 level: 65,  sector: 'Muhammadi Town', status: 'Monitoring', color: '#f39c12', latitude: 32.5872, longitude: 71.5732 },
  { binId: 'MT-05', location: 'Niazi St',                  level: 15,  sector: 'Muhammadi Town', status: 'Empty',      color: '#2ecc71', latitude: 32.5875, longitude: 71.5725 },
  { binId: 'BT-01', location: 'Bitian Rd',                 level: 90,  sector: 'Bilal Town',     status: 'High Alert', color: '#d35400', latitude: 32.5822, longitude: 71.5730 },
  { binId: 'BT-02', location: 'Bitian St 1',               level: 10,  sector: 'Bilal Town',     status: 'Empty',      color: '#2ecc71', latitude: 32.5830, longitude: 71.5722 },
  { binId: 'BT-03', location: 'Bitian St 3',               level: 75,  sector: 'Bilal Town',     status: 'Monitoring', color: '#f39c12', latitude: 32.5815, longitude: 71.5740 },
  { binId: 'BT-04', location: 'Near Niazi Dairy Shop',     level: 100, sector: 'Bilal Town',     status: 'FULL!',      color: '#c0392b', latitude: 32.5825, longitude: 71.5735 },
  { binId: 'BT-05', location: 'PAF Road Access Point',     level: 50,  sector: 'Bilal Town',     status: 'Monitoring', color: '#f39c12', latitude: 32.5835, longitude: 71.5745 },
  { binId: 'ST-01', location: 'Sawansi St',                level: 95,  sector: 'Shaheen Town',   status: 'High Alert', color: '#d35400', latitude: 32.5840, longitude: 71.5635 },
  { binId: 'ST-02', location: 'Abid Shah St',              level: 25,  sector: 'Shaheen Town',   status: 'Empty',      color: '#2ecc71', latitude: 32.5845, longitude: 71.5650 },
  { binId: 'ST-03', location: 'Malik Sammar St',           level: 100, sector: 'Shaheen Town',   status: 'FULL!',      color: '#c0392b', latitude: 32.5838, longitude: 71.5628 },
  { binId: 'ST-04', location: 'Awan St',                   level: 60,  sector: 'Shaheen Town',   status: 'Monitoring', color: '#f39c12', latitude: 32.5850, longitude: 71.5645 },
  { binId: 'ST-05', location: 'Major Zia Market Area',     level: 45,  sector: 'Shaheen Town',   status: 'Empty',      color: '#2ecc71', latitude: 32.5842, longitude: 71.5660 },
  { binId: 'GT-01', location: 'Shah St',                   level: 88,  sector: 'Green Town',     status: 'High Alert', color: '#d35400', latitude: 32.5880, longitude: 71.5715 },
  { binId: 'GT-02', location: 'Niazi St - North',          level: 100, sector: 'Green Town',     status: 'FULL!',      color: '#c0392b', latitude: 32.5885, longitude: 71.5725 },
  { binId: 'GT-03', location: 'West Boundary St',          level: 35,  sector: 'Green Town',     status: 'Empty',      color: '#2ecc71', latitude: 32.5875, longitude: 71.5710 },
  { binId: 'GT-04', location: 'Muhammadi Town Border Rd',  level: 70,  sector: 'Green Town',     status: 'Monitoring', color: '#f39c12', latitude: 32.5890, longitude: 71.5730 },
  { binId: 'GT-05', location: 'Abid Shah St - Side',       level: 20,  sector: 'Green Town',     status: 'Empty',      color: '#2ecc71', latitude: 32.5882, longitude: 71.5705 },
  { binId: 'WK-01', location: 'Watta Khel Chock',          level: 100, sector: 'Watta Khel',     status: 'FULL!',      color: '#c0392b', latitude: 32.5680, longitude: 71.5150 },
  { binId: 'WK-02', location: 'Bitian Rd Branch',          level: 40,  sector: 'Watta Khel',     status: 'Empty',      color: '#2ecc71', latitude: 32.5670, longitude: 71.5135 },
  { binId: 'WK-03', location: 'Bitian St 2',               level: 82,  sector: 'Watta Khel',     status: 'High Alert', color: '#d35400', latitude: 32.5675, longitude: 71.5140 },
  { binId: 'WK-04', location: 'North Access Road',         level: 55,  sector: 'Watta Khel',     status: 'Monitoring', color: '#f39c12', latitude: 32.5685, longitude: 71.5155 },
  { binId: 'WK-05', location: 'Watta Khel East Entry',     level: 15,  sector: 'Watta Khel',     status: 'Empty',      color: '#2ecc71', latitude: 32.5665, longitude: 71.5160 },
];

const managersData = [
  { name: 'Ali Raza',      username: 'ali.raza',      email: 'ali@binbuzz.com',    phone: '0300-1111111', sector: 'Muhammadi Town', status: 'approved', role: 'zonalManager' },
  { name: 'Sara Ahmed',    username: 'sara.ahmed',    email: 'sara@binbuzz.com',   phone: '0300-2222222', sector: 'Bilal Town',     status: 'approved', role: 'zonalManager' },
  { name: 'Tariq Mehmood', username: 'tariq.mehmood', email: 'tariq@binbuzz.com',  phone: '0300-3333333', sector: 'Shaheen Town',   status: 'approved', role: 'zonalManager' },
  { name: 'Nadia Hussain', username: 'nadia.hussain', email: 'nadia@binbuzz.com',  phone: '0300-4444444', sector: 'Green Town',     status: 'approved', role: 'zonalManager' },
  { name: 'Bilal Nawaz',   username: 'bilal.nawaz',   email: 'bilal@binbuzz.com',  phone: '0300-5555555', sector: 'Watta Khel',     status: 'approved', role: 'zonalManager' },
];

const driversData = [
  { id: 'D-101', name: 'Ahmad Khan',   vehicle: 'Mianwali Loader #01',     route: 'Muhammadi Town Circular', sector: 'Muhammadi Town', status: 'Off Duty', latitude: 32.5880, longitude: 71.5740, email: 'ahmad@binbuzz.com' },
  { id: 'D-102', name: 'Zia Niazi',    vehicle: 'EcoTruck #05',            route: 'Bitian Main Route',       sector: 'Bilal Town',     status: 'Off Duty', latitude: 32.5825, longitude: 71.5730, email: 'zia@binbuzz.com' },
  { id: 'D-103', name: 'Shahid Iqbal', vehicle: 'Waste Handler #12',       route: 'Market Area Sweep',       sector: 'Shaheen Town',   status: 'Off Duty', latitude: 32.5840, longitude: 71.5650, email: 'shahid@binbuzz.com' },
  { id: 'D-104', name: 'Umar Hayat',   vehicle: 'Town Runner #08',         route: 'Boundary Loop',           sector: 'Green Town',     status: 'Off Duty', latitude: 32.5880, longitude: 71.5720, email: 'umar@binbuzz.com' },
  { id: 'D-105', name: 'Kamran Shah',  vehicle: 'Mainland Collector #15',  route: 'Chock to Entry Route',   sector: 'Watta Khel',     status: 'Off Duty', latitude: 32.5675, longitude: 71.5150, email: 'kamran@binbuzz.com' },
];

const sweepersData = [
  { id: 'S-201', name: 'Riaz Mahmood', area: 'Street 1-5',         sector: 'Muhammadi Town', status: 'On Duty' },
  { id: 'S-202', name: 'Usman Ghani',  area: 'Main Bitian Road',   sector: 'Bilal Town',     status: 'On Duty' },
  { id: 'S-203', name: 'Faisal Iqbal', area: 'Sawansi St Area',    sector: 'Shaheen Town',   status: 'On Duty' },
  { id: 'S-204', name: 'Asma Bibi',    area: 'West Boundary Site', sector: 'Green Town',     status: 'On Duty' },
  { id: 'S-205', name: 'Nasreen Bano', area: 'Watta Khel Chock',   sector: 'Watta Khel',     status: 'On Duty' },
];

// ─── SEED FUNCTION ────────────────────────────────────────────────────────────

const seed = async () => {
  try {
    if (!MONGO_URI) { console.error('❌ MONGO_URI missing in .env'); process.exit(1); }

    await mongoose.connect(MONGO_URI);
    console.log('✅ Connected to MongoDB\n');

    // Pre-hash the shared password ONCE (insertMany skips pre-save hooks!)
    const hashedPassword = await bcrypt.hash('password123', 10);

    // ── Clear all collections ─────────────────────────────────────────────
    console.log('🧹 Clearing old data...');
    await Promise.all([
      Bin.deleteMany({}),
      Sector.deleteMany({}),
      Driver.deleteMany({}),
      Sweeper.deleteMany({}),
      ZonalManager.deleteMany({}),
      SweeperUser.deleteMany({}),
    ]);

    // ── Bins ──────────────────────────────────────────────────────────────
    console.log('📦 Inserting Bins...');
    await Bin.insertMany(binsData);

    // ── Zonal Managers ────────────────────────────────────────────────────
    console.log('👔 Inserting Zonal Managers...');
    const createdManagers = await ZonalManager.insertMany(
      managersData.map(m => ({ ...m, password: hashedPassword }))
    );
    const managerMap = {};
    createdManagers.forEach(m => managerMap[m.sector] = m._id);

    // ── Drivers ───────────────────────────────────────────────────────────
    console.log('🚗 Inserting Drivers...');
    const createdDrivers = await Driver.insertMany(
      driversData.map(d => ({ ...d, password: hashedPassword }))
    );
    const driverMap = {};
    createdDrivers.forEach(d => driverMap[d.sector] = d._id);

    // ── Sweepers ──────────────────────────────────────────────────────────
    console.log('🧹 Inserting Sweepers...');
    // Note: Sweeper model has no email/password fields — it's a simple roster model
    const createdSweepers = await Sweeper.insertMany(sweepersData);
    const sweeperMap = {};
    createdSweepers.forEach(s => {
      if (!sweeperMap[s.sector]) sweeperMap[s.sector] = [];
      sweeperMap[s.sector].push(s._id);
    });

    // ── Sectors (linked to all above) ─────────────────────────────────────
    console.log('🗺️  Inserting Sectors...');
    await Sector.insertMany(
      sectorsData.map(s => ({
        ...s,
        driverId:   driverMap[s.name]   || null,
        sweeperIds: sweeperMap[s.name]  || [],
        managerId:  managerMap[s.name]  || null,
      }))
    );

    console.log('\n✅ Seed complete!\n');
    console.log('  📦 Bins:            ' + binsData.length);
    console.log('  👔 Zonal Managers:  ' + managersData.length);
    console.log('  🚗 Drivers:         ' + driversData.length);
    console.log('  🧹 Sweepers:        ' + sweepersData.length);
    console.log('  🗺️  Sectors:         ' + sectorsData.length);
    console.log('\n🔑 All accounts use password: password123');
    console.log('   Drivers:  ahmad@binbuzz.com, zia@binbuzz.com, shahid@binbuzz.com ...');
    console.log('   Managers: ali@binbuzz.com, sara@binbuzz.com, tariq@binbuzz.com ...\n');
    process.exit(0);
  } catch (err) {
    console.error('❌ Seed failed:', err.message);
    process.exit(1);
  }
};

seed();
