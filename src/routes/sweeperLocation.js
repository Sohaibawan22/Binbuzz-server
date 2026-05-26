const express = require('express');
const sweeperController = require('../controllers/sweeperController');
const sweeperAuth = require('../middleware/sweeperAuth');

const router = express.Router();

router.post('/update', sweeperAuth, sweeperController.updateLocation);

module.exports = router;

module.exports = router;
