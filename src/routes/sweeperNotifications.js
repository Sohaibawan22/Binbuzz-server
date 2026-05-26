const express = require('express');
const sweeperController = require('../controllers/sweeperController');
const sweeperAuth = require('../middleware/sweeperAuth');

const router = express.Router();

router.get('/:sweeperId', sweeperAuth, sweeperController.getNotifications);
router.post('/mark-read', sweeperAuth, sweeperController.markNotificationsRead);
router.post('/clear-all', sweeperAuth, sweeperController.clearAllNotifications);

module.exports = router;
