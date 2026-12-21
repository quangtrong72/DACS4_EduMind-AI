const express = require('express');
const router = express.Router();
const {
  libraryUpload,
  listPublicResources,
  listMyResources,
  uploadSharedResource,
  downloadSharedResource,
  saveResourceToSubject,
  summarizeSharedResource,
  deleteSharedResource,
} = require('../controllers/libraryController');
const { requireAuth, optionalAuth } = require('../middlewares/authMiddleware');
const { aiRateLimiter } = require('../middlewares/rateLimitMiddleware');

// Danh sách tài liệu cộng đồng đã duyệt (ai cũng xem được)
router.get('/', optionalAuth, listPublicResources);

// Danh sách tài liệu do chính tôi đã gửi (kèm trạng thái chờ duyệt / đã duyệt / từ chối)
router.get('/mine', requireAuth, listMyResources);

// Chia sẻ tài liệu / đề thi mới
router.post('/', requireAuth, libraryUpload.single('file'), uploadSharedResource);

// Tải file gốc về máy
router.get('/:id/download', optionalAuth, downloadSharedResource);

// Lưu tài liệu cộng đồng vào 1 môn học cá nhân để dùng AI Chat / Quiz
router.post('/:id/save-to-subject', requireAuth, saveResourceToSubject);

// Tóm tắt nhanh tài liệu cộng đồng bằng AI
router.post('/:id/summarize', requireAuth, aiRateLimiter, summarizeSharedResource);

// Xóa tài liệu (chủ sở hữu hoặc Admin)
router.delete('/:id', requireAuth, deleteSharedResource);

module.exports = router;
