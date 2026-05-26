const express = require('express');
const sweeperController = require('../controllers/sweeperController');
const sweeperAuth = require('../middleware/sweeperAuth');
const zonalManagerAuth = require('../middleware/zonalManagerAuth');

const router = express.Router();

router.get('/duty-locations/:sweeperId', sweeperAuth, sweeperController.getDutyLocations);
router.post('/assign-duty', zonalManagerAuth, sweeperController.assignDuty);

module.exports = router;

module.exports = router;

module.exports = router;
