const express = require('express');
const adminController = require('../controllers/adminController');
const { requireAuth, requireDriver } = require('../middleware/auth');

const router = express.Router();

// ⚠️ /driver/me MUST come before /driver/:id — otherwise Express treats "me" as :id
router.get('/driver/me', requireDriver, adminController.getMyDriverBins);
router.get('/driver/:id', requireAuth, adminController.getDriverBins);
router.get('/sector/:name', requireAuth, adminController.getBinsBySector);
// ⚠️ /urgent/me MUST come before /urgent/all for the same reason
router.get('/urgent/me', requireDriver, adminController.getMyUrgentBins);
router.get('/urgent/all', requireAuth, adminController.getUrgentBins);
// Keep list endpoint public so web admin dashboards can render live DB bins
// even when auth token is not present in this client.
router.get('/', adminController.getAllBins);
router.post('/', adminController.createBin);

// Single bin detail + actions
router.get('/:id', adminController.getBinById);
router.patch('/:id/mark-cleaned', adminController.markBinCleaned);
router.post('/:id/send-alert', adminController.sendBinAlert);
router.patch('/:id', adminController.updateBin);

module.exports = router;
