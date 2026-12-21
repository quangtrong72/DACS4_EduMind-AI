const { pool } = require('../config/db');

const formatDateShort = (dateStr) => {
  const [y, m, d] = String(dateStr || '').slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : dateStr;
};

/**
 * Tự động kiểm tra các kế hoạch & nhiệm vụ học tập còn <= 1 ngày hoặc đã quá hạn
 * để tạo thông báo nhắc nhở cho sinh viên mà KHÔNG tạo trùng lặp.
 */
const syncDeadlineNotifications = async (userId) => {
  try {
    const plansRes = await pool.query(
      `SELECT p.id, p.title, p.deadline, p.plan_schedule, p.completed_tasks, p.total_tasks,
              COALESCE((
                SELECT jsonb_object_agg(t.day_index::text || '-' || t.task_index::text, t.completed)
                FROM study_plan_tasks t WHERE t.plan_id = p.id
              ), '{}'::jsonb) AS task_states
       FROM study_plans p
       WHERE p.user_id = $1 AND (p.total_tasks = 0 OR p.completed_tasks < p.total_tasks)`,
      [userId]
    );
    if (!plansRes.rows.length) return;

    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const alerts = [];

    const checkDate = (dateVal, label, contextDesc) => {
      if (!dateVal) return;
      const iso = typeof dateVal === 'string'
        ? dateVal.slice(0, 10)
        : new Date(dateVal).toISOString().slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return;
      const target = new Date(`${iso}T00:00:00`);
      const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);
      if (diffDays <= 1) {
        const isOverdue = diffDays < 0;
        const prefix = isOverdue ? 'Quá hạn' : diffDays === 0 ? 'Hạn hôm nay' : 'Sắp đến hạn';
        const title = `${prefix}: ${label} (${formatDateShort(iso)})`.slice(0, 255);
        const content = isOverdue
          ? `${contextDesc} đã quá hạn ngày ${formatDateShort(iso)}. Hãy mở mục Lộ trình Ôn thi để hoàn thành sớm!`
          : diffDays === 0
            ? `${contextDesc} đến hạn ngay hôm nay (${formatDateShort(iso)}). Hãy kiểm tra tiến độ trong Study Planner!`
            : `${contextDesc} chỉ còn 1 ngày nữa là đến hạn (${formatDateShort(iso)}). Đừng quên hoàn thành đúng hạn nhé!`;
        alerts.push({ title, content });
      }
    };

    for (const plan of plansRes.rows) {
      checkDate(plan.deadline, plan.title, `Kế hoạch "${plan.title}"`);
      const days = plan.plan_schedule?.days;
      const states = plan.task_states || {};
      if (Array.isArray(days)) {
        days.forEach((day, dIdx) => {
          (day?.tasks || []).forEach((task, tIdx) => {
            if (typeof task === 'object' && task?.deadline && !states[`${dIdx}-${tIdx}`]) {
              const taskText = String(task.text || 'Nhiệm vụ học tập').slice(0, 120);
              checkDate(task.deadline, taskText, `Nhiệm vụ "${taskText}" (trong "${plan.title}")`);
            }
          });
        });
      }
    }

    for (const alert of alerts.slice(0, 10)) {
      const dup = await pool.query(
        'SELECT id FROM notifications WHERE user_id = $1 AND title = $2 LIMIT 1',
        [userId, alert.title]
      );
      if (dup.rows.length > 0) continue;

      const created = await pool.query(
        `INSERT INTO notifications (title, content, message, type, user_id)
         VALUES ($1, $2, $2, 'warning', $3)
         RETURNING id`,
        [alert.title, alert.content, userId]
      );
      await pool.query(
        `INSERT INTO user_notifications (user_id, notification_id, is_read)
         VALUES ($1, $2, FALSE)
         ON CONFLICT (user_id, notification_id) DO NOTHING`,
        [userId, created.rows[0].id]
      );
    }
  } catch (err) {
    console.warn('[Deadline Reminder Sync]:', err.message);
  }
};

