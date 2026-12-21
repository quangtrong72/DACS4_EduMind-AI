const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool } = require('../config/db');
const { getJwtSecret } = require('../config/secrets');

const RESET_TOKEN_TTL_MINUTES = 15;
const hashResetToken = (token) => crypto.createHash('sha256').update(String(token).trim().toUpperCase()).digest('hex');
const generateResetCode = () => crypto.randomBytes(4).toString('hex').toUpperCase();

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
const publicUserFields = 'id, name, email, school, major, target_gpa, avatar, role, status, created_at';
const validText = (value, maxLength) => (
  typeof value === 'string' && value.trim().length > 0 && value.trim().length <= maxLength
);

// Thư mục lưu trữ ảnh đại diện (avatar)
const avatarsDir = path.join(__dirname, '../uploads/avatars');
if (!fs.existsSync(avatarsDir)) {
  fs.mkdirSync(avatarsDir, { recursive: true });
}

const avatarStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, avatarsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase() || '.png';
    cb(null, `avatar-${req.user?.id || 'u'}-${Date.now()}-${Math.round(Math.random() * 1e5)}${ext}`);
  },
});

const avatarUpload = multer({
  storage: avatarStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    const allowedExt = ['.jpg', '.jpeg', '.png', '.webp', '.gif'];
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (allowedExt.includes(ext) && file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      const err = new Error('Chỉ hỗ trợ tải lên file ảnh đại diện (.jpg, .jpeg, .png, .webp, .gif).');
      err.statusCode = 400;
      cb(err);
    }
  },
});

const removeLocalAvatarIfExists = (avatarUrl) => {
  if (!avatarUrl || typeof avatarUrl !== 'string' || !avatarUrl.startsWith('/uploads/avatars/')) return;
  const filename = path.basename(avatarUrl);
  const fullPath = path.join(avatarsDir, filename);
  if (fs.existsSync(fullPath)) {
    try {
      fs.unlinkSync(fullPath);
    } catch (err) {
      console.warn('[Avatar cleanup]:', err.message);
    }
  }
};

const createToken = (user) => jwt.sign(
  { id: user.id, email: user.email, name: user.name, role: user.role || 'student', status: user.status || 'active' },
  getJwtSecret(),
  { expiresIn: JWT_EXPIRES_IN, algorithm: 'HS256' }
);

const register = async (req, res, next) => {
  try {
    const { name, email, password, school, major } = req.body || {};
    if (!validText(name, 150) || typeof email !== 'string' || email.trim().length > 150 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
        typeof password !== 'string' || password.length < 6 || password.length > 128) {
      return res.status(400).json({
        success: false,
        message: 'Họ tên, email hợp lệ và mật khẩu từ 6 đến 128 ký tự là bắt buộc.',
      });
    }
    if ((school !== undefined && typeof school !== 'string') ||
        (major !== undefined && typeof major !== 'string') ||
        (school && school.trim().length > 200) || (major && major.trim().length > 200)) {
      return res.status(400).json({ success: false, message: 'Thông tin trường hoặc chuyên ngành không hợp lệ.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const passwordHash = await bcrypt.hash(password, 12);
    const result = await pool.query(
      `INSERT INTO users (name, email, password_hash, school, major)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${publicUserFields}`,
      [name.trim(), cleanEmail, passwordHash, school?.trim() || 'Đại học Quốc Gia', major?.trim() || 'Công nghệ thông tin']
    );
    const user = result.rows[0];
    return res.status(201).json({ success: true, data: { user, token: createToken(user) } });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ success: false, message: 'Email này đã được đăng ký. Vui lòng đăng nhập.' });
    }
    return next(error);
  }
};

const login = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập email và mật khẩu.' });
    }
    const result = await pool.query(
      `SELECT ${publicUserFields}, password_hash FROM users WHERE email = $1`,
      [email.trim().toLowerCase()]
    );
    const user = result.rows[0];
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      return res.status(401).json({ success: false, message: 'Email hoặc mật khẩu không chính xác.' });
    }
    if (user.status && user.status !== 'active') {
      return res.status(403).json({
        success: false,
        message: user.status === 'locked'
          ? 'Tài khoản của bạn đã bị khóa (locked). Vui lòng liên hệ quản trị viên.'
          : 'Tài khoản của bạn đã bị khóa hoặc ngừng hoạt động. Vui lòng liên hệ quản trị viên.',
        code: 'ACCOUNT_LOCKED',
      });
    }
    delete user.password_hash;
    return res.status(200).json({ success: true, data: { user, token: createToken(user) } });
  } catch (error) {
    return next(error);
  }
};

