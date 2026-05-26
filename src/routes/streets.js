const express = require('express');
const streetController = require('../controllers/streetController');
const zonalManagerAuth = require('../middleware/zonalManagerAuth');

const router = express.Router();

router.use(zonalManagerAuth);

router.get('/', streetController.getStreets);
router.get('/sector/:sectorId', streetController.getStreetsBySector);
router.get('/:id', streetController.getStreetById);
router.post('/', streetController.createStreet);
router.patch('/:id', streetController.updateStreet);
router.delete('/:id', streetController.deleteStreet);

module.exports = router;
