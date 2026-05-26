const express = require('express');
const router = express.Router();
const sweeperController = require('../controllers/sweeperController');

// Get all sweepers (except pending)
router.get('/', sweeperController.getSweepers);

// Get pending sweepers
router.get('/pending', sweeperController.getPendingSweepers);

// Approve sweeper
router.patch('/:id/approve', sweeperController.approveSweeper);

// Create sweeper
router.post('/', sweeperController.createSweeper);

// Update sweeper details
router.patch('/:id', sweeperController.updateSweeper);

// Delete sweeper
router.delete('/:id', sweeperController.deleteSweeper);

module.exports = router;

module.exports = router;