const getProfile = async (req, res, next) => {
  try {
    const [userResult, statsResult] = await Promise.all([
      pool.query(`SELECT ${publicUserFields} FROM users WHERE id = $1`, [req.user.id]),
      pool.query(
        `SELECT
           (SELECT COUNT(*)::int FROM subjects WHERE user_id = $1) AS "totalSubjects",
           (SELECT COUNT(*)::int FROM documents d JOIN subjects s ON s.id = d.subject_id WHERE s.user_id = $1) AS "totalDocuments",
           (SELECT COUNT(*)::int FROM chat_histories c JOIN subjects s ON s.id = c.subject_id WHERE s.user_id = $1) AS "totalChats",
           (SELECT COUNT(*)::int FROM study_plans WHERE user_id = $1) AS "totalPlans"`,
        [req.user.id]
      ),
    ]);
    if (!userResult.rows.length) {
      return res.status(401).json({ success: false, message: 'Tài khoản không còn tồn tại. Vui lòng đăng nhập lại.' });
    }
    return res.status(200).json({ success: true, data: { ...userResult.rows[0], stats: statsResult.rows[0] } });
  } catch (error) {
    return next(error);
  }
};

const updateProfile = async (req, res, next) => {
  try {
    const { name, school = '', major = '', target_gpa = '', avatar } = req.body || {};
    if (!validText(name, 150) || typeof school !== 'string' || school.trim().length > 200 ||
        typeof major !== 'string' || major.trim().length > 200 ||
        typeof target_gpa !== 'string' || target_gpa.trim().length > 50) {
      return res.status(400).json({ success: false, message: 'Thông tin hồ sơ không hợp lệ.' });
    }
    if (avatar !== undefined && avatar !== null && (typeof avatar !== 'string' || avatar.trim().length > 500)) {
      return res.status(400).json({ success: false, message: 'Đường dẫn ảnh đại diện không hợp lệ.' });
    }

    let query;
    let params;
    if (avatar !== undefined) {
      const existing = await pool.query('SELECT avatar FROM users WHERE id = $1', [req.user.id]);
      const cleanAvatar = avatar && avatar.trim() ? avatar.trim() : null;
      if (existing.rows[0]?.avatar && existing.rows[0].avatar !== cleanAvatar) {
        removeLocalAvatarIfExists(existing.rows[0].avatar);
      }
      query = `UPDATE users SET name = $1, school = $2, major = $3, target_gpa = $4, avatar = $5
               WHERE id = $6 RETURNING ${publicUserFields}`;
      params = [name.trim(), school.trim(), major.trim(), target_gpa.trim(), cleanAvatar, req.user.id];
    } else {
      query = `UPDATE users SET name = $1, school = $2, major = $3, target_gpa = $4
               WHERE id = $5 RETURNING ${publicUserFields}`;
      params = [name.trim(), school.trim(), major.trim(), target_gpa.trim(), req.user.id];
    }

    const result = await pool.query(query, params);
    if (!result.rows.length) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản.' });
    return res.status(200).json({ success: true, data: result.rows[0] });
  } catch (error) {
    return next(error);
  }
};

const uploadAvatar = async (req, res, next) => {
  try {
    if (!req.file) {
      return res.status(400).json({ success: false, message: 'Vui lòng chọn file ảnh để tải lên.' });
    }
    const avatarUrl = `/uploads/avatars/${req.file.filename}`;
    const existing = await pool.query('SELECT avatar FROM users WHERE id = $1', [req.user.id]);
    if (!existing.rows.length) {
      removeLocalAvatarIfExists(avatarUrl);
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản.' });
    }
    if (existing.rows[0].avatar) {
      removeLocalAvatarIfExists(existing.rows[0].avatar);
    }

    const result = await pool.query(
      `UPDATE users SET avatar = $1 WHERE id = $2 RETURNING ${publicUserFields}`,
      [avatarUrl, req.user.id]
    );
    return res.status(200).json({
      success: true,
      message: 'Cập nhật ảnh đại diện thành công!',
      data: result.rows[0],
    });
  } catch (error) {
    if (req.file) removeLocalAvatarIfExists(`/uploads/avatars/${req.file.filename}`);
    return next(error);
  }
};

const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== 'string' || !currentPassword ||
        typeof newPassword !== 'string' || newPassword.length < 6 || newPassword.length > 128) {
      return res.status(400).json({
        success: false,
        message: 'Vui lòng nhập mật khẩu hiện tại và mật khẩu mới từ 6 đến 128 ký tự.',
      });
    }
    const result = await pool.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
    if (!result.rows.length) return res.status(404).json({ success: false, message: 'Không tìm thấy tài khoản.' });
    if (!(await bcrypt.compare(currentPassword, result.rows[0].password_hash))) {
      return res.status(400).json({ success: false, message: 'Mật khẩu hiện tại không chính xác.' });
    }
    const passwordHash = await bcrypt.hash(newPassword, 12);
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [passwordHash, req.user.id]);
    return res.status(200).json({ success: true, message: 'Đổi mật khẩu thành công.' });
  } catch (error) {
    return next(error);
  }
};

