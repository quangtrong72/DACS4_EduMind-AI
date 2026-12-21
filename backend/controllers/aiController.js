const { pool } = require('../config/db');
const {
  explainConcept,
  solveHomework,
  generateStudyPlan,
  streamDirectOllama,
} = require('../services/aiService');

const initSse = (res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
  res.write(': connected\n\n');
  const heartbeat = setInterval(() => {
    if (!res.writableEnded) {
      res.write(': ping\n\n');
    } else {
      clearInterval(heartbeat);
    }
  }, 8000);
  const stopHeartbeat = () => clearInterval(heartbeat);
  res.on('close', stopHeartbeat);
  res.on('finish', stopHeartbeat);
};

const writeSseEvent = (res, payload) => {
  if (!res.writableEnded) {
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  }
};

const isValidDateStr = (val) => (
  typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim()) && !Number.isNaN(Date.parse(val.trim()))
);

const handleExplain = async (req, res, next) => {
  try {
    const { concept, level = 'student' } = req.body || {};
    if (typeof concept !== 'string' || !concept.trim() || concept.trim().length > 1000) {
      return res.status(400).json({ success: false, message: 'Khái niệm cần giải thích phải dài từ 1 đến 1.000 ký tự.' });
    }
    if (!['simple', 'student', 'expert', 'analogy'].includes(level)) {
      return res.status(400).json({ success: false, message: 'Cấp độ giải thích không hợp lệ.' });
    }

    const explanation = await explainConcept(concept.trim(), level);
    let recordId = null;
    if (req.user?.id) {
      const savedRecord = await pool.query(
        'INSERT INTO study_records (user_id, activity_type, details) VALUES ($1, $2, $3::jsonb) RETURNING id',
        [req.user.id, 'explain', JSON.stringify({ concept: concept.trim(), level, explanation })]
      );
      recordId = savedRecord.rows[0]?.id || null;
    }
    return res.status(200).json({ success: true, data: { id: recordId, concept: concept.trim(), level, explanation } });
  } catch (error) {
    return next(error);
  }
};

const handleSolveExercise = async (req, res, next) => {
  try {
    const { problem, subject = '' } = req.body || {};
    if (typeof problem !== 'string' || !problem.trim() || problem.trim().length > 12000 ||
        typeof subject !== 'string' || subject.length > 200) {
      return res.status(400).json({ success: false, message: 'Đề bài hoặc môn học không hợp lệ.' });
    }
    const solution = await solveHomework(problem.trim(), subject.trim());
    let recordId = null;
    if (req.user?.id) {
      const savedRecord = await pool.query(
        'INSERT INTO study_records (user_id, activity_type, details) VALUES ($1, $2, $3::jsonb) RETURNING id',
        [req.user.id, 'solve', JSON.stringify({ problem: problem.trim(), subject: subject.trim(), solution })]
      );
      recordId = savedRecord.rows[0]?.id || null;
    }
    return res.status(200).json({ success: true, data: { id: recordId, problem: problem.trim(), subject: subject.trim(), solution } });
  } catch (error) {
    return next(error);
  }
};