/**
 * Lấy danh sách thông báo cho sinh viên hiện tại (dùng bảng user_notifications để theo dõi is_read riêng theo từng user)
 * GET /api/notifications
 */
const getMyNotifications = async (req, res, next) => {
  try {
    const userId = req.user.id;
    await syncDeadlineNotifications(userId);
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
    const offset = (page - 1) * limit;

    const visibilityCondition = '(n.user_id IS NULL OR n.user_id = $1 OR un.user_id = $1)';

    const [countResult, unreadCountResult, listResult] = await Promise.all([
      pool.query(
        `SELECT COUNT(*)::int AS total
         FROM notifications n
         LEFT JOIN user_notifications un ON un.notification_id = n.id AND un.user_id = $1
         WHERE ${visibilityCondition}`,
        [userId]
      ),
      pool.query(
        `SELECT COUNT(*)::int AS unread
         FROM notifications n
         LEFT JOIN user_notifications un ON un.notification_id = n.id AND un.user_id = $1
         WHERE ${visibilityCondition} AND COALESCE(un.is_read, FALSE) = FALSE`,
        [userId]
      ),
      pool.query(
        `SELECT
           n.id,
           n.title,
           COALESCE(NULLIF(n.content, ''), n.message) AS content,
           COALESCE(NULLIF(n.content, ''), n.message) AS message,
           n.type,
           COALESCE(un.is_read, FALSE) AS is_read,
           un.read_at,
           n.created_at,
           CASE WHEN n.user_id IS NULL THEN TRUE ELSE FALSE END AS is_broadcast
         FROM notifications n
         LEFT JOIN user_notifications un ON un.notification_id = n.id AND un.user_id = $1
         WHERE ${visibilityCondition}
         ORDER BY n.created_at DESC
         LIMIT $2 OFFSET $3`,
        [userId, limit, offset]
      ),
    ]);

    const total = countResult.rows[0]?.total || 0;
    const unread = unreadCountResult.rows[0]?.unread || 0;

    return res.status(200).json({
      success: true,
      data: {
        notifications: listResult.rows,
        unread_count: unread,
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
 * Đánh dấu 1 thông báo đã đọc cho người dùng hiện tại
 * PUT /api/notifications/:id/read
 */
const markAsRead = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const id = parseInt(req.params.id, 10);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ success: false, message: 'ID thông báo không hợp lệ.' });
    }

    const exists = await pool.query(
      `SELECT n.id
       FROM notifications n
       LEFT JOIN user_notifications un ON un.notification_id = n.id AND un.user_id = $2
       WHERE n.id = $1 AND (n.user_id IS NULL OR n.user_id = $2 OR un.user_id = $2)`,
      [id, userId]
    );
    if (!exists.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy thông báo.' });
    }

    await pool.query(
      `INSERT INTO user_notifications (user_id, notification_id, is_read, read_at)
       VALUES ($1, $2, TRUE, CURRENT_TIMESTAMP)
       ON CONFLICT (user_id, notification_id)
       DO UPDATE SET is_read = TRUE, read_at = CURRENT_TIMESTAMP`,
      [userId, id]
    );

    return res.status(200).json({
      success: true,
      message: 'Đã đánh dấu thông báo là đã đọc.',
      data: { id, is_read: true },
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Đánh dấu tất cả thông báo đã đọc cho người dùng hiện tại
 * PUT /api/notifications/read-all
 */
const markAllAsRead = async (req, res, next) => {
  try {
    const userId = req.user.id;
    await pool.query(
      `INSERT INTO user_notifications (user_id, notification_id, is_read, read_at)
       SELECT $1, n.id, TRUE, CURRENT_TIMESTAMP
       FROM notifications n
       WHERE n.user_id IS NULL OR n.user_id = $1
       ON CONFLICT (user_id, notification_id)
       DO UPDATE SET is_read = TRUE, read_at = CURRENT_TIMESTAMP`,
      [userId]
    );

    return res.status(200).json({
      success: true,
      message: 'Đã đánh dấu tất cả thông báo là đã đọc.',
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getMyNotifications,
  markAsRead,
  markAllAsRead,
};
