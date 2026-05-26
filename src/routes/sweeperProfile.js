const express = require('express');
const sweeperController = require('../controllers/sweeperController');
const sweeperAuth = require('../middleware/sweeperAuth');

const router = express.Router();

router.get('/profile/:sweeperId', sweeperAuth, sweeperController.getProfile);
router.put('/enroll-face', sweeperAuth, sweeperController.enrollFace);

module.exports = router;

module.exports = router;