const handleCreateStudyPlan = async (req, res, next) => {
  try {
    const {
      subject_id: subjectId,
      subjectName,
      goal = '',
      durationDays = 7,
      hoursPerDay = 2,
      currentLevel = 'Cơ bản',
      deadline = null,
    } = req.body || {};
    const days = Number(durationDays);
    const hours = Number(hoursPerDay);
    if (typeof subjectName !== 'string' || !subjectName.trim() || subjectName.trim().length > 200 ||
        !Number.isInteger(days) || days < 1 || days > 30 ||
        !Number.isFinite(hours) || hours <= 0 || hours > 12 ||
        typeof goal !== 'string' || goal.length > 500 ||
        typeof currentLevel !== 'string' || currentLevel.length > 100) {
      return res.status(400).json({ success: false, message: 'Thông tin môn học hoặc thời lượng kế hoạch không hợp lệ.' });
    }

    let cleanDeadline = null;
    if (deadline !== null && deadline !== undefined && deadline !== '') {
      if (!isValidDateStr(deadline)) {
        return res.status(400).json({ success: false, message: 'Định dạng deadline không hợp lệ (YYYY-MM-DD).' });
      }
      cleanDeadline = deadline.trim();
    }

    const userId = req.user?.id || null;
    const cleanSubjectId = subjectId === undefined || subjectId === null || subjectId === '' ? null : Number(subjectId);
    if (cleanSubjectId !== null) {
      if (!Number.isSafeInteger(cleanSubjectId) || cleanSubjectId < 1) {
        return res.status(400).json({ success: false, message: 'ID môn học không hợp lệ.' });
      }
      const subject = await pool.query(
        'SELECT id FROM subjects WHERE id = $1 AND user_id IS NOT DISTINCT FROM $2',
        [cleanSubjectId, userId]
      );
      if (!subject.rows.length) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy môn học thuộc tài khoản hiện tại.' });
      }
    }

    const plan = await generateStudyPlan({
      subjectName: subjectName.trim(),
      goal: goal.trim(),
      durationDays: days,
      hoursPerDay: hours,
      currentLevel: currentLevel.trim(),
    });
    if (!plan || typeof plan !== 'object' || !Array.isArray(plan.days) || plan.days.length !== days ||
        plan.days.some((day) => !day || typeof day.theme !== 'string' || !Array.isArray(day.tasks) ||
          day.tasks.length === 0 || day.tasks.some((task) => typeof task !== 'string' || !task.trim()))) {
      return res.status(502).json({ success: false, message: 'AI trả về kế hoạch không đầy đủ; vui lòng thử lại.' });
    }
    const totalTasks = plan.days.reduce((total, day) => total + day.tasks.length, 0);
    const result = await pool.query(
      `INSERT INTO study_plans
         (user_id, subject_id, title, target_goal, duration_days, deadline, plan_schedule, completed_tasks, total_tasks)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 0, $8)
       RETURNING *`,
      [
        userId,
        cleanSubjectId,
        typeof plan.title === 'string' && plan.title.trim() ? plan.title.trim() : `Lộ trình học ${subjectName.trim()}`,
        goal.trim() || 'Nắm vững kiến thức và đạt điểm cao',
        days,
        cleanDeadline,
        JSON.stringify(plan),
        totalTasks,
      ]
    );
    return res.status(201).json({ success: true, data: result.rows[0] });
  } catch (error) {
    return next(error);
  }
};

/**
 * Tạo kế hoạch / danh sách nhiệm vụ học tập thủ công kèm deadline
 * POST /api/ai/study-plans/manual
 */