/**
 * Quên mật khẩu: sinh mã đặt lại có hiệu lực 15 phút (hỗ trợ chế độ local dev hiển thị mã để demo)
 * POST /api/auth/forgot-password
 */
const forgotPassword = async (req, res, next) => {
  try {
    const { email } = req.body || {};
    if (typeof email !== 'string' || !email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return res.status(400).json({
        success: false,
        message: 'Vui lòng nhập địa chỉ email hợp lệ.',
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    const userRes = await pool.query(
      'SELECT id, name, email, status FROM users WHERE email = $1',
      [cleanEmail]
    );

    if (!userRes.rows.length) {
      return res.status(404).json({
        success: false,
        message: 'Không tìm thấy tài khoản nào đăng ký với email này.',
      });
    }

    const user = userRes.rows[0];
    if (user.status && user.status !== 'active') {
      return res.status(403).json({
        success: false,
        message: 'Tài khoản này đang bị khóa. Vui lòng liên hệ Quản trị viên để được hỗ trợ.',
      });
    }

    // Vô hiệu hóa các mã cũ chưa dùng của user này
    await pool.query(
      'UPDATE password_reset_tokens SET used = TRUE WHERE user_id = $1 AND used = FALSE',
      [user.id]
    );

    const resetCode = generateResetCode();
    const tokenHash = hashResetToken(resetCode);

    await pool.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
       VALUES ($1, $2, NOW() + ($3 || ' minutes')::interval)`,
      [user.id, tokenHash, String(RESET_TOKEN_TTL_MINUTES)]
    );

    console.log(
      `[Password Reset] Email: ${user.email} | Code: ${resetCode} | Hiệu lực: ${RESET_TOKEN_TTL_MINUTES} phút`
    );

    const isDevMode = process.env.NODE_ENV !== 'production';

    return res.status(200).json({
      success: true,
      message: isDevMode
        ? `Đã tạo mã đặt lại mật khẩu (hiệu lực ${RESET_TOKEN_TTL_MINUTES} phút). Ở chế độ Local Dev, mã được hiển thị trực tiếp bên dưới và trong console server.`
        : `Đã tạo mã đặt lại mật khẩu có hiệu lực ${RESET_TOKEN_TTL_MINUTES} phút. Vui lòng kiểm tra thông báo hoặc liên hệ quản trị viên.`,
      data: {
        email: user.email,
        expires_in_minutes: RESET_TOKEN_TTL_MINUTES,
        ...(isDevMode ? { dev_reset_code: resetCode } : {}),
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Đặt lại mật khẩu bằng mã reset token còn hiệu lực
 * POST /api/auth/reset-password
 */
const resetPassword = async (req, res, next) => {
  try {
    const { email, token, code, newPassword } = req.body || {};
    const rawCode = typeof token === 'string' && token.trim() ? token.trim() : typeof code === 'string' ? code.trim() : '';

    if (typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập email tài khoản.' });
    }
    if (!rawCode) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập mã xác nhận đặt lại mật khẩu.' });
    }
    if (typeof newPassword !== 'string' || newPassword.length < 6 || newPassword.length > 128) {
      return res.status(400).json({
        success: false,
        message: 'Mật khẩu mới phải có độ dài từ 6 đến 128 ký tự.',
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    const userRes = await pool.query('SELECT id, status FROM users WHERE email = $1', [cleanEmail]);
    if (!userRes.rows.length) {
      return res.status(400).json({ success: false, message: 'Email hoặc mã xác nhận không hợp lệ.' });
    }

    const user = userRes.rows[0];
    if (user.status && user.status !== 'active') {
      return res.status(403).json({
        success: false,
        message: 'Tài khoản đang bị khóa, không thể đặt lại mật khẩu.',
      });
    }

    const tokenHash = hashResetToken(rawCode);
    const tokenRes = await pool.query(
      `SELECT id FROM password_reset_tokens
       WHERE user_id = $1 AND token_hash = $2 AND used = FALSE AND expires_at > NOW()
       ORDER BY created_at DESC
       LIMIT 1`,
      [user.id, tokenHash]
    );

    if (!tokenRes.rows.length) {
      return res.status(400).json({
        success: false,
        message: 'Mã đặt lại mật khẩu không đúng, đã được sử dụng hoặc đã hết hạn (15 phút).',
      });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await pool.query('UPDATE users SET password_hash = $1 WHERE id = $2', [passwordHash, user.id]);
    await pool.query(
      'UPDATE password_reset_tokens SET used = TRUE, used_at = NOW() WHERE user_id = $1 AND used = FALSE',
      [user.id]
    );

    return res.status(200).json({
      success: true,
      message: 'Đặt lại mật khẩu thành công! Bạn có thể đăng nhập bằng mật khẩu mới ngay bây giờ.',
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  avatarUpload,
  register,
  login,
  forgotPassword,
  resetPassword,
  getProfile,
  updateProfile,
  uploadAvatar,
  changePassword,
};
