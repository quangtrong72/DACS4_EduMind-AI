const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const buildRateLimitHandler = (defaultMessage) => (req, res, _next, options) => {
  const retryAfterSeconds = Math.max(
    1,
    Math.ceil((options.windowMs || 60000) / 1000)
  );
  return res.status(options.statusCode || 429).json({
    success: false,
    code: 'RATE_LIMIT_EXCEEDED',
    message: defaultMessage,
    retry_after_seconds: retryAfterSeconds,
  });
};

/**
 * Giới hạn chống brute-force cho nhóm API xác thực (đăng nhập, đăng ký, quên/đặt lại mật khẩu)
 * Mặc định: tối đa 15 yêu cầu / 1 phút theo IP
 */
const authRateLimiter = rateLimit({
  windowMs: Number(process.env.AUTH_RATE_LIMIT_WINDOW_MS) || 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX) || 15,
  standardHeaders: true,
  legacyHeaders: false,
  handler: buildRateLimitHandler(
    'Bạn đã gửi quá nhiều yêu cầu xác thực. Vui lòng chờ 1 phút rồi thử lại để bảo vệ tài khoản.'
  ),
});

/**
 * Giới hạn cho nhóm API AI nặng (Chat AI, Tóm tắt, Tạo Quiz, Tự luận, Flashcard, Giải bài tập, Lộ trình AI)
 * Tránh spam gây quá tải CPU / treo Ollama local.
 * Mặc định: tối đa 10 yêu cầu / 1 phút theo user hoặc IP
 */
const aiRateLimiter = rateLimit({
  windowMs: Number(process.env.AI_RATE_LIMIT_WINDOW_MS) || 60 * 1000,
  max: Number(process.env.AI_RATE_LIMIT_MAX) || 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    if (req.user?.id) {
      return `user:${req.user.id}`;
    }
    return ipKeyGenerator(req.ip || req.socket?.remoteAddress || '127.0.0.1');
  },
  handler: buildRateLimitHandler(
    'Bạn đang gửi yêu cầu AI quá nhanh (vượt giới hạn 10 lượt/phút). Vui lòng chờ khoảng 1 phút để hệ thống AI xử lý ổn định.'
  ),
});

module.exports = {
  authRateLimiter,
  aiRateLimiter,
};