const handleCreateManualPlan = async (req, res, next) => {
  try {
    const {
      title,
      subject_id: subjectId = null,
      goal = '',
      deadline = null,
      tasks = [],
    } = req.body || {};

    if (typeof title !== 'string' || !title.trim() || title.trim().length > 255) {
      return res.status(400).json({ success: false, message: 'Tên kế hoạch học tập là bắt buộc (tối đa 255 ký tự).' });
    }
    if (typeof goal !== 'string' || goal.length > 500) {
      return res.status(400).json({ success: false, message: 'Mục tiêu không hợp lệ.' });
    }
    if (!Array.isArray(tasks) || tasks.length === 0 || tasks.length > 100) {
      return res.status(400).json({ success: false, message: 'Vui lòng thêm ít nhất 1 nhiệm vụ học tập.' });
    }

    let cleanDeadline = null;
    if (deadline !== null && deadline !== undefined && deadline !== '') {
      if (!isValidDateStr(deadline)) {
        return res.status(400).json({ success: false, message: 'Hạn hoàn thành (deadline) không hợp lệ.' });
      }
      cleanDeadline = deadline.trim();
    }

    const cleanTasks = [];
    for (const item of tasks) {
      const text = typeof item === 'string' ? item.trim() : typeof item?.text === 'string' ? item.text.trim() : '';
      const taskDeadline = typeof item === 'object' && item?.deadline ? String(item.deadline).trim() : null;
      if (!text || text.length > 500) {
        return res.status(400).json({ success: false, message: 'Nội dung nhiệm vụ không được để trống (tối đa 500 ký tự).' });
      }
      if (taskDeadline && !isValidDateStr(taskDeadline)) {
        return res.status(400).json({ success: false, message: 'Deadline của nhiệm vụ không hợp lệ.' });
      }
      cleanTasks.push(taskDeadline ? { text, deadline: taskDeadline } : text);
    }

    const userId = req.user.id;
    let cleanSubjectId = null;
    if (subjectId !== null && subjectId !== undefined && subjectId !== '') {
      cleanSubjectId = Number(subjectId);
      if (!Number.isSafeInteger(cleanSubjectId) || cleanSubjectId < 1) {
        return res.status(400).json({ success: false, message: 'ID môn học không hợp lệ.' });
      }
      const subject = await pool.query(
        'SELECT id FROM subjects WHERE id = $1 AND user_id = $2',
        [cleanSubjectId, userId]
      );
      if (!subject.rows.length) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy môn học thuộc tài khoản hiện tại.' });
      }
    }

    const planSchedule = {
      title: title.trim(),
      is_manual: true,
      days: [
        {
          day: 1,
          theme: 'Danh sách nhiệm vụ học tập',
          tasks: cleanTasks,
        },
      ],
    };

    const result = await pool.query(
      `INSERT INTO study_plans
         (user_id, subject_id, title, target_goal, duration_days, deadline, plan_schedule, completed_tasks, total_tasks)
       VALUES ($1, $2, $3, $4, 1, $5, $6, 0, $7)
       RETURNING *`,
      [
        userId,
        cleanSubjectId,
        title.trim(),
        goal.trim() || 'Hoàn thành nhiệm vụ đúng hạn',
        cleanDeadline,
        JSON.stringify(planSchedule),
        cleanTasks.length,
      ]
    );
    return res.status(201).json({ success: true, data: { ...result.rows[0], task_states: {} } });
  } catch (error) {
    return next(error);
  }
};

/**
 * Thêm nhiệm vụ mới (kèm deadline tùy chọn) vào kế hoạch học tập hiện có
 * POST /api/ai/study-plans/:id/tasks
 */
const handleAddPlanTask = async (req, res, next) => {
  try {
    const planId = Number(req.params.id);
    const { text, deadline = null, dayIndex = 0 } = req.body || {};
    const targetDayIndex = Number(dayIndex);

    if (!Number.isSafeInteger(planId) || planId < 1 ||
        !Number.isSafeInteger(targetDayIndex) || targetDayIndex < 0 ||
        typeof text !== 'string' || !text.trim() || text.trim().length > 500) {
      return res.status(400).json({ success: false, message: 'Nội dung nhiệm vụ hoặc kế hoạch không hợp lệ.' });
    }

    let cleanTaskDeadline = null;
    if (deadline !== null && deadline !== undefined && deadline !== '') {
      if (!isValidDateStr(deadline)) {
        return res.status(400).json({ success: false, message: 'Deadline của nhiệm vụ không hợp lệ.' });
      }
      cleanTaskDeadline = deadline.trim();
    }

    const existing = await pool.query(
      'SELECT * FROM study_plans WHERE id = $1 AND user_id = $2',
      [planId, req.user.id]
    );
    if (!existing.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy kế hoạch học tập.' });
    }

    const planRow = existing.rows[0];
    const schedule = planRow.plan_schedule && typeof planRow.plan_schedule === 'object'
      ? { ...planRow.plan_schedule }
      : { days: [] };
    const days = Array.isArray(schedule.days) ? [...schedule.days] : [];

    if (!days.length) {
      days.push({ day: 1, theme: 'Danh sách nhiệm vụ', tasks: [] });
    }
    const idx = Math.min(targetDayIndex, days.length - 1);
    const dayObj = { ...days[idx], tasks: [...(days[idx].tasks || [])] };
    dayObj.tasks.push(cleanTaskDeadline ? { text: text.trim(), deadline: cleanTaskDeadline } : text.trim());
    days[idx] = dayObj;
    schedule.days = days;

    const totalTasks = days.reduce((sum, d) => sum + (Array.isArray(d.tasks) ? d.tasks.length : 0), 0);

    const updated = await pool.query(
      `UPDATE study_plans
       SET plan_schedule = $1::jsonb, total_tasks = $2
       WHERE id = $3 AND user_id = $4
       RETURNING *`,
      [JSON.stringify(schedule), totalTasks, planId, req.user.id]
    );

    return res.status(200).json({ success: true, data: updated.rows[0] });
  } catch (error) {
    return next(error);
  }
};

