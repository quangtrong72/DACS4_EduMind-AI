const bcrypt = require('bcryptjs');
const { pool } = require('./db');

const initDatabase = async () => {
  const createTablesQuery = `
    -- 1. Bảng người dùng (users)
    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      name VARCHAR(150) NOT NULL,
      email VARCHAR(150) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      avatar VARCHAR(500),
      school VARCHAR(200) DEFAULT 'Đại học Quốc Gia',
      major VARCHAR(200) DEFAULT 'Công nghệ thông tin',
      target_gpa VARCHAR(50) DEFAULT '3.6 / 4.0',
      role VARCHAR(50) NOT NULL DEFAULT 'student',
      status VARCHAR(50) NOT NULL DEFAULT 'active',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(50) NOT NULL DEFAULT 'student';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS status VARCHAR(50) NOT NULL DEFAULT 'active';

    -- 2. Bảng môn học (subjects)
    CREATE TABLE IF NOT EXISTS subjects (
      id SERIAL PRIMARY KEY,
      user_id INT REFERENCES users(id) ON DELETE CASCADE,
      code VARCHAR(50) NOT NULL,
      name VARCHAR(255) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    ALTER TABLE subjects ADD COLUMN IF NOT EXISTS user_id INT REFERENCES users(id) ON DELETE CASCADE;

    -- 3. Bảng tài liệu học tập (documents)
    CREATE TABLE IF NOT EXISTS documents (
      id SERIAL PRIMARY KEY,
      subject_id INT REFERENCES subjects(id) ON DELETE CASCADE,
      file_name VARCHAR(255) NOT NULL,
      file_path VARCHAR(500) NOT NULL,
      file_size INT,
      content TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    ALTER TABLE documents ADD COLUMN IF NOT EXISTS content TEXT;

    -- 4. Bảng lịch sử trò chuyện AI (chat_histories)
    CREATE TABLE IF NOT EXISTS chat_histories (
      id SERIAL PRIMARY KEY,
      subject_id INT REFERENCES subjects(id) ON DELETE CASCADE,
      document_id INT REFERENCES documents(id) ON DELETE CASCADE,
      question TEXT NOT NULL,
      answer TEXT NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    ALTER TABLE chat_histories ADD COLUMN IF NOT EXISTS document_id INT REFERENCES documents(id) ON DELETE CASCADE;
    ALTER TABLE chat_histories ADD COLUMN IF NOT EXISTS sources JSONB NOT NULL DEFAULT '[]'::jsonb;

    -- 5. Bảng kế hoạch học tập cá nhân hóa (study_plans)
    CREATE TABLE IF NOT EXISTS study_plans (
      id SERIAL PRIMARY KEY,
      user_id INT REFERENCES users(id) ON DELETE CASCADE,
      subject_id INT REFERENCES subjects(id) ON DELETE CASCADE,
      title VARCHAR(255) NOT NULL,
      target_goal VARCHAR(255),
      duration_days INT DEFAULT 7,
      deadline DATE,
      plan_schedule JSONB,
      completed_tasks INT DEFAULT 0,
      total_tasks INT DEFAULT 0,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    ALTER TABLE study_plans ADD COLUMN IF NOT EXISTS deadline DATE;

    -- 6. Bảng nhật ký & tiến độ học tập (study_records)
    CREATE TABLE IF NOT EXISTS study_records (
      id SERIAL PRIMARY KEY,
      user_id INT REFERENCES users(id) ON DELETE CASCADE,
      activity_type VARCHAR(50) NOT NULL,
      details JSONB,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS document_summaries (
      id SERIAL PRIMARY KEY,
      document_id INT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      summary TEXT NOT NULL,
      model_name VARCHAR(150) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS document_chunks (
      id SERIAL PRIMARY KEY,
      document_id INT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      chunk_index INT NOT NULL,
      content TEXT NOT NULL,
      embedding JSONB NOT NULL,
      model_name VARCHAR(150) NOT NULL,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(document_id, chunk_index, model_name)
    );

    CREATE TABLE IF NOT EXISTS quizzes (
      id SERIAL PRIMARY KEY,
      user_id INT REFERENCES users(id) ON DELETE CASCADE,
      subject_id INT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      document_id INT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      quiz_data JSONB NOT NULL,
      model_name VARCHAR(150) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS quiz_attempts (
      id SERIAL PRIMARY KEY,
      quiz_id INT REFERENCES quizzes(id) ON DELETE SET NULL,
      user_id INT REFERENCES users(id) ON DELETE CASCADE,
      subject_id INT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      document_id INT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      quiz_data JSONB NOT NULL,
      user_answers JSONB NOT NULL,
      score INT NOT NULL CHECK (score >= 0),
      total INT NOT NULL CHECK (total > 0 AND score <= total),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS essay_quizzes (
      id SERIAL PRIMARY KEY,
      user_id INT REFERENCES users(id) ON DELETE CASCADE,
      subject_id INT NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
      document_id INT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      quiz_data JSONB NOT NULL,
      model_name VARCHAR(150) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS essay_quiz_attempts (
      id SERIAL PRIMARY KEY,
      quiz_id INT NOT NULL REFERENCES essay_quizzes(id) ON DELETE CASCADE,
      user_id INT REFERENCES users(id) ON DELETE CASCADE,
      user_answers JSONB NOT NULL,
      results JSONB NOT NULL,
      score NUMERIC(6, 2) NOT NULL CHECK (score >= 0),
      total_score NUMERIC(6, 2) NOT NULL CHECK (total_score > 0 AND score <= total_score),
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS study_plan_tasks (
      id SERIAL PRIMARY KEY,
      plan_id INT NOT NULL REFERENCES study_plans(id) ON DELETE CASCADE,
      day_index INT NOT NULL CHECK (day_index >= 0),
      task_index INT NOT NULL CHECK (task_index >= 0),
      completed BOOLEAN NOT NULL DEFAULT FALSE,
      UNIQUE(plan_id, day_index, task_index)
    );

    CREATE TABLE IF NOT EXISTS notes (
      id SERIAL PRIMARY KEY,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject_id INT REFERENCES subjects(id) ON DELETE SET NULL,
      title VARCHAR(200) NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- 12. Bảng thông báo (notifications)
    CREATE TABLE IF NOT EXISTS notifications (
      id SERIAL PRIMARY KEY,
      title VARCHAR(255) NOT NULL,
      content TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL DEFAULT '',
      type VARCHAR(50) NOT NULL DEFAULT 'info',
      user_id INT REFERENCES users(id) ON DELETE CASCADE,
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    ALTER TABLE notifications ADD COLUMN IF NOT EXISTS content TEXT NOT NULL DEFAULT '';
    ALTER TABLE notifications ADD COLUMN IF NOT EXISTS message TEXT NOT NULL DEFAULT '';
    ALTER TABLE notifications ADD COLUMN IF NOT EXISTS type VARCHAR(50) NOT NULL DEFAULT 'info';
    ALTER TABLE notifications ADD COLUMN IF NOT EXISTS is_read BOOLEAN NOT NULL DEFAULT FALSE;
    UPDATE notifications SET content = message WHERE (content IS NULL OR content = '') AND message <> '';

    -- 13. Bảng trạng thái đọc thông báo theo từng người dùng (user_notifications)
    CREATE TABLE IF NOT EXISTS user_notifications (
      id SERIAL PRIMARY KEY,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      notification_id INT NOT NULL REFERENCES notifications(id) ON DELETE CASCADE,
      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      read_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, notification_id)
    );

    -- 14. Bảng lưu trữ bộ thẻ Flashcard (flashcard_sets)
    CREATE TABLE IF NOT EXISTS flashcard_sets (
      id SERIAL PRIMARY KEY,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      subject_id INT REFERENCES subjects(id) ON DELETE CASCADE,
      document_id INT REFERENCES documents(id) ON DELETE CASCADE,
      title VARCHAR(255) NOT NULL,
      cards JSONB NOT NULL DEFAULT '[]'::jsonb,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- 15. Bảng mã đặt lại mật khẩu (password_reset_tokens - hiệu lực 15 phút)
    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id SERIAL PRIMARY KEY,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash VARCHAR(128) NOT NULL,
      issued_by INT REFERENCES users(id) ON DELETE SET NULL,
      expires_at TIMESTAMP NOT NULL,
      used BOOLEAN NOT NULL DEFAULT FALSE,
      used_at TIMESTAMP,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- 16. Bảng nhật ký quản trị (audit_logs)
    CREATE TABLE IF NOT EXISTS audit_logs (
      id SERIAL PRIMARY KEY,
      admin_id INT REFERENCES users(id) ON DELETE SET NULL,
      action VARCHAR(100) NOT NULL,
      target_type VARCHAR(50),
      target_id VARCHAR(100),
      details JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    -- 17. Bảng kho tài liệu & đề thi chia sẻ cộng đồng (shared_resources)
    CREATE TABLE IF NOT EXISTS shared_resources (
      id SERIAL PRIMARY KEY,
      user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title VARCHAR(255) NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category VARCHAR(50) NOT NULL DEFAULT 'study_material',
      subject_name VARCHAR(200) NOT NULL,
      academic_year VARCHAR(20),
      semester VARCHAR(50),
      file_name VARCHAR(255) NOT NULL,
      file_path VARCHAR(500) NOT NULL,
      file_size INT NOT NULL DEFAULT 0,
      content TEXT NOT NULL DEFAULT '',
      status VARCHAR(30) NOT NULL DEFAULT 'pending',
      reviewed_by INT REFERENCES users(id) ON DELETE SET NULL,
      reviewed_at TIMESTAMP,
      reject_reason TEXT,
      download_count INT NOT NULL DEFAULT 0,
      save_count INT NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    ALTER TABLE quiz_attempts ADD COLUMN IF NOT EXISTS quiz_id INT REFERENCES quizzes(id) ON DELETE SET NULL;

    CREATE INDEX IF NOT EXISTS idx_users_role_status ON users(role, status);
    CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_notifications_unread ON notifications(user_id, is_read) WHERE is_read = FALSE;
    CREATE INDEX IF NOT EXISTS idx_user_notifications_user_read ON user_notifications(user_id, is_read);
    CREATE INDEX IF NOT EXISTS idx_flashcard_sets_user_subject ON flashcard_sets(user_id, subject_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user ON password_reset_tokens(user_id, used, expires_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_logs_action_created ON audit_logs(action, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_shared_resources_status_created ON shared_resources(status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_shared_resources_filter ON shared_resources(status, category, academic_year);
    CREATE INDEX IF NOT EXISTS idx_shared_resources_user ON shared_resources(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_document_chunks_document ON document_chunks(document_id);
    CREATE INDEX IF NOT EXISTS idx_quiz_attempts_subject_user ON quiz_attempts(subject_id, user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_quizzes_document_user ON quizzes(document_id, user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_essay_quizzes_document_user ON essay_quizzes(document_id, user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_essay_quiz_attempts_quiz_user ON essay_quiz_attempts(quiz_id, user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_study_plan_tasks_plan ON study_plan_tasks(plan_id);
    CREATE INDEX IF NOT EXISTS idx_notes_user_updated ON notes(user_id, updated_at DESC);
  `;

  try {
    console.log('[Database] Checking & initializing tables...');
    await pool.query(createTablesQuery);
    console.log('[Database] All tables initialized successfully.');

    // Tạo tài khoản Admin mặc định nếu hệ thống chưa có Admin nào
    const adminCheck = await pool.query("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
    if (adminCheck.rows.length === 0) {
      const defaultAdminEmail = process.env.DEFAULT_ADMIN_EMAIL || 'admin@edumind.vn';
      const defaultAdminPassword = process.env.DEFAULT_ADMIN_PASSWORD || 'Admin@123';
      const existingUser = await pool.query('SELECT id FROM users WHERE email = $1', [defaultAdminEmail]);

      if (existingUser.rows.length > 0) {
        await pool.query("UPDATE users SET role = 'admin', status = 'active' WHERE id = $1", [existingUser.rows[0].id]);
      } else {
        const passwordHash = await bcrypt.hash(defaultAdminPassword, 12);
        await pool.query(
          `INSERT INTO users (name, email, password_hash, school, major, role, status)
           VALUES ($1, $2, $3, $4, $5, 'admin', 'active')`,
          ['Quản trị viên EduMind', defaultAdminEmail, passwordHash, 'EduMind System', 'Quản trị hệ thống']
        );
      }
      console.log(`[Database] Default admin ready: ${defaultAdminEmail}`);
    }
  } catch (error) {
    console.error('[Database] Error initializing tables:', error.message);
    throw error;
  }
};

module.exports = { initDatabase };
