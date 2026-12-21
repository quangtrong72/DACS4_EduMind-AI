const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { pool } = require('../config/db');
const {
  extractTextFromPDF,
  extractTextFromDOCX,
  extractTextFromPPTX,
  summarizeText,
  OLLAMA_MODEL,
} = require('../services/aiService');

const VALID_CATEGORIES = ['study_material', 'exam', 'slide', 'summary'];
const VALID_STATUSES = ['pending', 'approved', 'rejected'];

const libraryUploadsDir = path.join(__dirname, '../uploads/library');
const docsUploadsDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(libraryUploadsDir)) {
  fs.mkdirSync(libraryUploadsDir, { recursive: true });
}
if (!fs.existsSync(docsUploadsDir)) {
  fs.mkdirSync(docsUploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, libraryUploadsDir),
  filename: (_req, file, cb) => {
    const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const ext = path.extname(originalName);
    const baseName = path.basename(originalName, ext).replace(/[^a-zA-Z0-9_\u00C0-\u1EF9]/g, '_');
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e5)}`;
    cb(null, `lib-${baseName}-${uniqueSuffix}${ext}`);
  },
});

const libraryUpload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 }, // 100MB
  fileFilter: (_req, file, cb) => {
    const allowedExt = ['.pdf', '.docx', '.pptx', '.txt', '.md'];
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (allowedExt.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Chỉ hỗ trợ chia sẻ file .pdf, .docx, .pptx, .txt hoặc .md.'));
    }
  },
});

const safeUnlink = (filePath) => {
  if (filePath && fs.existsSync(filePath)) {
    try {
      fs.unlinkSync(filePath);
    } catch (err) {
      console.warn('[Library cleanup]:', err.message);
    }
  }
};

const recordLibraryAudit = async ({ adminId, action, targetId, details }) => {
  try {
    await pool.query(
      `INSERT INTO audit_logs (admin_id, action, target_type, target_id, details)
       VALUES ($1, $2, 'shared_resource', $3, $4::jsonb)`,
      [adminId || null, action, String(targetId), JSON.stringify(details || {})]
    );
  } catch (err) {
    console.warn('[Library AuditLog]:', err.message);
  }
};

const notifyUploader = async ({ userId, title, content, type = 'info' }) => {
  try {
    const notifRes = await pool.query(
      `INSERT INTO notifications (title, content, message, type, user_id)
       VALUES ($1, $2, $2, $3, $4)
       RETURNING id`,
      [title, content, type, userId]
    );
    const notifId = notifRes.rows[0]?.id;
    if (notifId) {
      await pool.query(
        `INSERT INTO user_notifications (user_id, notification_id, is_read)
         VALUES ($1, $2, FALSE)
         ON CONFLICT (user_id, notification_id) DO NOTHING`,
        [userId, notifId]
      );
    }
  } catch (err) {
    console.warn('[Library Notify]:', err.message);
  }
};

/**
 * Danh sách tài liệu & đề thi cộng đồng đã được duyệt (status = 'approved')
 * GET /api/library
 */
const listPublicResources = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
    const offset = (page - 1) * limit;

    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const academicYear = typeof req.query.academic_year === 'string' ? req.query.academic_year.trim() : '';
    const sort = req.query.sort === 'popular' ? 'popular' : 'newest';

    const conditions = ["sr.status = 'approved'"];
    const values = [];

    if (search) {
      values.push(`%${search}%`);
      conditions.push(
        `(sr.title ILIKE $${values.length} OR sr.subject_name ILIKE $${values.length} OR sr.description ILIKE $${values.length} OR sr.file_name ILIKE $${values.length})`
      );
    }

    if (category && VALID_CATEGORIES.includes(category)) {
      values.push(category);
      conditions.push(`sr.category = $${values.length}`);
    }

    if (academicYear) {
      values.push(academicYear);
      conditions.push(`sr.academic_year = $${values.length}`);
    }

    const whereClause = `WHERE ${conditions.join(' AND ')}`;
    const orderBy =
      sort === 'popular'
        ? 'ORDER BY (sr.download_count + sr.save_count) DESC, sr.created_at DESC'
        : 'ORDER BY sr.created_at DESC';

    const [countRes, itemsRes, yearsRes] = await Promise.all([
      pool.query(`SELECT COUNT(*)::int AS total FROM shared_resources sr ${whereClause}`, values),
      pool.query(
        `SELECT
           sr.id, sr.user_id, sr.title, sr.description, sr.category, sr.subject_name,
           sr.academic_year, sr.semester, sr.file_name, sr.file_size, sr.status,
           sr.download_count, sr.save_count, sr.created_at,
           (LENGTH(COALESCE(sr.content, '')) > 20) AS has_text,
           u.name AS uploader_name, u.school AS uploader_school
         FROM shared_resources sr
         LEFT JOIN users u ON u.id = sr.user_id
         ${whereClause}
         ${orderBy}
         LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
        [...values, limit, offset]
      ),
      pool.query(
        `SELECT DISTINCT academic_year
         FROM shared_resources
         WHERE status = 'approved' AND academic_year IS NOT NULL AND academic_year <> ''
         ORDER BY academic_year DESC`
      ),
    ]);

    const total = countRes.rows[0]?.total || 0;

    return res.status(200).json({
      success: true,
      data: {
        items: itemsRes.rows,
        available_years: yearsRes.rows.map((r) => r.academic_year),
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
 * Danh sách tài liệu do chính người dùng hiện tại đã chia sẻ (gồm pending / approved / rejected)
 * GET /api/library/mine
 */
const listMyResources = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT
         sr.id, sr.user_id, sr.title, sr.description, sr.category, sr.subject_name,
         sr.academic_year, sr.semester, sr.file_name, sr.file_size, sr.status,
         sr.reject_reason, sr.download_count, sr.save_count, sr.created_at, sr.reviewed_at
       FROM shared_resources sr
       WHERE sr.user_id = $1
       ORDER BY sr.created_at DESC`,
      [req.user.id]
    );
    return res.status(200).json({ success: true, data: result.rows });
  } catch (error) {
    return next(error);
  }
};

/**
 * Đăng tài liệu / đề thi mới lên Thư viện Cộng đồng
 * POST /api/library
 */
const uploadSharedResource = async (req, res, next) => {
  try {
    const file = req.file;
    if (!file) {
      return res.status(400).json({ success: false, message: 'Vui lòng chọn tệp tài liệu để chia sẻ.' });
    }

    const {
      title,
      description = '',
      category = 'study_material',
      subject_name: subjectName,
      academic_year: academicYear = '',
      semester = '',
    } = req.body || {};

    if (typeof title !== 'string' || !title.trim() || title.trim().length > 255) {
      safeUnlink(file.path);
      return res.status(400).json({ success: false, message: 'Tiêu đề tài liệu là bắt buộc (tối đa 255 ký tự).' });
    }
    if (typeof subjectName !== 'string' || !subjectName.trim() || subjectName.trim().length > 200) {
      safeUnlink(file.path);
      return res.status(400).json({ success: false, message: 'Tên môn học là bắt buộc (tối đa 200 ký tự).' });
    }

    const cleanCategory = VALID_CATEGORIES.includes(category) ? category : 'study_material';
    const cleanYear = typeof academicYear === 'string' ? academicYear.trim().slice(0, 20) : '';
    const cleanSemester = typeof semester === 'string' ? semester.trim().slice(0, 50) : '';
    const cleanDesc = typeof description === 'string' ? description.trim().slice(0, 2000) : '';
    const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');

    // Tự động trích xuất văn bản (không fail upload nếu file PDF scan chưa OCR)
    let extractedText = '';
    const ext = path.extname(file.path).toLowerCase();
    try {
      if (ext === '.pdf') {
        extractedText = await extractTextFromPDF(file.path);
      } else if (ext === '.docx') {
        extractedText = await extractTextFromDOCX(file.path);
      } else if (ext === '.pptx') {
        extractedText = await extractTextFromPPTX(file.path);
      } else if (['.txt', '.md'].includes(ext)) {
        extractedText = fs.readFileSync(file.path, 'utf8').replace(/^\uFEFF/, '');
      }
    } catch (extractErr) {
      console.warn('[Library extract warning]:', extractErr.message);
      extractedText = '';
    }

    // Nếu Admin tự đăng thì tự động duyệt luôn; Sinh viên đăng sẽ ở trạng thái chờ duyệt (pending)
    const isAdmin = req.user?.role === 'admin';
    const initialStatus = isAdmin ? 'approved' : 'pending';

    const insertRes = await pool.query(
      `INSERT INTO shared_resources
         (user_id, title, description, category, subject_name, academic_year, semester,
          file_name, file_path, file_size, content, status, reviewed_by, reviewed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
       RETURNING id, user_id, title, description, category, subject_name, academic_year, semester,
                 file_name, file_size, status, download_count, save_count, created_at`,
      [
        req.user.id,
        title.trim(),
        cleanDesc,
        cleanCategory,
        subjectName.trim(),
        cleanYear || null,
        cleanSemester || null,
        originalName,
        file.path,
        file.size,
        extractedText || '',
        initialStatus,
        isAdmin ? req.user.id : null,
        isAdmin ? new Date() : null,
      ]
    );

    return res.status(201).json({
      success: true,
      message: isAdmin
        ? 'Đã đăng và hiển thị tài liệu lên Thư viện Cộng đồng!'
        : 'Đã gửi tài liệu thành công! Tài liệu đang chờ Quản trị viên duyệt trước khi hiển thị công khai.',
      data: insertRes.rows[0],
    });
  } catch (error) {
    if (req.file) safeUnlink(req.file.path);
    return next(error);
  }
};

/**
 * Tải xuống tệp gốc từ Thư viện Cộng đồng
 * GET /api/library/:id/download
 */
const downloadSharedResource = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'ID tài liệu không hợp lệ.' });
    }

    const result = await pool.query(
      'SELECT id, user_id, file_name, file_path, status FROM shared_resources WHERE id = $1',
      [id]
    );
    if (!result.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài liệu.' });
    }

    const item = result.rows[0];
    const isOwnerOrAdmin =
      req.user && (req.user.role === 'admin' || Number(req.user.id) === Number(item.user_id));

    if (item.status !== 'approved' && !isOwnerOrAdmin) {
      return res.status(403).json({ success: false, message: 'Tài liệu này chưa được duyệt để tải xuống.' });
    }

    if (!item.file_path || !fs.existsSync(item.file_path)) {
      return res.status(404).json({ success: false, message: 'File gốc không còn tồn tại trên máy chủ.' });
    }

    if (item.status === 'approved') {
      await pool.query('UPDATE shared_resources SET download_count = download_count + 1 WHERE id = $1', [id]);
    }

    return res.download(item.file_path, item.file_name);
  } catch (error) {
    return next(error);
  }
};

/**
 * Lưu tài liệu cộng đồng vào 1 môn học cá nhân của sinh viên để dùng AI Chat / Quiz / Flashcard
 * POST /api/library/:id/save-to-subject
 */
const saveResourceToSubject = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const subjectId = parseInt(req.body?.subject_id, 10);

    if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(subjectId) || subjectId < 1) {
      return res.status(400).json({ success: false, message: 'ID tài liệu hoặc môn học không hợp lệ.' });
    }

    const [resourceRes, subjectRes] = await Promise.all([
      pool.query(
        `SELECT id, title, file_name, file_path, file_size, content, status
         FROM shared_resources WHERE id = $1`,
        [id]
      ),
      pool.query('SELECT id, name FROM subjects WHERE id = $1 AND user_id = $2', [subjectId, req.user.id]),
    ]);

    if (!resourceRes.rows.length || resourceRes.rows[0].status !== 'approved') {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài liệu cộng đồng đã duyệt.' });
    }
    if (!subjectRes.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy môn học thuộc tài khoản của bạn.' });
    }

    const resource = resourceRes.rows[0];
    if (!resource.file_path || !fs.existsSync(resource.file_path)) {
      return res.status(404).json({ success: false, message: 'Tệp gốc không còn tồn tại trên máy chủ.' });
    }

    // Sao chép file sang thư mục uploads/ riêng để nếu bản cộng đồng bị xóa thì môn học cá nhân không bị ảnh hưởng
    const ext = path.extname(resource.file_name || resource.file_path);
    const safeBase = path.basename(resource.file_name || 'shared', ext).replace(/[^a-zA-Z0-9_\u00C0-\u1EF9]/g, '_');
    const copiedPath = path.join(docsUploadsDir, `${safeBase}-saved-${Date.now()}${ext}`);
    fs.copyFileSync(resource.file_path, copiedPath);

    const docInsert = await pool.query(
      `INSERT INTO documents (subject_id, file_name, file_path, file_size, content)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, subject_id, file_name, file_size, created_at`,
      [subjectId, resource.file_name, copiedPath, resource.file_size, resource.content || '']
    );

    await pool.query('UPDATE shared_resources SET save_count = save_count + 1 WHERE id = $1', [id]);

    return res.status(201).json({
      success: true,
      message: `Đã lưu "${resource.file_name}" vào môn "${subjectRes.rows[0].name}"! Bạn có thể dùng AI Chat, Tóm tắt và tạo Quiz ngay.`,
      data: docInsert.rows[0],
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Tóm tắt nhanh tài liệu cộng đồng bằng AI
 * POST /api/library/:id/summarize
 */
const summarizeSharedResource = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'ID tài liệu không hợp lệ.' });
    }

    const result = await pool.query(
      'SELECT id, title, file_name, content, status FROM shared_resources WHERE id = $1',
      [id]
    );
    if (!result.rows.length || result.rows[0].status !== 'approved') {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài liệu cộng đồng đã duyệt.' });
    }

    const content = (result.rows[0].content || '').trim();
    if (content.length < 20) {
      return res.status(422).json({
        success: false,
        message: 'Tài liệu này là dạng ảnh scan hoặc chưa có nội dung văn bản để AI tóm tắt.',
      });
    }

    const summary = await summarizeText(content);
    return res.status(200).json({
      success: true,
      data: {
        id,
        title: result.rows[0].title,
        summary,
        model: OLLAMA_MODEL,
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Người đăng tự xóa tài liệu của mình (hoặc Admin xóa)
 * DELETE /api/library/:id
 */
const deleteSharedResource = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'ID tài liệu không hợp lệ.' });
    }

    const existing = await pool.query(
      'SELECT id, user_id, title, file_name, file_path FROM shared_resources WHERE id = $1',
      [id]
    );
    if (!existing.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài liệu.' });
    }

    const item = existing.rows[0];
    const isAdmin = req.user.role === 'admin';
    if (!isAdmin && Number(item.user_id) !== Number(req.user.id)) {
      return res.status(403).json({ success: false, message: 'Bạn không có quyền xóa tài liệu này.' });
    }

    await pool.query('DELETE FROM shared_resources WHERE id = $1', [id]);
    safeUnlink(item.file_path);

    if (isAdmin) {
      await recordLibraryAudit({
        adminId: req.user.id,
        action: 'RESOURCE_DELETE',
        targetId: id,
        details: { title: item.title, file_name: item.file_name },
      });
    }

    return res.status(200).json({
      success: true,
      message: `Đã xóa tài liệu "${item.title}".`,
    });
  } catch (error) {
    return next(error);
  }
};

// ============================================================
// ADMIN MODERATION ENDPOINTS (/api/admin/library)
// ============================================================

/**
 * Admin xem toàn bộ tài liệu cộng đồng (lọc theo pending / approved / rejected)
 * GET /api/admin/library
 */
const adminListResources = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 15));
    const offset = (page - 1) * limit;

    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const conditions = [];
    const values = [];

    if (status && VALID_STATUSES.includes(status)) {
      values.push(status);
      conditions.push(`sr.status = $${values.length}`);
    }
    if (category && VALID_CATEGORIES.includes(category)) {
      values.push(category);
      conditions.push(`sr.category = $${values.length}`);
    }
    if (search) {
      values.push(`%${search}%`);
      conditions.push(
        `(sr.title ILIKE $${values.length} OR sr.subject_name ILIKE $${values.length} OR sr.file_name ILIKE $${values.length} OR COALESCE(u.name, '') ILIKE $${values.length})`
      );
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    const [countRes, itemsRes, statsRes] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS total
         FROM shared_resources sr
         LEFT JOIN users u ON u.id = sr.user_id
         ${whereClause}`,
        values
      ),
      pool.query(
        `SELECT
           sr.id, sr.user_id, sr.title, sr.description, sr.category, sr.subject_name,
           sr.academic_year, sr.semester, sr.file_name, sr.file_size, sr.status,
           sr.reject_reason, sr.download_count, sr.save_count, sr.created_at, sr.reviewed_at,
           u.name AS uploader_name, u.email AS uploader_email
         FROM shared_resources sr
         LEFT JOIN users u ON u.id = sr.user_id
         ${whereClause}
         ORDER BY
           CASE WHEN sr.status = 'pending' THEN 0 ELSE 1 END,
           sr.created_at DESC
         LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
        [...values, limit, offset]
      ),
      pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_count,
           COUNT(*) FILTER (WHERE status = 'approved')::int AS approved_count,
           COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected_count
         FROM shared_resources`
      ),
    ]);

    const total = countRes.rows[0]?.total || 0;

    return res.status(200).json({
      success: true,
      data: {
        items: itemsRes.rows,
        counts: statsRes.rows[0] || { pending_count: 0, approved_count: 0, rejected_count: 0 },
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
 * Admin xem chi tiết & nội dung trích xuất của 1 tài liệu cộng đồng trước khi duyệt
 * GET /api/admin/library/:id
 */
const adminGetResourceDetail = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'ID tài liệu không hợp lệ.' });
    }

    const result = await pool.query(
      `SELECT
         sr.id, sr.user_id, sr.title, sr.description, sr.category, sr.subject_name,
         sr.academic_year, sr.semester, sr.file_name, sr.file_path, sr.file_size,
         sr.status, sr.reject_reason, sr.download_count, sr.save_count,
         sr.created_at, sr.reviewed_at,
         LENGTH(COALESCE(sr.content, ''))::int AS content_length,
         LEFT(COALESCE(sr.content, ''), 50000) AS content_preview,
         u.name AS uploader_name, u.email AS uploader_email, u.school AS uploader_school
       FROM shared_resources sr
       LEFT JOIN users u ON u.id = sr.user_id
       WHERE sr.id = $1`,
      [id]
    );

    if (!result.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài liệu.' });
    }

    const row = result.rows[0];
    const ext = path.extname(row.file_name || row.file_path || '').toLowerCase();
    const fileExists = Boolean(row.file_path && fs.existsSync(row.file_path));

    return res.status(200).json({
      success: true,
      data: {
        ...row,
        file_path: undefined,
        file_ext: ext,
        file_exists: fileExists,
        is_pdf: ext === '.pdf',
      },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Admin duyệt (approved) hoặc từ chối (rejected) tài liệu chia sẻ
 * PATCH /api/admin/library/:id/review
 */
const adminReviewResource = async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const { status, reject_reason: rejectReason = '' } = req.body || {};

    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'ID tài liệu không hợp lệ.' });
    }
    if (!['approved', 'rejected'].includes(status)) {
      return res.status(400).json({ success: false, message: "Trạng thái duyệt chỉ chấp nhận 'approved' hoặc 'rejected'." });
    }

    const cleanReason = typeof rejectReason === 'string' ? rejectReason.trim().slice(0, 500) : '';

    const updateRes = await pool.query(
      `UPDATE shared_resources
       SET status = $1,
           reviewed_by = $2,
           reviewed_at = NOW(),
           reject_reason = $3
       WHERE id = $4
       RETURNING id, user_id, title, subject_name, academic_year, status, reject_reason, reviewed_at`,
      [status, req.user.id, status === 'rejected' ? cleanReason || 'Nội dung không phù hợp quy định.' : null, id]
    );

    if (!updateRes.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy tài liệu cần duyệt.' });
    }

    const updated = updateRes.rows[0];

    await recordLibraryAudit({
      adminId: req.user.id,
      action: status === 'approved' ? 'RESOURCE_APPROVE' : 'RESOURCE_REJECT',
      targetId: id,
      details: {
        title: updated.title,
        subject_name: updated.subject_name,
        academic_year: updated.academic_year,
        ...(status === 'rejected' ? { reject_reason: updated.reject_reason } : {}),
      },
    });

    // Gửi thông báo vào chuông của người đăng
    await notifyUploader({
      userId: updated.user_id,
      title:
        status === 'approved'
          ? 'Tài liệu chia sẻ đã được duyệt'
          : 'Tài liệu chia sẻ bị từ chối',
      content:
        status === 'approved'
          ? `Tài liệu "${updated.title}" của bạn đã được Quản trị viên duyệt và hiển thị công khai trên Thư viện Cộng đồng.`
          : `Tài liệu "${updated.title}" chưa được duyệt. Lý do: ${updated.reject_reason}`,
      type: status === 'approved' ? 'success' : 'warning',
    });

    return res.status(200).json({
      success: true,
      message:
        status === 'approved'
          ? `Đã duyệt và xuất bản tài liệu "${updated.title}".`
          : `Đã từ chối tài liệu "${updated.title}".`,
      data: updated,
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  libraryUpload,
  listPublicResources,
  listMyResources,
  uploadSharedResource,
  downloadSharedResource,
  saveResourceToSubject,
  summarizeSharedResource,
  deleteSharedResource,
  adminListResources,
  adminGetResourceDetail,
  adminReviewResource,
};