/**
 * Cập nhật deadline cho kế hoạch học tập
 * PATCH /api/ai/study-plans/:id/deadline
 */
const handleUpdatePlanDeadline = async (req, res, next) => {
  try {
    const planId = Number(req.params.id);
    const { deadline = null } = req.body || {};
    if (!Number.isSafeInteger(planId) || planId < 1) {
      return res.status(400).json({ success: false, message: 'ID kế hoạch không hợp lệ.' });
    }

    let cleanDeadline = null;
    if (deadline !== null && deadline !== undefined && deadline !== '') {
      if (!isValidDateStr(deadline)) {
        return res.status(400).json({ success: false, message: 'Định dạng deadline không hợp lệ (YYYY-MM-DD).' });
      }
      cleanDeadline = deadline.trim();
    }

    const result = await pool.query(
      `UPDATE study_plans SET deadline = $1
       WHERE id = $2 AND user_id = $3
       RETURNING id, deadline`,
      [cleanDeadline, planId, req.user.id]
    );
    if (!result.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy kế hoạch học tập.' });
    }
    return res.status(200).json({ success: true, data: result.rows[0] });
  } catch (error) {
    return next(error);
  }
};

const handleGetStudyPlans = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT p.*,
              s.name AS subject_name, s.code AS subject_code,
              COALESCE((
                SELECT jsonb_object_agg(t.day_index::text || '-' || t.task_index::text, t.completed)
                FROM study_plan_tasks t WHERE t.plan_id = p.id
              ), '{}'::jsonb) AS task_states
       FROM study_plans p
       LEFT JOIN subjects s ON s.id = p.subject_id
       WHERE p.user_id IS NOT DISTINCT FROM $1
       ORDER BY p.created_at DESC`,
      [req.user?.id || null]
    );
    return res.status(200).json({ success: true, count: result.rows.length, data: result.rows });
  } catch (error) {
    return next(error);
  }
};

const handleUpdatePlanTask = async (req, res, next) => {
  let client;
  let transactionOpen = false;
  try {
    const planId = Number(req.params.id);
    const dayIndex = Number(req.params.dayIndex);
    const taskIndex = Number(req.params.taskIndex);
    const { completed } = req.body || {};
    if (![planId, dayIndex, taskIndex].every(Number.isSafeInteger) ||
        planId < 1 || dayIndex < 0 || taskIndex < 0 || typeof completed !== 'boolean') {
      return res.status(400).json({ success: false, message: 'Thông tin nhiệm vụ học tập không hợp lệ.' });
    }

    client = await pool.connect();
    await client.query('BEGIN');
    transactionOpen = true;
    const planResult = await client.query(
      'SELECT plan_schedule FROM study_plans WHERE id = $1 AND user_id IS NOT DISTINCT FROM $2 FOR UPDATE',
      [planId, req.user?.id || null]
    );
    const days = planResult.rows[0]?.plan_schedule?.days;
    if (!Array.isArray(days) || !Array.isArray(days[dayIndex]?.tasks) || taskIndex >= days[dayIndex].tasks.length) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      return res.status(404).json({ success: false, message: 'Không tìm thấy kế hoạch hoặc nhiệm vụ.' });
    }
    await client.query(
      `INSERT INTO study_plan_tasks (plan_id, day_index, task_index, completed)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (plan_id, day_index, task_index) DO UPDATE SET completed = EXCLUDED.completed`,
      [planId, dayIndex, taskIndex, completed]
    );
    const result = await client.query(
      `UPDATE study_plans SET completed_tasks = (
         SELECT COUNT(*)::int FROM study_plan_tasks WHERE plan_id = $1 AND completed = TRUE
       ) WHERE id = $1 RETURNING id, completed_tasks, total_tasks`,
      [planId]
    );
    await client.query('COMMIT');
    transactionOpen = false;
    return res.status(200).json({ success: true, data: result.rows[0] });
  } catch (error) {
    if (client && transactionOpen) await client.query('ROLLBACK');
    return next(error);
  } finally {
    if (client) client.release();
  }
};

const handleDeleteStudyPlan = async (req, res, next) => {
  try {
    const planId = Number(req.params.id);
    if (!Number.isSafeInteger(planId) || planId < 1) {
      return res.status(400).json({ success: false, message: 'ID kế hoạch không hợp lệ.' });
    }
    const result = await pool.query(
      'DELETE FROM study_plans WHERE id = $1 AND user_id IS NOT DISTINCT FROM $2 RETURNING id',
      [planId, req.user?.id || null]
    );
    if (!result.rows.length) return res.status(404).json({ success: false, message: 'Không tìm thấy kế hoạch học tập.' });
    return res.status(200).json({ success: true, data: { id: result.rows[0].id } });
  } catch (error) {
    return next(error);
  }
};

/**
 * Lấy lịch sử giải bài tập & giải thích kiến thức từ study_records
 * GET /api/ai/solver-history
 */
const handleGetSolverHistory = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, activity_type, details, created_at
       FROM study_records
       WHERE user_id = $1 AND activity_type IN ('solve', 'explain')
       ORDER BY created_at DESC
       LIMIT 30`,
      [req.user.id]
    );
    return res.status(200).json({
      success: true,
      count: result.rows.length,
      data: result.rows,
    });
  } catch (error) {
    return next(error);
  }
};

