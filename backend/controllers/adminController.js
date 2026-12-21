const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { pool } = require('../config/db');
const { checkAiHealth } = require('../services/aiService');

const VALID_ROLES = ['student', 'admin'];
const VALID_STATUSES = ['active', 'locked', 'blocked', 'inactive'];
const VALID_NOTIFICATION_TYPES = ['info', 'warning', 'success', 'system'];
const RESET_TOKEN_TTL_MINUTES = 15;

/**
 * Helper ghi nhật ký quản trị (Audit Logs) — an toàn, không làm gián đoạn tác vụ chính
 */
const recordAuditLog = async ({ adminId, action, targetType = null, targetId = null, details = {} }) => {
  try {
    await pool.query(
      `INSERT INTO audit_logs (admin_id, action, target_type, target_id, details)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [
        adminId || null,
        String(action),
        targetType ? String(targetType) : null,
        targetId !== null && targetId !== undefined ? String(targetId) : null,
        JSON.stringify(details || {}),
      ]
    );
  } catch (err) {
    console.warn('[AuditLog] Không thể ghi nhật ký:', err.message);
  }
};

// ============================================================
// 1. QUẢN LÝ NGƯỜI DÙNG (USERS)
// ============================================================

/**
 * Lấy danh sách người dùng (hỗ trợ phân trang, tìm kiếm, lọc theo role & status)
 */
const getUsers = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const offset = (page - 1) * limit;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const role = typeof req.query.role === 'string' ? req.query.role.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const conditions = [];
    const values = [];

    if (search) {
      values.push(`%${search}%`);
      conditions.push(`(u.name ILIKE $${values.length} OR u.email ILIKE $${values.length})`);
    }

    if (role && VALID_ROLES.includes(role)) {
      values.push(role);
      conditions.push(`u.role = $${values.length}`);
    }

    if (status && VALID_STATUSES.includes(status)) {
      values.push(status);
      conditions.push(`u.status = $${values.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Đếm tổng số user thỏa điều kiện
    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total FROM users u ${whereClause}`,
      values
    );
    const total = countResult.rows[0]?.total || 0;

    // Lấy danh sách users kèm số lượng môn học, tài liệu, quiz
    const dataValues = [...values, limit, offset];
    const usersResult = await pool.query(
      `SELECT 
         u.id, u.name, u.email, u.school, u.major, u.target_gpa, 
         u.avatar, u.role, u.status, u.created_at,
         (SELECT COUNT(*)::int FROM subjects s WHERE s.user_id = u.id) AS subject_count,
         (SELECT COUNT(*)::int FROM documents d JOIN subjects s ON s.id = d.subject_id WHERE s.user_id = u.id) AS document_count,
         (SELECT COUNT(*)::int FROM quiz_attempts qa WHERE qa.user_id = u.id) AS quiz_attempt_count
       FROM users u
       ${whereClause}
       ORDER BY u.created_at DESC
       LIMIT $${dataValues.length - 1} OFFSET $${dataValues.length}`,
      dataValues
    );

    return res.status(200).json({
      success: true,
      data: {
        users: usersResult.rows,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Xem chi tiết 1 người dùng kèm thống kê
 */
const getUserDetail = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'ID người dùng không hợp lệ.' });
    }

    const [userResult, statsResult, subjectsResult, recentQuizzes] = await Promise.all([
      pool.query(
        `SELECT id, name, email, school, major, target_gpa, avatar, role, status, created_at
         FROM users WHERE id = $1`,
        [id]
      ),
      pool.query(
        `SELECT
           (SELECT COUNT(*)::int FROM subjects WHERE user_id = $1) AS total_subjects,
           (SELECT COUNT(*)::int FROM documents d JOIN subjects s ON s.id = d.subject_id WHERE s.user_id = $1) AS total_documents,
           (SELECT COUNT(*)::int FROM chat_histories c JOIN subjects s ON s.id = c.subject_id WHERE s.user_id = $1) AS total_chats,
           (SELECT COUNT(*)::int FROM quiz_attempts WHERE user_id = $1) AS total_quiz_attempts,
           (SELECT COUNT(*)::int FROM essay_quiz_attempts WHERE user_id = $1) AS total_essay_attempts,
           (SELECT COUNT(*)::int FROM study_plans WHERE user_id = $1) AS total_plans,
           (SELECT COUNT(*)::int FROM notes WHERE user_id = $1) AS total_notes`,
        [id]
      ),
      pool.query(
        `SELECT s.id, s.code, s.name, s.created_at,
           (SELECT COUNT(*)::int FROM documents d WHERE d.subject_id = s.id) AS document_count
         FROM subjects s
         WHERE s.user_id = $1
         ORDER BY s.created_at DESC
         LIMIT 5`,
        [id]
      ),
      pool.query(
        `SELECT qa.id, qa.score, qa.total, qa.created_at,
           d.file_name AS document_name, s.name AS subject_name
         FROM quiz_attempts qa
         JOIN subjects s ON s.id = qa.subject_id
         JOIN documents d ON d.id = qa.document_id
         WHERE qa.user_id = $1
         ORDER BY qa.created_at DESC
         LIMIT 5`,
        [id]
      ),
    ]);

    if (!userResult.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng.' });
    }

    return res.status(200).json({
      success: true,
      data: {
        user: userResult.rows[0],
        stats: statsResult.rows[0],
        recent_subjects: subjectsResult.rows,
        recent_quizzes: recentQuizzes.rows,
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Đổi vai trò (role) của người dùng
 */
const updateUserRole = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { role } = req.body || {};

    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'ID người dùng không hợp lệ.' });
    }

    if (!role || !VALID_ROLES.includes(role)) {
      return res.status(400).json({
        success: false,
        message: `Role không hợp lệ. Chỉ chấp nhận một trong các giá trị: ${VALID_ROLES.join(', ')}`,
      });
    }

    // Không cho phép admin tự hạ quyền của chính mình nếu là admin duy nhất
    if (id === req.user.id && role !== 'admin') {
      const adminCountResult = await pool.query(
        "SELECT COUNT(*)::int AS count FROM users WHERE role = 'admin' AND status = 'active'"
      );
      if (adminCountResult.rows[0].count <= 1) {
        return res.status(400).json({
          success: false,
          message: 'Không thể hạ quyền vì bạn là quản trị viên duy nhất còn hoạt động trong hệ thống.',
        });
      }
    }

    const existingResult = await pool.query('SELECT id, name, email, role FROM users WHERE id = $1', [id]);
    if (!existingResult.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng.' });
    }
    const previousRole = existingResult.rows[0].role;

    const result = await pool.query(
      `UPDATE users SET role = $1 WHERE id = $2 
       RETURNING id, name, email, role, status`,
      [role, id]
    );

    await recordAuditLog({
      adminId: req.user.id,
      action: 'USER_ROLE_UPDATE',
      targetType: 'user',
      targetId: id,
      details: {
        user_name: result.rows[0].name,
        user_email: result.rows[0].email,
        previous_role: previousRole,
        new_role: role,
      },
    });

    return res.status(200).json({
      success: true,
      message: `Đã cập nhật vai trò người dùng thành '${role}'.`,
      data: result.rows[0],
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Khóa hoặc Mở khóa tài khoản người dùng (status: 'active' | 'blocked' | 'inactive')
 */
const updateUserStatus = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { status } = req.body || {};

    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'ID người dùng không hợp lệ.' });
    }

    if (!status || !VALID_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Trạng thái không hợp lệ. Chỉ chấp nhận: ${VALID_STATUSES.join(', ')}`,
      });
    }

    // Admin không thể tự khóa tài khoản của chính mình
    if (id === req.user.id && status !== 'active') {
      return res.status(400).json({
        success: false,
        message: 'Bạn không thể tự khóa hoặc vô hiệu hóa tài khoản của chính mình.',
      });
    }

    const existingResult = await pool.query('SELECT id, name, email, status FROM users WHERE id = $1', [id]);
    if (!existingResult.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng.' });
    }
    const previousStatus = existingResult.rows[0].status;

    const result = await pool.query(
      `UPDATE users SET status = $1 WHERE id = $2 
       RETURNING id, name, email, role, status`,
      [status, id]
    );

    await recordAuditLog({
      adminId: req.user.id,
      action: status === 'active' ? 'USER_UNLOCK' : 'USER_LOCK',
      targetType: 'user',
      targetId: id,
      details: {
        user_name: result.rows[0].name,
        user_email: result.rows[0].email,
        previous_status: previousStatus,
        new_status: status,
      },
    });

    return res.status(200).json({
      success: true,
      message: status === 'active' ? 'Đã mở khóa tài khoản.' : 'Đã khóa tài khoản thành công.',
      data: result.rows[0],
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Xóa người dùng khỏi hệ thống
 */
const deleteUser = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'ID người dùng không hợp lệ.' });
    }

    if (id === req.user.id) {
      return res.status(400).json({
        success: false,
        message: 'Bạn không thể tự xóa tài khoản của chính mình.',
      });
    }

    // Lấy danh sách files của user để dọn dẹp ổ đĩa
    const docsResult = await pool.query(
      `SELECT d.file_path FROM documents d
       JOIN subjects s ON s.id = d.subject_id
       WHERE s.user_id = $1`,
      [id]
    );

    const deleteResult = await pool.query(
      'DELETE FROM users WHERE id = $1 RETURNING id, name, email',
      [id]
    );

    if (!deleteResult.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng.' });
    }

    // Xóa file vật lý liên quan
    for (const doc of docsResult.rows) {
      if (doc.file_path && fs.existsSync(doc.file_path)) {
        try {
          fs.unlinkSync(doc.file_path);
        } catch (err) {
          console.warn('Lỗi khi xóa file vật lý của user:', err.message);
        }
      }
    }

    await recordAuditLog({
      adminId: req.user.id,
      action: 'USER_DELETE',
      targetType: 'user',
      targetId: id,
      details: {
        user_name: deleteResult.rows[0].name,
        user_email: deleteResult.rows[0].email,
      },
    });

    return res.status(200).json({
      success: true,
      message: `Đã xóa người dùng "${deleteResult.rows[0].name}" thành công.`,
      data: deleteResult.rows[0],
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Admin cấp mã đặt lại mật khẩu (hiệu lực 15 phút) cho 1 người dùng
 * POST /api/admin/users/:id/reset-code
 */
const issueUserResetCode = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'ID người dùng không hợp lệ.' });
    }

    const userRes = await pool.query('SELECT id, name, email, status FROM users WHERE id = $1', [id]);
    if (!userRes.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy người dùng.' });
    }
    const targetUser = userRes.rows[0];

    await pool.query(
      'UPDATE password_reset_tokens SET used = TRUE WHERE user_id = $1 AND used = FALSE',
      [targetUser.id]
    );

    const resetCode = crypto.randomBytes(4).toString('hex').toUpperCase();
    const tokenHash = crypto.createHash('sha256').update(resetCode).digest('hex');

    await pool.query(
      `INSERT INTO password_reset_tokens (user_id, token_hash, issued_by, expires_at)
       VALUES ($1, $2, $3, NOW() + ($4 || ' minutes')::interval)`,
      [targetUser.id, tokenHash, req.user.id, String(RESET_TOKEN_TTL_MINUTES)]
    );

    console.log(
      `[Admin Password Reset] Admin #${req.user.id} cấp mã cho ${targetUser.email} | Code: ${resetCode} | Hiệu lực: ${RESET_TOKEN_TTL_MINUTES} phút`
    );

    await recordAuditLog({
      adminId: req.user.id,
      action: 'USER_RESET_CODE_ISSUE',
      targetType: 'user',
      targetId: targetUser.id,
      details: {
        user_name: targetUser.name,
        user_email: targetUser.email,
        expires_in_minutes: RESET_TOKEN_TTL_MINUTES,
      },
    });

    return res.status(200).json({
      success: true,
      message: `Đã cấp mã đặt lại mật khẩu cho "${targetUser.name}" (hiệu lực ${RESET_TOKEN_TTL_MINUTES} phút).`,
      data: {
        user_id: targetUser.id,
        user_name: targetUser.name,
        user_email: targetUser.email,
        reset_code: resetCode,
        expires_in_minutes: RESET_TOKEN_TTL_MINUTES,
      },
    });
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// 2. QUẢN LÝ MÔN HỌC & TÀI LIỆU TOÀN HỆ THỐNG
// ============================================================

