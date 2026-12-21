const express = require('express');
const router = express.Router();

const { requireAuth } = require('../middlewares/authMiddleware');
const notificationController = require('../controllers/notificationController');

// Áp dụng xác thực cho các route thông báo cá nhân
router.use(requireAuth);

router.get('/', notificationController.getMyNotifications);
router.put('/:id/read', notificationController.markAsRead);
router.put('/read-all', notificationController.markAllAsRead);

module.exports = router;