/**
 * Xóa một mục lịch sử giải bài tập
 * DELETE /api/ai/solver-history/:id
 */
const handleDeleteSolverHistory = async (req, res, next) => {
  try {
    const recordId = Number(req.params.id);
    if (!Number.isSafeInteger(recordId) || recordId < 1) {
      return res.status(400).json({ success: false, message: 'ID lịch sử không hợp lệ.' });
    }
    const result = await pool.query(
      `DELETE FROM study_records
       WHERE id = $1 AND user_id = $2 AND activity_type IN ('solve', 'explain')
       RETURNING id`,
      [recordId, req.user.id]
    );
    if (!result.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy lịch sử bài tập.' });
    }
    return res.status(200).json({ success: true, message: 'Đã xóa mục lịch sử.', data: { id: recordId } });
  } catch (error) {
    return next(error);
  }
};

/**
 * Giải bài tập dạng Streaming (SSE)
 * POST /api/ai/solve-exercise/stream
 */
const handleSolveExerciseStream = async (req, res, next) => {
  try {
    const { problem, subject = '' } = req.body || {};
    if (typeof problem !== 'string' || !problem.trim() || problem.trim().length > 12000 ||
        typeof subject !== 'string' || subject.length > 200) {
      return res.status(400).json({ success: false, message: 'Đề bài hoặc môn học không hợp lệ.' });
    }

    initSse(res);
    const prompt = `Bạn là Giáo sư kiêm Trợ lý giải bài tập EduMind AI.

Môn học: ${subject.trim() || 'Khoa học kỹ thuật / Đại cương'}
--- ĐỀ BÀI ---
${problem.trim()}
--------------

HƯỚNG DẪN GIẢI (Markdown tiếng Việt):
## 📋 Phân tích đề bài
(Tóm tắt dữ kiện đã cho và điều cần tìm)

## 📐 Kiến thức & Công thức áp dụng
(Nêu rõ định lý, công thức, thuật toán cần dùng)

## 🔢 Các bước giải chi tiết
- **Bước 1:** ...
- **Bước 2:** ...
- **Bước 3:** ...

## ✅ Đáp số
(Kết quả cuối cùng, in đậm rõ ràng)

## 💡 Kiểm tra & Mẹo nhớ
(Cách kiểm tra kết quả và lưu ý tránh sai)

BẮT ĐẦU GIẢI:`;

    const solution = await streamDirectOllama(
      prompt,
      { temperature: 0.4, num_predict: 1800 },
      (token) => writeSseEvent(res, { token })
    );

    let recordId = null;
    if (req.user?.id) {
      const saved = await pool.query(
        'INSERT INTO study_records (user_id, activity_type, details) VALUES ($1, $2, $3::jsonb) RETURNING id',
        [req.user.id, 'solve', JSON.stringify({ problem: problem.trim(), subject: subject.trim(), solution })]
      );
      recordId = saved.rows[0]?.id || null;
    }

    writeSseEvent(res, { done: true, id: recordId, solution });
    return res.end();
  } catch (error) {
    if (res.headersSent) {
      writeSseEvent(res, { error: error.message || 'Lỗi khi stream lời giải.' });
      return res.end();
    }
    return next(error);
  }
};

