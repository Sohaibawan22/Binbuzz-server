const express = require('express');
const router = express.Router();

const sweeperAuthRouter = require('./sweeperAuth');
const sweeperAttendanceRouter = require('./sweeperAttendance');
const sweeperDutyRouter = require('./sweeperDuty');
const sweeperLocationRouter = require('./sweeperLocation');
const sweeperMapRouter = require('./sweeperMap');
const sweeperNotificationsRouter = require('./sweeperNotifications');
const sweeperAlertsRouter = require('./sweeperAlerts');
const sweeperAdminRouter = require('./sweeperAdmin');
const sweeperProfileRouter = require('./sweeperProfile');

router.use('/sweeper-auth', sweeperAuthRouter);
router.use('/attendance', sweeperAttendanceRouter);
router.use('/duty', sweeperDutyRouter);
router.use('/location', sweeperLocationRouter);
router.use('/sweeper', sweeperMapRouter);
router.use('/manager', sweeperMapRouter); // Preserving legacy mapping
router.use('/notifications', sweeperNotificationsRouter);
router.use('/alerts', sweeperAlertsRouter);
router.use('/admin', sweeperAdminRouter);
router.use('/sweeper', sweeperProfileRouter);

module.exports = router;
