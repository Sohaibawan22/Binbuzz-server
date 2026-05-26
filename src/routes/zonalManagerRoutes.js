const express = require('express');
const router = express.Router();
const zonalManagerController = require('../controllers/zonalManagerController');
const driverController = require('../controllers/driverController');

// ─────────────────────────────────────────────
// SIGNUP  –  registers a new Zonal Manager or Driver
// ─────────────────────────────────────────────
router.post('/signup', (req, res) => {
  const { role } = req.body;
  if (role === 'driver') {
    return driverController.signup(req, res);
  } else {
    return zonalManagerController.signup(req, res);
  }
});

// ─────────────────────────────────────────────
// LOGIN  –  only approved users can log in
// ─────────────────────────────────────────────
router.post('/login', zonalManagerController.login);

// ─────────────────────────────────────────────
// GET ME  (Protected)
// ─────────────────────────────────────────────
router.get('/me', zonalManagerController.getMe);

// ─────────────────────────────────────────────
// CHECK STATUS  –  poll endpoint for pending users
// ─────────────────────────────────────────────
router.post('/check-status', zonalManagerController.checkStatus);

// ─────────────────────────────────────────────
// GET ALL PENDING MANAGERS  (Admin use)
// ─────────────────────────────────────────────
router.get('/pending-managers', zonalManagerController.getPendingManagers);

// ─────────────────────────────────────────────
// GET ALL APPROVED MANAGERS  (Admin use)
// ─────────────────────────────────────────────
router.get('/managers', zonalManagerController.getAllManagers);

// ─────────────────────────────────────────────
// APPROVE MANAGER  (Admin use)
// ─────────────────────────────────────────────
router.patch('/approve/:id', zonalManagerController.approveManager);

// ─────────────────────────────────────────────
// REJECT MANAGER  (Admin use)
// ─────────────────────────────────────────────
router.patch('/reject/:id', zonalManagerController.rejectManager);

// Performance & Logs
router.get('/performance/:id', zonalManagerController.getPerformance);
router.get('/sweeper/:id/duty-history', require('../controllers/sweeperController').getDutyHistory);

// DELETE MANAGER (Admin use)
router.delete('/:id', zonalManagerController.deleteManager);

module.exports = router;

module.exports = router;
