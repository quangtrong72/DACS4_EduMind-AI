const express = require('express');
const router = express.Router();

const { requireAuth, requireAdmin } = require('../middlewares/authMiddleware');
const adminController = require('../controllers/adminController');
const libraryController = require('../controllers/libraryController');

// Áp dụng bảo vệ xác thực và quyền Admin cho toàn bộ route /api/admin
router.use(requireAuth, requireAdmin);

// ============================================================
// 1. THỐNG KÊ TỔNG QUAN & AI STATUS
// ============================================================
router.get('/overview', adminController.getAdminOverview);
router.get('/stats', adminController.getAdminOverview);
router.get('/ai-health', adminController.getAiStatus);
router.get('/ai-evaluation', adminController.getAiEvaluation);

// ============================================================
// 2. QUẢN LÝ NGƯỜI DÙNG (USERS)
// ============================================================
router.get('/users', adminController.getUsers);
router.get('/users/:id', adminController.getUserDetail);
router.put('/users/:id/role', adminController.updateUserRole);
router.patch('/users/:id/role', adminController.updateUserRole);
router.put('/users/:id/status', adminController.updateUserStatus);
router.patch('/users/:id/status', adminController.updateUserStatus);
router.post('/users/:id/reset-code', adminController.issueUserResetCode);
router.delete('/users/:id', adminController.deleteUser);

// ============================================================
// 3. QUẢN LÝ MÔN HỌC & TÀI LIỆU TOÀN HỆ THỐNG (/content, /subjects, /documents)
// ============================================================
router.get('/content', adminController.getAllContent);
router.delete('/content/subjects/:id', adminController.deleteSubjectByAdmin);
router.delete('/content/documents/:id', adminController.deleteDocumentByAdmin);

router.get('/subjects', adminController.getAllSubjects);
router.delete('/subjects/:id', adminController.deleteSubjectByAdmin);

router.get('/documents', adminController.getAllDocuments);
router.delete('/documents/:id', adminController.deleteDocumentByAdmin);

// ============================================================
// 4. CRUD THÔNG BÁO (NOTIFICATIONS)
// ============================================================
router.get('/notifications', adminController.getNotifications);
router.post('/notifications', adminController.createNotification);
router.get('/notifications/:id', adminController.getNotificationDetail);
router.put('/notifications/:id', adminController.updateNotification);
router.delete('/notifications/:id', adminController.deleteNotification);

// ============================================================
// 5. NHẬT KÝ QUẢN TRỊ (AUDIT LOGS)
// ============================================================
router.get('/audit-logs', adminController.getAuditLogs);

// ============================================================
// 6. KIỂM DUYỆT TÀI LIỆU CỘNG ĐỒNG (COMMUNITY LIBRARY)
// ============================================================
router.get('/library', libraryController.adminListResources);
router.get('/library/:id', libraryController.adminGetResourceDetail);
router.patch('/library/:id/review', libraryController.adminReviewResource);
router.delete('/library/:id', libraryController.deleteSharedResource);

module.exports = router;
