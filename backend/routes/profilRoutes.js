const express = require('express');
const router = express.Router();
const profilController = require('../controllers/profilController');

router.get('/', profilController.ambilProfil);
router.put('/', profilController.simpanProfil);

module.exports = router;