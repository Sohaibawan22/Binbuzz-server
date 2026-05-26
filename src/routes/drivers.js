const express = require('express');
const router = express.Router();
const driverController = require('../controllers/driverController');

// Get all drivers (except pending)
router.get('/', driverController.getDrivers);

// Get pending drivers
router.get('/pending', driverController.getPendingDrivers);

// Approve driver
router.patch('/:id/approve', driverController.approveDriver);

// Duty status toggle
router.patch('/:id/duty', driverController.updateDutyStatus);

// Fetch driver history logs
router.get('/:id/history', driverController.getDriverHistory);

// Create driver
router.post('/', driverController.createDriver);

// Update driver details
router.patch('/:id', driverController.updateDriver);

// Delete driver
router.delete('/:id', driverController.deleteDriver);

module.exports = router;

module.exports = router;

