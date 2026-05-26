
/**
 * DIAGNOSTIC SCRIPT — Run with: node src/diagnose.js
 * Shows counts and samples of all key collections in MongoDB.
 */
require('dotenv').config();
const mongoose = require('mongoose');
const dns = require('dns');
dns.setServers(['8.8.8.8', '1.1.1.1']);

const MONGO_URI = process.env.MONGO_URI;
if (!MONGO_URI) { console.error('❌ MONGO_URI not found in .env'); process.exit(1); }

// ── Models ──────────────────────────────────────────────────────────────────
const Driver   = require('./models/Driver');
const Sweeper  = require('./models/Sweeper');
const SweeperUser = require('./models/SweeperUser');
const Bin      = require('./models/Bin');
const Sector   = require('./models/Sector');
const ZonalManager = require('./models/ZonalManager');

async function diagnose() {
  console.log('\n🔌 Connecting to MongoDB...');
  await mongoose.connect(MONGO_URI);
  console.log('✅ Connected!\n');

  // ── DRIVERS ──────────────────────────────────────────────────────────────
  const totalDrivers   = await Driver.countDocuments();
  const pendingDrivers = await Driver.countDocuments({ status: 'pending' });
  const activeDrivers  = await Driver.countDocuments({ status: { $ne: 'pending' } });
  console.log('─── DRIVERS ─────────────────────────────');
  console.log(`  Total:   ${totalDrivers}`);
  console.log(`  Pending: ${pendingDrivers}  ← these are HIDDEN from /api/drivers`);
  console.log(`  Active:  ${activeDrivers}   ← these are SHOWN  on /api/drivers`);
  if (totalDrivers > 0) {
    const sample = await Driver.find().limit(3).select('name email status sector');
    console.log('  Samples:', JSON.stringify(sample, null, 2));
  }

  // ── BINS ─────────────────────────────────────────────────────────────────
  const totalBins = await Bin.countDocuments();
  console.log('\n─── BINS ────────────────────────────────');
  console.log(`  Total: ${totalBins}`);
  if (totalBins > 0) {
    const sample = await Bin.find().limit(3).select('binId sector level status');
    console.log('  Samples:', JSON.stringify(sample, null, 2));
  }

  // ── SWEEPERS (old model) ─────────────────────────────────────────────────
  const totalSweepers = await Sweeper.countDocuments();
  const pendingSweepers = await Sweeper.countDocuments({ status: 'pending' });
  console.log('\n─── SWEEPERS (old Sweeper model) ────────');
  console.log(`  Total:   ${totalSweepers}`);
  console.log(`  Pending: ${pendingSweepers}`);

  // ── SWEEPER USERS (new model) ─────────────────────────────────────────────
  const totalSweeperUsers = await SweeperUser.countDocuments();
  const pendingSweeperUsers = await SweeperUser.countDocuments({ status: 'pending' });
  console.log('\n─── SWEEPER USERS (new SweeperUser model) ');
  console.log(`  Total:   ${totalSweeperUsers}`);
  console.log(`  Pending: ${pendingSweeperUsers}`);
  if (totalSweeperUsers > 0) {
    const sample = await SweeperUser.find().limit(3).select('name email status');
    console.log('  Samples:', JSON.stringify(sample, null, 2));
  }

  // ── SECTORS ───────────────────────────────────────────────────────────────
  const totalSectors = await Sector.countDocuments();
  console.log('\n─── SECTORS ─────────────────────────────');
  console.log(`  Total: ${totalSectors}`);
  if (totalSectors > 0) {
    const sample = await Sector.find().limit(5).select('name');
    console.log('  Samples:', JSON.stringify(sample, null, 2));
  }

  // ── ZONAL MANAGERS ────────────────────────────────────────────────────────
  const totalManagers = await ZonalManager.countDocuments();
  console.log('\n─── ZONAL MANAGERS ──────────────────────');
  console.log(`  Total: ${totalManagers}`);

  console.log('\n════════════════════════════════════════');
  console.log('📋 DIAGNOSIS SUMMARY:');
  if (totalDrivers === 0) {
    console.log('  ⚠️  NO DRIVERS in database at all — need to seed/add drivers.');
  } else if (activeDrivers === 0 && pendingDrivers > 0) {
    console.log(`  ⚠️  All ${pendingDrivers} drivers are PENDING status.`);
    console.log('     /api/drivers hides pending drivers by design.');
    console.log('     → Approve drivers via /api/drivers/:id/approve');
    console.log('       OR run the seed script, OR change their status.');
  } else {
    console.log(`  ✅ ${activeDrivers} active drivers should appear on /api/drivers`);
  }
  if (totalBins === 0) {
    console.log('  ⚠️  NO BINS in database — run the seed script to add test data.');
  }
  if (totalSweepers === 0 && totalSweeperUsers === 0) {
    console.log('  ⚠️  NO SWEEPERS in database.');
  }
  console.log('════════════════════════════════════════\n');

  await mongoose.disconnect();
}

diagnose().catch(err => {
  console.error('❌ Diagnosis failed:', err.message);
  process.exit(1);
});
