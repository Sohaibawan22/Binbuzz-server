const express = require('express');
const router = express.Router();
const sweeperController = require('../controllers/sweeperController');

// Sweeper App Signup
router.post('/signup', sweeperController.sweeperSignup);

// Sweeper App Login
router.post('/login', sweeperController.sweeperLogin);

// Forgot Password (keeping simplified logic in route or move if needed)
router.post('/forgot-password', async (req, res) => {
  try {
    const { email } = req.body;
    console.log(`[Forgot Password] Reset requested for: ${email}`);
    res.json({
      success: true,
      message: 'If this email exists, a reset link has been sent.',
    });
  } catch (err) {
    res.status(500).json({ message: 'Error requesting password reset.', error: err.message });
  }
});

module.exports = router;

module.exports = router;
