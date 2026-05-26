const express = require('express');
const sweeperController = require('../controllers/sweeperController');
const sweeperAuth = require('../middleware/sweeperAuth');

const router = express.Router();

router.get('/manager/:zonalManagerId', sweeperController.getManagerAlerts);
router.get('/sweeper/:sweeperId', sweeperAuth, sweeperController.getSweeperAlerts);
router.post('/resolve', sweeperController.resolveAlert);

module.exports = router;

module.exports = router;