/**
 * Xem danh sách tất cả môn học trên hệ thống (kèm thông tin người sở hữu)
 */
const getAllSubjects = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const offset = (page - 1) * limit;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const conditions = [];
    const values = [];

    if (search) {
      values.push(`%${search}%`);
      conditions.push(`(s.name ILIKE $${values.length} OR s.code ILIKE $${values.length} OR u.name ILIKE $${values.length} OR u.email ILIKE $${values.length})`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total 
       FROM subjects s
       LEFT JOIN users u ON u.id = s.user_id
       ${whereClause}`,
      values
    );
    const total = countResult.rows[0]?.total || 0;

    const dataValues = [...values, limit, offset];
    const subjectsResult = await pool.query(
      `SELECT 
         s.id, s.code, s.name, s.created_at, s.user_id,
         u.name AS user_name, u.email AS user_email,
         (SELECT COUNT(*)::int FROM documents d WHERE d.subject_id = s.id) AS document_count
       FROM subjects s
       LEFT JOIN users u ON u.id = s.user_id
       ${whereClause}
       ORDER BY s.created_at DESC
       LIMIT $${dataValues.length - 1} OFFSET $${dataValues.length}`,
      dataValues
    );

    return res.status(200).json({
      success: true,
      data: {
        subjects: subjectsResult.rows,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Xóa môn học toàn hệ thống (cascade documents, chat, quizzes)
 */
const deleteSubjectByAdmin = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'ID môn học không hợp lệ.' });
    }

    // Lấy các file documents thuộc subject này để dọn ổ cứng
    const docsResult = await pool.query(
      'SELECT file_path FROM documents WHERE subject_id = $1',
      [id]
    );

    const deleteResult = await pool.query(
      'DELETE FROM subjects WHERE id = $1 RETURNING id, name, code',
      [id]
    );

    if (!deleteResult.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy môn học.' });
    }

    for (const doc of docsResult.rows) {
      if (doc.file_path && fs.existsSync(doc.file_path)) {
        try {
          fs.unlinkSync(doc.file_path);
        } catch (err) {
          console.warn('Lỗi khi xóa file vật lý:', err.message);
        }
      }
    }

    await recordAuditLog({
      adminId: req.user.id,
      action: 'SUBJECT_DELETE',
      targetType: 'subject',
      targetId: id,
      details: {
        subject_code: deleteResult.rows[0].code,
        subject_name: deleteResult.rows[0].name,
        deleted_files: docsResult.rows.length,
      },
    });

    return res.status(200).json({
      success: true,
      message: `Đã xóa môn học "${deleteResult.rows[0].name}" (${deleteResult.rows[0].code}) khỏi hệ thống.`,
      data: deleteResult.rows[0],
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Xem danh sách tất cả tài liệu trên hệ thống
 */
const getAllDocuments = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const offset = (page - 1) * limit;
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const subjectId = parseInt(req.query.subject_id, 10);

    const conditions = [];
    const values = [];

    if (search) {
      values.push(`%${search}%`);
      conditions.push(`(d.file_name ILIKE $${values.length} OR s.name ILIKE $${values.length} OR u.name ILIKE $${values.length})`);
    }

    if (Number.isSafeInteger(subjectId) && subjectId > 0) {
      values.push(subjectId);
      conditions.push(`d.subject_id = $${values.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total 
       FROM documents d
       JOIN subjects s ON s.id = d.subject_id
       LEFT JOIN users u ON u.id = s.user_id
       ${whereClause}`,
      values
    );
    const total = countResult.rows[0]?.total || 0;

    const dataValues = [...values, limit, offset];
    const docsResult = await pool.query(
      `SELECT 
         d.id, d.file_name, d.file_path, d.file_size, d.created_at,
         s.id AS subject_id, s.name AS subject_name, s.code AS subject_code,
         u.id AS user_id, u.name AS user_name, u.email AS user_email,
         EXISTS(SELECT 1 FROM document_summaries ds WHERE ds.document_id = d.id) AS has_summary,
         (SELECT COUNT(*)::int FROM document_chunks dc WHERE dc.document_id = d.id) AS chunk_count
       FROM documents d
       JOIN subjects s ON s.id = d.subject_id
       LEFT JOIN users u ON u.id = s.user_id
       ${whereClause}
       ORDER BY d.created_at DESC
       LIMIT $${dataValues.length - 1} OFFSET $${dataValues.length}`,
      dataValues
    );

    return res.status(200).json({
      success: true,
      data: {
        documents: docsResult.rows,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Xóa tài liệu toàn hệ thống
 */
const deleteDocumentByAdmin = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'ID tài liệu không hợp lệ.' });
    }

    const docResult = await pool.query(
      'SELECT id, file_name, file_path FROM documents WHERE id = $1',
      [id]
    );

    if (!docResult.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài liệu.' });
    }

    const doc = docResult.rows[0];

    await pool.query('DELETE FROM documents WHERE id = $1', [id]);

    if (doc.file_path && fs.existsSync(doc.file_path)) {
      try {
        fs.unlinkSync(doc.file_path);
      } catch (err) {
        console.warn('Lỗi khi xóa file vật lý:', err.message);
      }
    }

    await recordAuditLog({
      adminId: req.user.id,
      action: 'DOCUMENT_DELETE',
      targetType: 'document',
      targetId: id,
      details: {
        file_name: doc.file_name,
      },
    });

    return res.status(200).json({
      success: true,
      message: `Đã xóa tài liệu "${doc.file_name}" khỏi hệ thống.`,
      data: doc,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Lấy danh sách tổng hợp môn học & tài liệu toàn hệ thống
 * GET /api/admin/content
 */
const getAllContent = async (req, res, next) => {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const offset = (page - 1) * limit;

    const searchParam = search ? `%${search}%` : null;

    const [subjectsResult, documentsResult, totalsResult] = await Promise.all([
      pool.query(
        `SELECT s.id, s.code, s.name, s.created_at, s.user_id,
                u.name AS user_name, u.email AS user_email,
                (SELECT COUNT(*)::int FROM documents d WHERE d.subject_id = s.id) AS document_count
         FROM subjects s
         LEFT JOIN users u ON u.id = s.user_id
         WHERE ($1::text IS NULL OR s.name ILIKE $1 OR s.code ILIKE $1 OR u.name ILIKE $1 OR u.email ILIKE $1)
         ORDER BY s.created_at DESC
         LIMIT $2 OFFSET $3`,
        [searchParam, limit, offset]
      ),
      pool.query(
        `SELECT d.id, d.file_name, d.file_path, d.file_size, d.created_at,
                s.id AS subject_id, s.name AS subject_name, s.code AS subject_code,
                u.id AS user_id, u.name AS user_name, u.email AS user_email,
                EXISTS(SELECT 1 FROM document_summaries ds WHERE ds.document_id = d.id) AS has_summary,
                (SELECT COUNT(*)::int FROM document_chunks dc WHERE dc.document_id = d.id) AS chunk_count
         FROM documents d
         JOIN subjects s ON s.id = d.subject_id
         LEFT JOIN users u ON u.id = s.user_id
         WHERE ($1::text IS NULL OR d.file_name ILIKE $1 OR s.name ILIKE $1 OR u.name ILIKE $1 OR u.email ILIKE $1)
         ORDER BY d.created_at DESC
         LIMIT $2 OFFSET $3`,
        [searchParam, limit, offset]
      ),
      pool.query(
        `SELECT
           (SELECT COUNT(*)::int FROM subjects) AS total_subjects,
           (SELECT COUNT(*)::int FROM documents) AS total_documents,
           (SELECT COALESCE(SUM(file_size), 0)::bigint FROM documents) AS total_storage_bytes`
      ),
    ]);

    const totals = totalsResult.rows[0] || {};
    return res.status(200).json({
      success: true,
      data: {
        subjects: subjectsResult.rows,
        documents: documentsResult.rows,
        summary: {
          total_subjects: totals.total_subjects || 0,
          total_documents: totals.total_documents || 0,
          total_storage_bytes: Number(totals.total_storage_bytes || 0),
          total_storage_mb: Number((Number(totals.total_storage_bytes || 0) / (1024 * 1024)).toFixed(2)),
        },
        pagination: { page, limit },
      },
    });
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// 3. THỐNG KÊ TỔNG QUAN & TRẠNG THÁI HỆ THỐNG (PostgreSQL + Ollama + AI Service)
// ============================================================

/**
 * Thống kê tổng quan hệ thống + trạng thái kết nối thực tế PostgreSQL, Ollama, Python AI Service
 */
const getAdminOverview = async (req, res, next) => {
  try {
    const dbStart = Date.now();
    const [pgVersionResult, countsResult, userBreakdownResult, activityResult, aiHealth] = await Promise.all([
      pool.query('SELECT version() AS version, current_database() AS database'),
      pool.query(`
        SELECT
          (SELECT COUNT(*)::int FROM users) AS total_users,
          (SELECT COUNT(*)::int FROM users WHERE status = 'active') AS active_users,
          (SELECT COUNT(*)::int FROM users WHERE status IN ('locked', 'blocked')) AS blocked_users,
          (SELECT COUNT(*)::int FROM users WHERE created_at >= CURRENT_DATE - INTERVAL '7 days') AS new_users_last_7_days,
          (SELECT COUNT(*)::int FROM subjects) AS total_subjects,
          (SELECT COUNT(*)::int FROM documents) AS total_documents,
          (SELECT COALESCE(SUM(file_size), 0)::bigint FROM documents) AS total_storage_bytes,
          (SELECT COUNT(*)::int FROM chat_histories) AS total_chats,
          (SELECT COUNT(*)::int FROM quizzes) AS total_quizzes,
          (SELECT COUNT(*)::int FROM quiz_attempts) AS total_quiz_attempts,
          (SELECT COUNT(*)::int FROM essay_quiz_attempts) AS total_essay_attempts,
          (SELECT COUNT(*)::int FROM notes) AS total_notes,
          (SELECT COUNT(*)::int FROM study_plans) AS total_study_plans,
          (SELECT COUNT(*)::int FROM notifications) AS total_notifications
      `),
      pool.query(`
        SELECT role, COUNT(*)::int AS count
        FROM users
        GROUP BY role
      `),
      pool.query(`
        SELECT json_agg(json_build_object(
          'date', days.day::date,
          'new_users', (SELECT COUNT(*)::int FROM users u WHERE u.created_at::date = days.day::date),
          'new_docs', (SELECT COUNT(*)::int FROM documents d WHERE d.created_at::date = days.day::date),
          'quiz_attempts', (SELECT COUNT(*)::int FROM quiz_attempts a WHERE a.created_at::date = days.day::date),
          'chat_count', (SELECT COUNT(*)::int FROM chat_histories c WHERE c.created_at::date = days.day::date)
        ) ORDER BY days.day) AS weekly_trend
        FROM generate_series(
          CURRENT_DATE - INTERVAL '6 days', CURRENT_DATE, INTERVAL '1 day'
        ) AS days(day)
      `),
      checkAiHealth().catch((err) => ({
        running: false,
        models: [],
        error: err.message,
      })),
    ]);
    const dbLatencyMs = Date.now() - dbStart;

    const rolesMap = { student: 0, admin: 0 };
    userBreakdownResult.rows.forEach((r) => {
      rolesMap[r.role] = r.count;
    });

    const rawCounts = countsResult.rows[0] || {};
    const totalStorageBytes = Number(rawCounts.total_storage_bytes || 0);
    const totalStorageMb = Number((totalStorageBytes / (1024 * 1024)).toFixed(2));
    const pgRow = pgVersionResult.rows[0] || {};
    const postgresStatus = {
      connected: true,
      database: pgRow.database || process.env.DB_NAME || 'studyai_db',
      version: typeof pgRow.version === 'string' ? pgRow.version.split(',')[0] : 'PostgreSQL',
      latency_ms: dbLatencyMs,
    };

    return res.status(200).json({
      success: true,
      data: {
        summary: {
          ...rawCounts,
          total_storage_bytes: totalStorageBytes,
          total_storage_mb: totalStorageMb,
          roles: rolesMap,
        },
        weekly_trend: activityResult.rows[0]?.weekly_trend || [],
        postgres_status: postgresStatus,
        ai_status: {
          ollama_running: aiHealth.running || aiHealth.ollamaRunning || false,
          available_models: aiHealth.models || [],
          ai_service_enabled: aiHealth.aiServiceEnabled || false,
          ai_service_running: aiHealth.aiServiceRunning || false,
          ai_service_ready: aiHealth.aiServiceReady || false,
          ai_service_status: aiHealth.aiServiceStatus || 'unknown',
          answer_mode: aiHealth.answerMode || null,
          qa_checkpoint_available: aiHealth.qaCheckpointAvailable || false,
          embedding_model_loaded: aiHealth.embeddingModelLoaded || false,
        },
        system_health: {
          postgresql: postgresStatus,
          ollama: {
            running: aiHealth.running || aiHealth.ollamaRunning || false,
            configured_model: process.env.OLLAMA_MODEL || 'qwen2.5:3b',
            available_models: aiHealth.models || [],
          },
          ai_service: {
            enabled: aiHealth.aiServiceEnabled || false,
            running: aiHealth.aiServiceRunning || false,
            ready: aiHealth.aiServiceReady || false,
            status: aiHealth.aiServiceStatus || 'unknown',
            answer_mode: aiHealth.answerMode || null,
            qa_checkpoint_available: aiHealth.qaCheckpointAvailable || false,
            embedding_model_loaded: aiHealth.embeddingModelLoaded || false,
          },
        },
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Endpoint kiểm tra chi tiết trạng thái AI
 */
const getAiStatus = async (req, res, next) => {
  try {
    const health = await checkAiHealth();
    return res.status(200).json({
      success: true,
      data: health,
    });
  } catch (error) {
    return res.status(503).json({
      success: false,
      message: 'Không thể kết nối đến AI Service hoặc Ollama.',
      error: error.message,
    });
  }
};

/**
 * Đọc trực tiếp kết quả huấn luyện & đánh giá mô hình Extractive QA từ ai_service/checkpoints
 * GET /api/admin/ai-evaluation
 */
const getAiEvaluation = async (req, res, next) => {
  try {
    const checkpointDir = process.env.AI_CHECKPOINT_DIR
      ? path.resolve(process.env.AI_CHECKPOINT_DIR)
      : path.resolve(__dirname, '../../ai_service/checkpoints/studyai-xlm-roberta-viqa');

    const metadataPath = path.join(checkpointDir, 'training_metadata.json');
    const evaluationPath = path.join(checkpointDir, 'evaluation.json');

    const safeReadJson = (filePath) => {
      if (!fs.existsSync(filePath)) {
        return { exists: false, data: null, error: null };
      }
      try {
        const raw = fs.readFileSync(filePath, 'utf8');
        return { exists: true, data: JSON.parse(raw), error: null };
      } catch (err) {
        return { exists: true, data: null, error: `Không thể đọc JSON: ${err.message}` };
      }
    };

    const metadataRes = safeReadJson(metadataPath);
    const evaluationRes = safeReadJson(evaluationPath);

    const hasMeta = Boolean(metadataRes.data);
    const hasEval = Boolean(evaluationRes.data);
    let status = 'not_trained';
    let message = 'Chưa tìm thấy file training_metadata.json và evaluation.json. Hãy chạy pipeline train_qa & evaluate_qa trong ai_service.';

    if (hasMeta && hasEval) {
      status = 'ready';
      message = 'Đã tải đầy đủ kết quả huấn luyện và đánh giá mô hình Extractive QA.';
    } else if (hasMeta || hasEval) {
      status = 'partial';
      message = hasMeta
        ? 'Đã có training_metadata.json nhưng chưa có evaluation.json (hãy chạy evaluate_qa).'
        : 'Đã có evaluation.json nhưng chưa có training_metadata.json.';
    }

    return res.status(200).json({
      success: true,
      message,
      data: {
        status,
        checkpoint_dir: checkpointDir,
        training_metadata_available: hasMeta,
        evaluation_available: hasEval,
        errors: {
          training_metadata: metadataRes.error,
          evaluation: evaluationRes.error,
        },
        training_metadata: metadataRes.data,
        evaluation: evaluationRes.data,
      },
    });
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// 4. CRUD THÔNG BÁO (NOTIFICATIONS)
// ============================================================

/**
 * Danh sách thông báo (phân trang, lọc theo type, target user)
 */
const getNotifications = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const offset = (page - 1) * limit;
    const type = typeof req.query.type === 'string' ? req.query.type.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const conditions = [];
    const values = [];

    if (type && VALID_NOTIFICATION_TYPES.includes(type)) {
      values.push(type);
      conditions.push(`n.type = $${values.length}`);
    }

    if (search) {
      values.push(`%${search}%`);
      conditions.push(`(n.title ILIKE $${values.length} OR n.content ILIKE $${values.length} OR n.message ILIKE $${values.length})`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total FROM notifications n ${whereClause}`,
      values
    );
    const total = countResult.rows[0]?.total || 0;

    const dataValues = [...values, limit, offset];
    const result = await pool.query(
      `SELECT 
         n.id, n.title,
         COALESCE(NULLIF(n.content, ''), n.message) AS content,
         COALESCE(NULLIF(n.content, ''), n.message) AS message,
         n.type, n.user_id, n.is_read, n.created_at,
         u.name AS user_name, u.email AS user_email,
         (SELECT COUNT(*)::int FROM user_notifications un WHERE un.notification_id = n.id) AS recipient_count,
         (SELECT COUNT(*)::int FROM user_notifications un WHERE un.notification_id = n.id AND un.is_read = TRUE) AS read_count
       FROM notifications n
       LEFT JOIN users u ON u.id = n.user_id
       ${whereClause}
       ORDER BY n.created_at DESC
       LIMIT $${dataValues.length - 1} OFFSET $${dataValues.length}`,
      dataValues
    );

    return res.status(200).json({
      success: true,
      data: {
        notifications: result.rows,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Tạo thông báo mới và gửi vào user_notifications (toàn bộ sinh viên nếu user_id = null, hoặc gửi riêng cho 1 user)
 */
const createNotification = async (req, res, next) => {
  try {
    const { title, content, message, type = 'info', user_id = null } = req.body || {};
    const bodyText = typeof content === 'string' && content.trim()
      ? content.trim()
      : typeof message === 'string' && message.trim()
        ? message.trim()
        : '';

    if (typeof title !== 'string' || !title.trim() || title.trim().length > 255) {
      return res.status(400).json({
        success: false,
        message: 'Tiêu đề thông báo là bắt buộc (tối đa 255 ký tự).',
      });
    }

    if (!bodyText) {
      return res.status(400).json({
        success: false,
        message: 'Nội dung thông báo không được để trống.',
      });
    }

    const cleanType = VALID_NOTIFICATION_TYPES.includes(type) ? type : 'info';
    let targetUserId = null;

    if (user_id !== null && user_id !== undefined && user_id !== '') {
      targetUserId = parseInt(user_id, 10);
      if (!Number.isSafeInteger(targetUserId) || targetUserId < 1) {
        return res.status(400).json({ success: false, message: 'ID người nhận không hợp lệ.' });
      }
      const userCheck = await pool.query('SELECT id, name FROM users WHERE id = $1', [targetUserId]);
      if (!userCheck.rows.length) {
        return res.status(404).json({ success: false, message: 'Người nhận không tồn tại.' });
      }
    }

    const insertResult = await pool.query(
      `INSERT INTO notifications (title, content, message, type, user_id)
       VALUES ($1, $2, $2, $3, $4)
       RETURNING id, title, content, message, type, user_id, is_read, created_at`,
      [title.trim(), bodyText, cleanType, targetUserId]
    );

    const created = insertResult.rows[0];

    // Ghi nhận vào bảng user_notifications cho người nhận (1 user hoặc toàn bộ người dùng)
    if (targetUserId) {
      await pool.query(
        `INSERT INTO user_notifications (user_id, notification_id, is_read)
         VALUES ($1, $2, FALSE)
         ON CONFLICT (user_id, notification_id) DO NOTHING`,
        [targetUserId, created.id]
      );
    } else {
      await pool.query(
        `INSERT INTO user_notifications (user_id, notification_id, is_read)
         SELECT id, $1, FALSE FROM users
         ON CONFLICT (user_id, notification_id) DO NOTHING`,
        [created.id]
      );
    }

    await recordAuditLog({
      adminId: req.user.id,
      action: 'NOTIFICATION_CREATE',
      targetType: 'notification',
      targetId: created.id,
      details: {
        title: created.title,
        type: created.type,
        target_user_id: targetUserId,
        broadcast: !targetUserId,
      },
    });

    return res.status(201).json({
      success: true,
      message: targetUserId
        ? 'Đã gửi thông báo đến người dùng thành công.'
        : 'Đã phát thông báo tới toàn bộ sinh viên thành công.',
      data: created,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Xem chi tiết 1 thông báo
 */
const getNotificationDetail = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'ID thông báo không hợp lệ.' });
    }

    const result = await pool.query(
      `SELECT n.id, n.title,
              COALESCE(NULLIF(n.content, ''), n.message) AS content,
              COALESCE(NULLIF(n.content, ''), n.message) AS message,
              n.type, n.user_id, n.is_read, n.created_at,
              u.name AS user_name, u.email AS user_email,
              (SELECT COUNT(*)::int FROM user_notifications un WHERE un.notification_id = n.id) AS recipient_count,
              (SELECT COUNT(*)::int FROM user_notifications un WHERE un.notification_id = n.id AND un.is_read = TRUE) AS read_count
       FROM notifications n
       LEFT JOIN users u ON u.id = n.user_id
       WHERE n.id = $1`,
      [id]
    );

    if (!result.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy thông báo.' });
    }

    return res.status(200).json({
      success: true,
      data: result.rows[0],
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Cập nhật thông báo
 */
const updateNotification = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'ID thông báo không hợp lệ.' });
    }

    const { title, content, message, type, is_read, user_id } = req.body || {};

    // Kiểm tra thông báo có tồn tại không
    const checkResult = await pool.query('SELECT * FROM notifications WHERE id = $1', [id]);
    if (!checkResult.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy thông báo.' });
    }

    const current = checkResult.rows[0];
    const newTitle = typeof title === 'string' && title.trim() ? title.trim() : current.title;
    const incomingText = typeof content === 'string' && content.trim()
      ? content.trim()
      : typeof message === 'string' && message.trim()
        ? message.trim()
        : (current.content || current.message || '');
    const newType = VALID_NOTIFICATION_TYPES.includes(type) ? type : current.type;
    const newIsRead = typeof is_read === 'boolean' ? is_read : current.is_read;

    let newUserId = current.user_id;
    if (user_id !== undefined) {
      if (user_id === null || user_id === '') {
        newUserId = null;
      } else {
        const parsedUid = parseInt(user_id, 10);
        if (!Number.isSafeInteger(parsedUid) || parsedUid < 1) {
          return res.status(400).json({ success: false, message: 'user_id không hợp lệ.' });
        }
        newUserId = parsedUid;
      }
    }

    const updateResult = await pool.query(
      `UPDATE notifications 
       SET title = $1, content = $2, message = $2, type = $3, is_read = $4, user_id = $5
       WHERE id = $6
       RETURNING id, title, content, message, type, user_id, is_read, created_at`,
      [newTitle, incomingText, newType, newIsRead, newUserId, id]
    );

    await recordAuditLog({
      adminId: req.user.id,
      action: 'NOTIFICATION_UPDATE',
      targetType: 'notification',
      targetId: id,
      details: {
        title: updateResult.rows[0].title,
        type: updateResult.rows[0].type,
      },
    });

    return res.status(200).json({
      success: true,
      message: 'Đã cập nhật thông báo thành công.',
      data: updateResult.rows[0],
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Xóa thông báo
 */
const deleteNotification = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'ID thông báo không hợp lệ.' });
    }

    const deleteResult = await pool.query(
      'DELETE FROM notifications WHERE id = $1 RETURNING id, title',
      [id]
    );

    if (!deleteResult.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy thông báo.' });
    }

    await recordAuditLog({
      adminId: req.user.id,
      action: 'NOTIFICATION_DELETE',
      targetType: 'notification',
      targetId: id,
      details: {
        title: deleteResult.rows[0].title,
      },
    });

    return res.status(200).json({
      success: true,
      message: `Đã xóa thông báo "${deleteResult.rows[0].title}".`,
      data: deleteResult.rows[0],
    });
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// 5. NHẬT KÝ QUẢN TRỊ (AUDIT LOGS)
// ============================================================

/**
 * Lấy danh sách nhật ký quản trị (lọc theo action, target_type, khoảng ngày, từ khóa)
 * GET /api/admin/audit-logs
 */
const getAuditLogs = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(500, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const offset = (page - 1) * limit;

    const action = typeof req.query.action === 'string' ? req.query.action.trim() : '';
    const targetType = typeof req.query.target_type === 'string' ? req.query.target_type.trim() : '';
    const fromDate = typeof req.query.from_date === 'string' ? req.query.from_date.trim() : '';
    const toDate = typeof req.query.to_date === 'string' ? req.query.to_date.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const conditions = [];
    const values = [];

    if (action) {
      values.push(action);
      conditions.push(`al.action = $${values.length}`);
    }

    if (targetType) {
      values.push(targetType);
      conditions.push(`al.target_type = $${values.length}`);
    }

    if (fromDate && /^\d{4}-\d{2}-\d{2}$/.test(fromDate)) {
      values.push(fromDate);
      conditions.push(`al.created_at::date >= $${values.length}::date`);
    }

    if (toDate && /^\d{4}-\d{2}-\d{2}$/.test(toDate)) {
      values.push(toDate);
      conditions.push(`al.created_at::date <= $${values.length}::date`);
    }

    if (search) {
      values.push(`%${search}%`);
      conditions.push(
        `(al.action ILIKE $${values.length} OR COALESCE(u.name, '') ILIKE $${values.length} OR COALESCE(u.email, '') ILIKE $${values.length} OR al.details::text ILIKE $${values.length})`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [countResult, logsResult] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS total
         FROM audit_logs al
         LEFT JOIN users u ON u.id = al.admin_id
         ${whereClause}`,
        values
      ),
      pool.query(
        `SELECT
           al.id, al.admin_id, al.action, al.target_type, al.target_id, al.details, al.created_at,
           u.name AS admin_name, u.email AS admin_email
         FROM audit_logs al
         LEFT JOIN users u ON u.id = al.admin_id
         ${whereClause}
         ORDER BY al.created_at DESC
         LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
        [...values, limit, offset]
      ),
    ]);

    const total = countResult.rows[0]?.total || 0;

    return res.status(200).json({
      success: true,
      data: {
        logs: logsResult.rows,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.ceil(total / limit),
        },
      },
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  // Users
  getUsers,
  getUserDetail,
  updateUserRole,
  updateUserStatus,
  issueUserResetCode,
  deleteUser,

  // Subjects & Documents (/content)
  getAllContent,
  getAllSubjects,
  deleteSubjectByAdmin,
  getAllDocuments,
  deleteDocumentByAdmin,

  // Stats & AI
  getAdminOverview,
  getAiStatus,
  getAiEvaluation,

  // Notifications
  getNotifications,
  createNotification,
  getNotificationDetail,
  updateNotification,
  deleteNotification,

  // Audit Logs
  getAuditLogs,
};
