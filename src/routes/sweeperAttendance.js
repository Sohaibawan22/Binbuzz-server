const express = require('express');
const sweeperController = require('../controllers/sweeperController');
const sweeperAuth = require('../middleware/sweeperAuth');

const router = express.Router();

router.post('/check-location', sweeperAuth, sweeperController.checkAttendanceLocation);
router.post('/verify-face', sweeperAuth, sweeperController.verifyFace);
router.post('/mark', sweeperAuth, sweeperController.markAttendance);
router.get('/today/:sweeperId', sweeperAuth, sweeperController.getTodayAttendance);

module.exports = router;

module.exports = router;
