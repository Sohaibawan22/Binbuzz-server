const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');

// GET pending sweepers (SweeperUser model)
router.get('/pending-sweepers', adminController.getPendingSweepersAdmin);

// GET all sweepers (SweeperUser model)
router.get('/all-sweepers', adminController.getAllSweepersAdmin);

// Approve sweeper
router.post('/approve-sweeper', adminController.approveSweeperAdmin);

// Reject sweeper
router.post('/reject-sweeper', adminController.rejectSweeperAdmin);

// GET sweeper sectors
router.get('/sweeper-sectors', adminController.getSweeperSectors);

// Create sweeper sector
router.post('/create-sweeper-sector', adminController.createSweeperSector);

module.exports = router;

module.exports = router;
