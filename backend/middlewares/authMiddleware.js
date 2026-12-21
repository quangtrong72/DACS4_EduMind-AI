const jwt = require('jsonwebtoken');
const { getJwtSecret } = require('../config/secrets');
const { pool } = require('../config/db');

const unauthorized = (res, message = 'Vui lòng đăng nhập để tiếp tục.') => res.status(401).json({
  success: false,
  message,
  code: 'UNAUTHORIZED',
});

const authenticate = async (req, res, next, required) => {
  const authorization = req.get('authorization');
  if (!authorization) {
    if (!required) return next();
    return unauthorized(res);
  }

  const match = /^Bearer\s+([^\s]+)$/i.exec(authorization);
  if (!match) return unauthorized(res, 'Token xác thực không hợp lệ.');

  try {
    const payload = jwt.verify(match[1], getJwtSecret(), { algorithms: ['HS256'] });
    const id = Number(payload.id);
    if (!Number.isSafeInteger(id) || id < 1) {
      return unauthorized(res, 'Token xác thực không hợp lệ.');
    }

    // Kiểm tra trạng thái tài khoản trực tiếp từ DB (chặn nếu status = 'locked' / không active)
    const userCheck = await pool.query('SELECT id, role, status FROM users WHERE id = $1', [id]);
    if (!userCheck.rows.length) {
      if (!required) return next();
      return unauthorized(res, 'Tài khoản không tồn tại hoặc đã bị xóa.');
    }

    const dbUser = userCheck.rows[0];
    if (dbUser.status && dbUser.status !== 'active') {
      return res.status(403).json({
        success: false,
        message: 'Tài khoản của bạn đã bị khóa (locked) hoặc ngừng hoạt động. Vui lòng liên hệ quản trị viên.',
        code: 'ACCOUNT_LOCKED',
      });
    }

    req.user = {
      id,
      email: typeof payload.email === 'string' ? payload.email : undefined,
      name: typeof payload.name === 'string' ? payload.name : undefined,
      role: dbUser.role || 'student',
      status: dbUser.status || 'active',
    };
    return next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
      return unauthorized(res, 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.');
    }
    return next(error);
  }
};

const requireAuth = (req, res, next) => authenticate(req, res, next, true);
const optionalAuth = (req, res, next) => authenticate(req, res, next, false);

const requireAdmin = async (req, res, next) => {
  if (!req.user || !req.user.id) {
    return unauthorized(res, 'Vui lòng đăng nhập với quyền quản trị viên.');
  }

  try {
    const result = await pool.query(
      'SELECT id, role, status FROM users WHERE id = $1',
      [req.user.id]
    );

    if (!result.rows.length) {
      return unauthorized(res, 'Tài khoản không tồn tại hoặc đã bị xóa.');
    }

    const dbUser = result.rows[0];
    if (dbUser.status !== 'active') {
      return res.status(403).json({
        success: false,
        message: 'Tài khoản của bạn đã bị khóa hoặc ngừng hoạt động.',
        code: 'ACCOUNT_LOCKED',
      });
    }

    if (dbUser.role !== 'admin') {
      return res.status(403).json({
        success: false,
        message: 'Truy cập bị từ chối: Yêu cầu quyền Quản trị viên (Admin).',
        code: 'FORBIDDEN',
      });
    }

    req.user.role = dbUser.role;
    req.user.status = dbUser.status;
    return next();
  } catch (error) {
    return next(error);
  }
};

module.exports = { requireAuth, optionalAuth, requireAdmin };
