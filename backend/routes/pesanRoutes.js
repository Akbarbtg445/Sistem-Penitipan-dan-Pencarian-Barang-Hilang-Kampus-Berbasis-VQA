const express = require('express');
const router = express.Router();
const pesanController = require('../controllers/pesanController');

router.get('/', pesanController.ambilPesan);
router.post('/', pesanController.kirimPesan);

module.exports = router;