/**
 * Giải thích khái niệm dạng Streaming (SSE)
 * POST /api/ai/explain/stream
 */
const handleExplainStream = async (req, res, next) => {
  try {
    const { concept, level = 'student' } = req.body || {};
    if (typeof concept !== 'string' || !concept.trim() || concept.trim().length > 1000) {
      return res.status(400).json({ success: false, message: 'Khái niệm cần giải thích phải dài từ 1 đến 1.000 ký tự.' });
    }
    if (!['simple', 'student', 'expert', 'analogy'].includes(level)) {
      return res.status(400).json({ success: false, message: 'Cấp độ giải thích không hợp lệ.' });
    }

    const levelMap = {
      simple: 'theo phong cách ELI5 (giải thích như cho học sinh cấp 2), dùng từ ngữ mộc mạc, gần gũi',
      expert: 'theo mức độ Chuyên Gia/Kỹ Sư: đi sâu vào bản chất kỹ thuật, kiến trúc và tối ưu hóa',
      analogy: 'thông qua một Ẩn dụ thực tế (Analogy) hoặc ví dụ đời thường sinh động',
      student: 'theo mức độ Sinh Viên Đại Học: đầy đủ định nghĩa chuẩn, ý nghĩa, công thức/nguyên lý và ví dụ',
    };

    initSse(res);
    const prompt = `Bạn là chuyên gia sư phạm và Trợ lý AI EduMind. Hãy giải thích chủ đề sau: "${concept.trim()}"

CẤP ĐỘ GIẢI THÍCH: ${levelMap[level] || levelMap.student}

CẤU TRÚC PHẢN HỒI (Markdown tiếng Việt):
## 📌 Định nghĩa cốt lõi
## 🔍 Giải thích chi tiết
## 💡 Ví dụ minh họa
## ✅ Tổng kết

BẮT ĐẦU:`;

    const explanation = await streamDirectOllama(
      prompt,
      { temperature: 0.6, num_predict: 1600 },
      (token) => writeSseEvent(res, { token })
    );

    let recordId = null;
    if (req.user?.id) {
      const saved = await pool.query(
        'INSERT INTO study_records (user_id, activity_type, details) VALUES ($1, $2, $3::jsonb) RETURNING id',
        [req.user.id, 'explain', JSON.stringify({ concept: concept.trim(), level, explanation })]
      );
      recordId = saved.rows[0]?.id || null;
    }

    writeSseEvent(res, { done: true, id: recordId, explanation });
    return res.end();
  } catch (error) {
    if (res.headersSent) {
      writeSseEvent(res, { error: error.message || 'Lỗi khi stream giải thích.' });
      return res.end();
    }
    return next(error);
  }
};

module.exports = {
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
};
