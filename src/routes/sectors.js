const express = require('express');
const adminController = require('../controllers/adminController');

const router = express.Router();

router.get('/', adminController.getAllSectors);
router.get('/:id', adminController.getSectorById);
router.post('/', adminController.createSector);
router.patch('/:id', adminController.updateSector);
router.delete('/:id', adminController.deleteSector);

module.exports = router;

module.exports = router;
