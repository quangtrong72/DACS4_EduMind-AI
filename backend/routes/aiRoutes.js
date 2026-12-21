const express = require('express');
const router = express.Router();
const {
  handleExplain,
  handleExplainStream,
  handleSolveExercise,
  handleSolveExerciseStream,
  handleGetSolverHistory,
  handleDeleteSolverHistory,
  handleCreateStudyPlan,
  handleCreateManualPlan,
  handleAddPlanTask,
  handleUpdatePlanDeadline,
  handleGetStudyPlans,
  handleUpdatePlanTask,
  handleDeleteStudyPlan,
} = require('../controllers/aiController');
const { optionalAuth, requireAuth } = require('../middlewares/authMiddleware');
const { aiRateLimiter } = require('../middlewares/rateLimitMiddleware');

// Giải thích kiến thức theo mức độ (non-stream & SSE stream)
router.post('/explain', optionalAuth, aiRateLimiter, handleExplain);
router.post('/explain/stream', optionalAuth, aiRateLimiter, handleExplainStream);

// Hỗ trợ giải bài tập từng bước & Lịch sử giải bài (non-stream & SSE stream)
router.post('/solve-exercise', optionalAuth, aiRateLimiter, handleSolveExercise);
router.post('/solve-exercise/stream', optionalAuth, aiRateLimiter, handleSolveExerciseStream);
router.get('/solver-history', requireAuth, handleGetSolverHistory);
router.delete('/solver-history/:id', requireAuth, handleDeleteSolverHistory);

// Kế hoạch học tập (AI & Thủ công kèm Deadline)
router.post('/study-plan', requireAuth, aiRateLimiter, handleCreateStudyPlan);
router.post('/study-plans/manual', requireAuth, handleCreateManualPlan);
router.get('/study-plans', requireAuth, handleGetStudyPlans);
router.post('/study-plans/:id/tasks', requireAuth, handleAddPlanTask);
router.patch('/study-plans/:id/deadline', requireAuth, handleUpdatePlanDeadline);
router.patch('/study-plans/:id/tasks/:dayIndex/:taskIndex', requireAuth, handleUpdatePlanTask);
router.delete('/study-plans/:id', requireAuth, handleDeleteStudyPlan);

module.exports = router;
