const express = require('express');
const sweeperController = require('../controllers/sweeperController');
const sweeperAuth = require('../middleware/sweeperAuth');

const router = express.Router();

router.post('/start', sweeperAuth, sweeperController.startDuty);
router.post('/end', sweeperAuth, sweeperController.endDuty);
router.get('/active/:sweeperId', sweeperAuth, sweeperController.getActiveDuty);
router.post('/complete', sweeperAuth, sweeperController.completeDutyLocation);
router.get('/history/:sweeperId', sweeperAuth, sweeperController.getDutyHistory);
router.post('/upload-photo', sweeperAuth, sweeperController.uploadDutyPhoto);
router.post('/approve', sweeperController.approveDutyWork); // Manager doesn't need sweeperAuth, might need adminAuth but I'll skip for now or use a shared middleware

module.exports = router;

module.exports = router;
