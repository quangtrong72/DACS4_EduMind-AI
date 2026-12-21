const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });
const fs = require('fs');
const bcrypt = require('bcryptjs');
const { pool } = require('./config/db');
const { initDatabase } = require('./config/initDb');

const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const createPhysicalSampleFile = (filename, content) => {
  const fullPath = path.join(uploadsDir, filename);
  fs.writeFileSync(fullPath, content, 'utf8');
  const stats = fs.statSync(fullPath);
  return { filePath: fullPath, fileSize: stats.size };
};

const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d;
};

const daysFromNowDateStr = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

async function seed() {
  console.log('=== Bắt đầu nạp dữ liệu mẫu (Seed) cho EduMind AI ===');
  await initDatabase();

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Tạo các tài khoản người dùng mẫu
    const adminHash = await bcrypt.hash('Admin@123', 12);
    const studentHash = await bcrypt.hash('123456', 12);

    const sampleUsers = [
      {
        name: 'Quản trị viên EduMind',
        email: 'admin@edumind.vn',
        hash: adminHash,
        school: 'EduMind System',
        major: 'Quản trị hệ thống',
        gpa: '4.0 / 4.0',
        role: 'admin',
        status: 'active',
      },
      {
        name: 'Nguyễn Minh Khôi',
        email: 'sv1@edumind.vn',
        hash: studentHash,
        school: 'ĐH Bách Khoa',
        major: 'Khoa học máy tính',
        gpa: '3.7 / 4.0',
        role: 'student',
        status: 'active',
      },
      {
        name: 'Trần Thị Lan Anh',
        email: 'sv2@edumind.vn',
        hash: studentHash,
        school: 'ĐH Quốc Gia',
        major: 'Công nghệ thông tin',
        gpa: '3.6 / 4.0',
        role: 'student',
        status: 'active',
      },
      {
        name: 'Lê Hoàng Nam',
        email: 'locked@edumind.vn',
        hash: studentHash,
        school: 'ĐH Công nghệ',
        major: 'An toàn thông tin',
        gpa: '3.2 / 4.0',
        role: 'student',
        status: 'locked',
      },
    ];

    const userMap = {};
    for (const u of sampleUsers) {
      const existing = await client.query('SELECT id FROM users WHERE email = $1', [u.email]);
      if (existing.rows.length > 0) {
        const res = await client.query(
          `UPDATE users SET role = $1, status = $2 WHERE id = $3 RETURNING id, email, name, role, status`,
          [u.role, u.status, existing.rows[0].id]
        );
        userMap[u.email] = res.rows[0];
      } else {
        const res = await client.query(
          `INSERT INTO users (name, email, password_hash, school, major, target_gpa, role, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           RETURNING id, email, name, role, status`,
          [u.name, u.email, u.hash, u.school, u.major, u.gpa, u.role, u.status]
        );
        userMap[u.email] = res.rows[0];
      }
    }

    const sv1Id = userMap['sv1@edumind.vn'].id;
    const sv2Id = userMap['sv2@edumind.vn'].id;

    // Kiểm tra thêm tài khoản cá nhân của user (nếu đã đăng ký trước đó)
    const personalRes = await client.query(
      "SELECT id, email FROM users WHERE LOWER(email) = 'tranlequangtrong@gmail.com' LIMIT 1"
    );
    const targetStudentIds = [sv1Id];
    if (personalRes.rows.length > 0 && !targetStudentIds.includes(personalRes.rows[0].id)) {
      targetStudentIds.push(personalRes.rows[0].id);
    }

    // 2. Tạo môn học mẫu cho từng tài khoản mục tiêu (sv1 & tài khoản cá nhân nếu có) + sv2
    const sampleSubjects = [];
    for (const uid of targetStudentIds) {
      sampleSubjects.push(
        { key: `${uid}:INT3306`, userId: uid, code: 'INT3306', name: 'Trí tuệ nhân tạo' },
        { key: `${uid}:DSA201`, userId: uid, code: 'DSA201', name: 'Cấu trúc dữ liệu và Giải thuật' },
        { key: `${uid}:DBI202`, userId: uid, code: 'DBI202', name: 'Hệ quản trị Cơ sở dữ liệu' }
      );
    }
    sampleSubjects.push({ key: `${sv2Id}:OSG202`, userId: sv2Id, code: 'OSG202', name: 'Hệ điều hành' });

    const subjectMap = {};
    for (const s of sampleSubjects) {
      const existing = await client.query(
        'SELECT id, code, name FROM subjects WHERE UPPER(code) = $1 AND user_id = $2',
        [s.code, s.userId]
      );
      if (existing.rows.length > 0) {
        subjectMap[s.key] = existing.rows[0];
      } else {
        const res = await client.query(
          'INSERT INTO subjects (user_id, code, name) VALUES ($1, $2, $3) RETURNING id, code, name',
          [s.userId, s.code, s.name]
        );
        subjectMap[s.key] = res.rows[0];
      }
    }

    // 3. Tạo tài liệu mẫu (kèm file vật lý thật trong uploads/)
    const aiContent = `CHƯƠNG 1: TỔNG QUAN VỀ TRÍ TUỆ NHÂN TẠO (AI)

1. Khái niệm Trí tuệ nhân tạo:
Trí tuệ nhân tạo (Artificial Intelligence - AI) là lĩnh vực khoa học máy tính nghiên cứu cách xây dựng các hệ thống thông minh có khả năng học hỏi, suy luận, nhận thức và giải quyết vấn đề tương tự con người.

2. Các thuật toán tìm kiếm cơ bản:
- Tìm kiếm theo chiều rộng (BFS - Breadth-First Search): Duyệt theo từng mức, sử dụng hàng đợi (Queue). BFS đảm bảo tìm ra đường đi ngắn nhất (ít cạnh nhất) trong đồ thị không trọng số. Độ phức tạp thời gian là O(V + E).
- Tìm kiếm theo chiều sâu (DFS - Depth-First Search): Duyệt sâu nhất có thể theo từng nhánh trước khi quay lui, sử dụng ngăn xếp (Stack) hoặc đệ quy. Độ phức tạp thời gian O(V + E), nhưng không đảm bảo tìm được đường đi ngắn nhất.
- Thuật toán A* (A-Star): Thuật toán tìm kiếm có thông tin sử dụng hàm đánh giá f(n) = g(n) + h(n), trong đó g(n) là chi phí thực tế từ điểm bắt đầu đến nút n, còn h(n) là hàm heuristic ước lượng chi phí từ n tới đích. Nếu h(n) chấp nhận được (admissible), A* luôn tìm được lời giải tối ưu.

3. Học máy (Machine Learning):
Học máy chia làm 3 nhánh chính: Học có giám sát (Supervised Learning - dữ liệu có nhãn), Học không giám sát (Unsupervised Learning - phân cụm dữ liệu không nhãn như K-Means), và Học tăng cường (Reinforcement Learning - tác tử học qua phần thưởng/hình phạt).`;

    const dsaContent = `CHƯƠNG 2: CẤU TRÚC DỮ LIỆU CÂY VÀ ĐỘ PHỨC TẠP THUẬT TOÁN

1. Độ phức tạp Big-O:
- O(1): Truy cập phần tử mảng theo chỉ số, tra cứu bảng băm (trung bình).
- O(log n): Tìm kiếm nhị phân (Binary Search) trên mảng đã sắp xếp, thao tác trên cây cân bằng AVL / Red-Black Tree.
- O(n log n): Các thuật toán sắp xếp hiệu quả như Merge Sort, Heap Sort và Quick Sort (trường hợp trung bình).
- O(n^2): Bubble Sort, Insertion Sort, Selection Sort.

2. Cây tìm kiếm nhị phân (Binary Search Tree - BST):
Trong BST, mọi nút thuộc cây con trái đều có khóa nhỏ hơn nút gốc, và mọi nút thuộc cây con phải có khóa lớn hơn nút gốc. Duyệt trung thứ tự (In-order: Left -> Root -> Right) trên BST cho ra dãy phần tử tăng dần.

3. Thuật toán Dijkstra:
Tìm đường đi ngắn nhất từ một đỉnh nguồn đến tất cả các đỉnh còn lại trên đồ thị có trọng số không âm. Sử dụng hàng đợi ưu tiên (Min-Heap) giúp đạt độ phức tạp O((V + E) log V).`;

    const dbContent = `CHƯƠNG 3: CHUẨN HÓA CƠ SỞ DỮ LIỆU VÀ GIAO DỊCH ACID

1. Các dạng chuẩn cơ bản:
- Dạng chuẩn 1 (1NF): Mọi thuộc tính chỉ chứa giá trị nguyên tố (atomic), không có nhóm lặp.
- Dạng chuẩn 2 (2NF): Đạt 1NF và mọi thuộc tính không khóa phụ thuộc hàm đầy đủ vào toàn bộ khóa chính.
- Dạng chuẩn 3 (3NF): Đạt 2NF và không có phụ thuộc bắc cầu giữa các thuộc tính không khóa.

2. Tính chất ACID của giao dịch (Transaction):
- Atomicity (Tính nguyên tố): Toàn bộ giao dịch thành công hoặc hủy bỏ hoàn toàn (Rollback).
- Consistency (Tính nhất quán): Dữ liệu luôn chuyển từ trạng thái hợp lệ này sang trạng thái hợp lệ khác.
- Isolation (Tính cô lập): Các giao dịch đồng thời không làm sai lệch lẫn nhau.
- Durability (Tính bền vững): Sau khi Commit, dữ liệu được lưu vĩnh viễn ngay cả khi hệ thống gặp sự cố.

3. Chỉ mục (Index):
B-Tree Index giúp tăng tốc câu lệnh SELECT / WHERE từ O(n) xuống O(log n), nhưng sẽ làm chậm nhẹ thao tác INSERT/UPDATE/DELETE do phải cập nhật cây chỉ mục.`;

    const osContent = `CHƯƠNG 1: QUẢN LÝ TIẾN TRÌNH VÀ DEADLOCK TRONG HỆ ĐIỀU HÀNH

1. Tiến trình (Process) và Luồng (Thread):
Tiến trình là một chương trình đang thực thi với không gian bộ nhớ độc lập. Luồng là đơn vị thực thi nhỏ nhất nằm trong tiến trình, chia sẻ chung bộ nhớ heap và tài nguyên mở nhưng có stack riêng.

2. Bốn điều kiện cần để xảy ra Deadlock (Coffman):
- Loại trừ tương hỗ (Mutual Exclusion)
- Giữ và chờ (Hold and Wait)
- Không trưng dụng tài nguyên (No Preemption)
- Chờ đợi vòng tròn (Circular Wait)`;

    const sampleDocs = [];
    for (const uid of targetStudentIds) {
      sampleDocs.push(
        { key: `${uid}:AI`, subjectKey: `${uid}:INT3306`, fileName: 'Chuong1_TongQuan_AI.txt', content: aiContent },
        { key: `${uid}:DSA`, subjectKey: `${uid}:DSA201`, fileName: 'Chuong2_CayNhiPhan_BigO.txt', content: dsaContent },
        { key: `${uid}:DB`, subjectKey: `${uid}:DBI202`, fileName: 'Chuong3_ChuanHoa_ACID.txt', content: dbContent }
      );
    }
    sampleDocs.push({ key: `${sv2Id}:OS`, subjectKey: `${sv2Id}:OSG202`, fileName: 'Chuong1_TienTrinh_Deadlock.txt', content: osContent });

    const docMap = {};
    for (const d of sampleDocs) {
      const sub = subjectMap[d.subjectKey];
      const existing = await client.query(
        'SELECT id, subject_id, file_name FROM documents WHERE subject_id = $1 AND file_name = $2',
        [sub.id, d.fileName]
      );
      if (existing.rows.length > 0) {
        docMap[d.key] = existing.rows[0];
      } else {
        const { filePath, fileSize } = createPhysicalSampleFile(`sample_${sub.id}_${d.fileName}`, d.content);
        const res = await client.query(
          `INSERT INTO documents (subject_id, file_name, file_path, file_size, content)
           VALUES ($1, $2, $3, $4, $5)
           RETURNING id, subject_id, file_name`,
          [sub.id, d.fileName, filePath, fileSize, d.content]
        );
        docMap[d.key] = res.rows[0];
      }
    }

    for (const uid of targetStudentIds) {
      const aiDoc = docMap[`${uid}:AI`];
      const dsaDoc = docMap[`${uid}:DSA`];
      const dbDoc = docMap[`${uid}:DB`];

      // 4. Tóm tắt tài liệu mẫu (document_summaries)
      const existingSummary = await client.query(
        'SELECT id FROM document_summaries WHERE document_id = $1 LIMIT 1',
        [aiDoc.id]
      );
      if (existingSummary.rows.length === 0) {
        await client.query(
          `INSERT INTO document_summaries (document_id, summary, model_name)
           VALUES ($1, $2, $3)`,
          [
            aiDoc.id,
            '### Ý chính cốt lõi Chương 1 - Trí tuệ nhân tạo\n- **Khái niệm AI:** Xây dựng hệ thống có khả năng học hỏi, suy luận và giải quyết vấn đề.\n- **Thuật toán tìm kiếm:** BFS dùng Queue (tối ưu số cạnh), DFS dùng Stack/đệ quy, A* dùng hàm `f(n) = g(n) + h(n)` cho lời giải tối ưu khi heuristic chấp nhận được.\n- **3 nhánh Học máy:** Có giám sát (Supervised), Không giám sát (Unsupervised), và Học tăng cường (Reinforcement Learning).',
            'qwen2.5:3b',
          ]
        );
      }

      // 5. Lịch sử hỏi đáp AI mẫu (chat_histories)
      const existingChats = await client.query(
        'SELECT COUNT(*)::int AS cnt FROM chat_histories WHERE document_id = $1',
        [aiDoc.id]
      );
      if (existingChats.rows[0].cnt === 0) {
        const sampleChats = [
          {
            doc: aiDoc,
            q: 'Thuật toán A* sử dụng công thức đánh giá nào?',
            a: 'Theo tài liệu [Đoạn 1], thuật toán A* sử dụng hàm đánh giá **f(n) = g(n) + h(n)**, trong đó `g(n)` là chi phí thực tế từ điểm bắt đầu đến nút `n`, và `h(n)` là hàm heuristic ước lượng chi phí từ `n` đến đích. Nếu `h(n)` chấp nhận được (admissible), A* luôn tìm được lời giải tối ưu.',
            daysBack: 2,
          },
          {
            doc: dsaDoc,
            q: 'Duyệt trung thứ tự (In-order) trên cây BST cho kết quả gì?',
            a: 'Theo tài liệu [Đoạn 1], phép duyệt trung thứ tự (**In-order**: Left → Root → Right) trên Cây tìm kiếm nhị phân (BST) luôn trả về **dãy các phần tử theo thứ tự tăng dần**.',
            daysBack: 1,
          },
          {
            doc: dbDoc,
            q: '4 tính chất ACID trong giao dịch CSDL là gì?',
            a: '4 tính chất ACID gồm: **Atomicity** (Tính nguyên tố), **Consistency** (Tính nhất quán), **Isolation** (Tính cô lập) và **Durability** (Tính bền vững).',
            daysBack: 0,
          },
        ];
        for (const c of sampleChats) {
          await client.query(
            `INSERT INTO chat_histories (subject_id, document_id, question, answer, sources, created_at)
             VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
            [
              c.doc.subject_id,
              c.doc.id,
              c.q,
              c.a,
              JSON.stringify([{ citation: 1, chunk_index: 0, similarity: 0.92, file_name: c.doc.file_name }]),
              daysAgo(c.daysBack),
            ]
          );
        }
      }

      // 6. Ghi chú mẫu (notes)
      const existingNotes = await client.query('SELECT COUNT(*)::int AS cnt FROM notes WHERE user_id = $1', [uid]);
      if (existingNotes.rows[0].cnt === 0) {
        const sampleNotes = [
          {
            subjectId: subjectMap[`${uid}:INT3306`].id,
            title: 'So sánh nhanh BFS, DFS và A*',
            content: '- BFS: dùng Queue, tối ưu đường đi không trọng số.\n- DFS: dùng Stack, tiết kiệm bộ nhớ hơn BFS.\n- A*: f(n) = g(n) + h(n), cần h(n) admissible để tối ưu.',
            daysBack: 3,
          },
          {
            subjectId: subjectMap[`${uid}:DSA201`].id,
            title: 'Bảng độ phức tạp Big-O cần nhớ thi cuối kỳ',
            content: '- Binary Search: O(log n)\n- Merge Sort / Heap Sort: O(n log n)\n- Dijkstra (Min-Heap): O((V + E) log V)',
            daysBack: 1,
          },
          {
            subjectId: subjectMap[`${uid}:DBI202`].id,
            title: 'Mẹo phân biệt 1NF, 2NF, 3NF',
            content: '- 1NF: Giá trị nguyên tố.\n- 2NF: Không phụ thuộc bộ phận vào khóa chính.\n- 3NF: Không phụ thuộc bắc cầu giữa thuộc tính không khóa.',
            daysBack: 0,
          },
        ];
        for (const n of sampleNotes) {
          await client.query(
            `INSERT INTO notes (user_id, subject_id, title, content, created_at, updated_at)
             VALUES ($1, $2, $3, $4, $5, $5)`,
            [uid, n.subjectId, n.title, n.content, daysAgo(n.daysBack)]
          );
        }
      }

      // 7. Bài Quiz mẫu (quizzes) & Lịch sử làm Quiz (quiz_attempts)
      const existingQuizzes = await client.query('SELECT COUNT(*)::int AS cnt FROM quizzes WHERE user_id = $1', [uid]);
      if (existingQuizzes.rows[0].cnt === 0) {
        const aiQuizData = [
          {
            question: 'Thuật toán tìm kiếm theo chiều rộng (BFS) sử dụng cấu trúc dữ liệu nào?',
            options: ['A. Stack (Ngăn xếp)', 'B. Queue (Hàng đợi)', 'C. Priority Queue', 'D. Linked List đôi'],
            answer: 'B',
            explanation: 'BFS duyệt đồ thị theo từng tầng nên sử dụng Hàng đợi (Queue - FIFO).',
          },
          {
            question: 'Trong thuật toán A*, hàm đánh giá f(n) được tính như thế nào?',
            options: ['A. f(n) = g(n) - h(n)', 'B. f(n) = g(n) * h(n)', 'C. f(n) = g(n) + h(n)', 'D. f(n) = h(n) / g(n)'],
            answer: 'C',
            explanation: 'f(n) = g(n) + h(n) với g(n) là chi phí đã đi và h(n) là ước lượng heuristic.',
          },
          {
            question: 'Thuật toán K-Means thuộc nhánh Học máy nào?',
            options: ['A. Học có giám sát', 'B. Học không giám sát', 'C. Học tăng cường', 'D. Học chuyển giao'],
            answer: 'B',
            explanation: 'K-Means phân cụm dữ liệu không có nhãn nên thuộc Unsupervised Learning.',
          },
          {
            question: 'Độ phức tạp thời gian của BFS và DFS trên đồ thị biểu diễn bằng danh sách kề là?',
            options: ['A. O(V)', 'B. O(E)', 'C. O(V + E)', 'D. O(V * E)'],
            answer: 'C',
            explanation: 'Mỗi đỉnh và mỗi cạnh được duyệt tối đa một lần nên độ phức tạp là O(V + E).',
          },
          {
            question: 'Điều kiện để A* luôn tìm được lời giải tối ưu là gì?',
            options: ['A. h(n) luôn bằng 0', 'B. h(n) chấp nhận được (admissible)', 'C. Đồ thị không có cạnh', 'D. Dùng Stack thay Queue'],
            answer: 'B',
            explanation: 'Heuristic h(n) không bao giờ đánh giá quá chi phí thực tế tới đích (admissible).',
          },
        ];

        const dsaQuizData = [
          {
            question: 'Phép duyệt nào trên cây BST trả về dãy khóa tăng dần?',
            options: ['A. Pre-order', 'B. In-order', 'C. Post-order', 'D. Level-order'],
            answer: 'B',
            explanation: 'Duyệt In-order (Left -> Root -> Right) cho ra thứ tự tăng dần trên BST.',
          },
          {
            question: 'Độ phức tạp của Tìm kiếm nhị phân (Binary Search) là?',
            options: ['A. O(1)', 'B. O(log n)', 'C. O(n)', 'D. O(n log n)'],
            answer: 'B',
            explanation: 'Mỗi bước chia đôi không gian tìm kiếm nên mất O(log n).',
          },
          {
            question: 'Thuật toán Dijkstra yêu cầu điều kiện gì ở trọng số cạnh?',
            options: ['A. Trọng số âm', 'B. Trọng số bằng 1', 'C. Trọng số không âm', 'D. Trọng số là số chẵn'],
            answer: 'C',
            explanation: 'Dijkstra chỉ đúng khi tất cả trọng số cạnh không âm.',
          },
          {
            question: 'Thuật toán nào sau đây có độ phức tạp trung bình O(n log n)?',
            options: ['A. Bubble Sort', 'B. Insertion Sort', 'C. Selection Sort', 'D. Merge Sort'],
            answer: 'D',
            explanation: 'Merge Sort chia để trị luôn có độ phức tạp O(n log n).',
          },
        ];

        const q1 = await client.query(
          `INSERT INTO quizzes (user_id, subject_id, document_id, quiz_data, model_name, created_at)
           VALUES ($1, $2, $3, $4::jsonb, 'qwen2.5:3b', $5) RETURNING id`,
          [uid, aiDoc.subject_id, aiDoc.id, JSON.stringify(aiQuizData), daysAgo(3)]
        );
        const q2 = await client.query(
          `INSERT INTO quizzes (user_id, subject_id, document_id, quiz_data, model_name, created_at)
           VALUES ($1, $2, $3, $4::jsonb, 'qwen2.5:3b', $5) RETURNING id`,
          [uid, dsaDoc.subject_id, dsaDoc.id, JSON.stringify(dsaQuizData), daysAgo(1)]
        );

        await client.query(
          `INSERT INTO quiz_attempts (quiz_id, user_id, subject_id, document_id, quiz_data, user_answers, score, total, created_at)
           VALUES
             ($1, $2, $3, $4, $5::jsonb, '{"0":"B","1":"C","2":"B","3":"C","4":"A"}'::jsonb, 4, 5, $6),
             ($1, $2, $3, $4, $5::jsonb, '{"0":"B","1":"C","2":"B","3":"C","4":"B"}'::jsonb, 5, 5, $7)`,
          [q1.rows[0].id, uid, aiDoc.subject_id, aiDoc.id, JSON.stringify(aiQuizData), daysAgo(3), daysAgo(2)]
        );

        await client.query(
          `INSERT INTO quiz_attempts (quiz_id, user_id, subject_id, document_id, quiz_data, user_answers, score, total, created_at)
           VALUES ($1, $2, $3, $4, $5::jsonb, '{"0":"B","1":"B","2":"C","3":"A"}'::jsonb, 3, 4, $6)`,
          [q2.rows[0].id, uid, dsaDoc.subject_id, dsaDoc.id, JSON.stringify(dsaQuizData), daysAgo(1)]
        );
      }

      // 8. Kế hoạch học tập mẫu (study_plans + study_plan_tasks) kèm Deadline
      const existingPlans = await client.query('SELECT COUNT(*)::int AS cnt FROM study_plans WHERE user_id = $1', [uid]);
      if (existingPlans.rows[0].cnt === 0) {
        const manualPlanSchedule = {
          title: 'Ôn thi Giữa kỳ Trí tuệ nhân tạo',
          is_manual: true,
          days: [
            {
              day: 1,
              theme: 'Danh sách nhiệm vụ học tập',
              tasks: [
                { text: 'Đọc và tóm tắt slide Chương 1 (BFS, DFS, A*)', deadline: daysFromNowDateStr(1) },
                { text: 'Làm bài tập tìm đường đi ngắn nhất với A*', deadline: daysFromNowDateStr(2) },
                { text: 'Luyện 2 đề Quiz trắc nghiệm trên EduMind AI', deadline: daysFromNowDateStr(4) },
                { text: 'Tổng hợp ghi chú công thức & ôn tập trước giờ thi', deadline: daysFromNowDateStr(5) },
              ],
            },
          ],
        };

        const planRes = await client.query(
          `INSERT INTO study_plans (user_id, subject_id, title, target_goal, duration_days, deadline, plan_schedule, completed_tasks, total_tasks)
           VALUES ($1, $2, $3, $4, 5, $5, $6::jsonb, 2, 4)
           RETURNING id`,
          [
            uid,
            subjectMap[`${uid}:INT3306`].id,
            'Ôn thi Giữa kỳ Trí tuệ nhân tạo',
            'Đạt điểm A (8.5+)',
            daysFromNowDateStr(5),
            JSON.stringify(manualPlanSchedule),
          ]
        );

        await client.query(
          `INSERT INTO study_plan_tasks (plan_id, day_index, task_index, completed)
           VALUES ($1, 0, 0, TRUE), ($1, 0, 1, TRUE), ($1, 0, 2, FALSE), ($1, 0, 3, FALSE)
           ON CONFLICT DO NOTHING`,
          [planRes.rows[0].id]
        );
      }

      // 9. Nhật ký hoạt động học 7 ngày gần nhất (study_records)
      const existingRecords = await client.query('SELECT COUNT(*)::int AS cnt FROM study_records WHERE user_id = $1', [uid]);
      if (existingRecords.rows[0].cnt === 0) {
        const activities = [
          { type: 'summarize', daysBack: 5, details: { file_name: 'Chuong1_TongQuan_AI.txt' } },
          { type: 'explain', daysBack: 4, details: { concept: 'Thuật toán A*', level: 'student' } },
          { type: 'chat', daysBack: 2, details: { subject_code: 'INT3306' } },
          { type: 'solve', daysBack: 2, details: { subject: 'Cấu trúc dữ liệu và Giải thuật' } },
          { type: 'chat', daysBack: 1, details: { subject_code: 'DSA201' } },
          { type: 'explain', daysBack: 0, details: { concept: 'Tính chất ACID', level: 'student' } },
        ];
        for (const act of activities) {
          await client.query(
            'INSERT INTO study_records (user_id, activity_type, details, created_at) VALUES ($1, $2, $3::jsonb, $4)',
            [uid, act.type, JSON.stringify(act.details), daysAgo(act.daysBack)]
          );
        }
      }
    }

    // 10. Thông báo từ Admin (notifications + user_notifications)
    const existingNotifs = await client.query('SELECT COUNT(*)::int AS cnt FROM notifications');
    if (existingNotifs.rows[0].cnt === 0) {
      const sampleNotifs = [
        {
          title: 'Chào mừng đến với EduMind AI 2026!',
          content: 'Hệ thống Trợ lý Học tập cục bộ sử dụng Ollama (qwen2.5:3b) đã sẵn sàng. Hãy tải lên giáo trình và thử tính năng Tóm tắt, Hỏi đáp và Tạo Quiz ngay!',
          type: 'success',
          userId: null,
        },
        {
          title: 'Nhắc nhở lịch ôn thi giữa kỳ',
          content: 'Các bạn sinh viên nhớ cập nhật Deadline trong mục Kế hoạch học tập (Study Planner) để theo dõi tiến độ ôn tập hiệu quả nhất.',
          type: 'info',
          userId: null,
        },
        {
          title: 'Lưu ý bảo trì dịch vụ AI OCR',
          content: 'Hệ thống OCR cho file PDF bản scan sẽ nâng cấp vào cuối tuần. Các file PDF dạng chữ, Word (.docx) và TXT vẫn hoạt động bình thường.',
          type: 'warning',
          userId: null,
        },
      ];

      for (const n of sampleNotifs) {
        const res = await client.query(
          `INSERT INTO notifications (title, content, message, type, user_id)
           VALUES ($1, $2, $2, $3, $4) RETURNING id`,
          [n.title, n.content, n.type, n.userId]
        );
        await client.query(
          `INSERT INTO user_notifications (user_id, notification_id, is_read)
           SELECT id, $1, FALSE FROM users
           ON CONFLICT (user_id, notification_id) DO NOTHING`,
          [res.rows[0].id]
        );
      }
    }

    await client.query('COMMIT');
    console.log('✅ Đã nạp đầy đủ dữ liệu mẫu vào PostgreSQL thành công!');
    console.log('--- Tài khoản test ---');
    console.log('  Admin:            admin@edumind.vn  / Admin@123');
    console.log('  Sinh viên 1:      sv1@edumind.vn    / 123456 (có sẵn môn học, tài liệu, quiz, ghi chú, kế hoạch)');
    console.log('  Sinh viên 2:      sv2@edumind.vn    / 123456');
    console.log('  Tài khoản bị khóa: locked@edumind.vn / 123456 (status = locked)');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('❌ Lỗi khi nạp dữ liệu mẫu:', error.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

seed();
