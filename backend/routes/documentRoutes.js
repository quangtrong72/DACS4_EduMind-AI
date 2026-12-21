const express = require('express');
const router = express.Router();
const {
  upload,
  uploadDocument,
  getDocumentsBySubject,
  summarizeDocument,
  summarizeDocumentStream,
  getDocumentSummaries,
  getSubjectSummaries,
  deleteDocumentSummary,
  chatWithDocument,
  chatWithDocumentStream,
  getChatHistory,
  generateQuizFromDocument,
  generateEssayQuizFromDocument,
  submitEssayQuiz,
  generateFlashcardsFromDocument,
  getFlashcardSets,
  createFlashcardSet,
  deleteFlashcardSet,
  deleteDocument,
} = require('../controllers/documentController');
const { createQuizAttempt } = require('../controllers/quizAttemptController');
const { requireAuth } = require('../middlewares/authMiddleware');
const { aiRateLimiter } = require('../middlewares/rateLimitMiddleware');

// Upload tài liệu mới
router.post('/upload', requireAuth, upload.single('file'), uploadDocument);

// Lấy danh sách tài liệu & tóm tắt của một môn học
router.get('/subject/:subjectId', requireAuth, getDocumentsBySubject);
router.get('/subject/:subjectId/summaries', requireAuth, getSubjectSummaries);
router.delete('/summaries/:summaryId', requireAuth, deleteDocumentSummary);

// Quản lý bộ thẻ Flashcard đã lưu (CRUD theo user / môn học)
router.get('/flashcards', requireAuth, getFlashcardSets);
router.post('/flashcards', requireAuth, createFlashcardSet);
router.get('/flashcards/subject/:subjectId', requireAuth, getFlashcardSets);
router.delete('/flashcards/:setId', requireAuth, deleteFlashcardSet);

// Tóm tắt tài liệu bằng Ollama local (non-stream & SSE stream)
router.post('/:id/summarize', requireAuth, aiRateLimiter, summarizeDocument);
router.post('/:id/summarize/stream', requireAuth, aiRateLimiter, summarizeDocumentStream);
router.get('/:id/summaries', requireAuth, getDocumentSummaries);

// Đặt câu hỏi theo ngữ cảnh tài liệu (non-stream & SSE stream)
router.post('/:id/chat', requireAuth, aiRateLimiter, chatWithDocument);
router.post('/:id/chat/stream', requireAuth, aiRateLimiter, chatWithDocumentStream);

// Lấy lịch sử hỏi đáp của tài liệu
router.get('/:id/history', requireAuth, getChatHistory);

// Sinh bài trắc nghiệm & tự luận từ tài liệu
router.post('/:id/quiz', requireAuth, aiRateLimiter, generateQuizFromDocument);
router.post('/:id/quiz-attempts', requireAuth, createQuizAttempt);
router.post('/:id/essay-quiz', requireAuth, aiRateLimiter, generateEssayQuizFromDocument);
router.post('/:id/essay-quiz/:quizId/submit', requireAuth, aiRateLimiter, submitEssayQuiz);

// Sinh thẻ ghi nhớ (Flashcards) từ tài liệu và tự lưu vào flashcard_sets
router.post('/:id/flashcards', requireAuth, aiRateLimiter, generateFlashcardsFromDocument);

// Xóa tài liệu
router.delete('/:id', requireAuth, deleteDocument);

module.exports = router;
