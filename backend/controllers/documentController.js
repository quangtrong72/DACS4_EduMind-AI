const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { pool } = require('../config/db');
const {
  extractTextFromPDF,
  extractTextFromDOCX,
  extractTextFromPPTX,
  summarizeText,
  answerWithContext,
  createEmbeddings,
  ocrPDF,
  generateQuiz,
  generateEssayQuiz,
  gradeEssayAnswer,
  generateFlashcards,
  streamDirectOllama,
} = require('../services/aiService');

const initSse = (res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
  // Gửi keep-alive mỗi 8s để Cloudflare Tunnel / Nginx không ngắt kết nối khi CPU đang prefill prompt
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

// Đảm bảo thư mục uploads tồn tại
const uploadsDir = path.join(__dirname, '../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Cấu hình Multer lưu file
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    const ext = path.extname(originalName);
    const baseName = path.basename(originalName, ext).replace(/[^a-zA-Z0-9_\u00C0-\u1EF9]/g, '_');
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e5)}`;
    cb(null, `${baseName}-${uniqueSuffix}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 100 * 1024 * 1024 }, // 100MB (hỗ trợ slide PowerPoint dung lượng lớn)
  fileFilter: (req, file, cb) => {
    const allowedExtensions = ['.pdf', '.txt', '.docx', '.pptx', '.md', '.csv', '.json'];
    const ext = path.extname(file.originalname).toLowerCase();
    if (
      allowedExtensions.includes(ext) ||
      file.mimetype === 'application/pdf' ||
      file.mimetype === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    ) {
      cb(null, true);
    } else {
      cb(new Error('Chỉ hỗ trợ tải lên file .pdf, .docx, .pptx, .txt, .md, .csv hoặc .json.'));
    }
  },
});

const splitIntoChunks = (text, maxLength = 1200, overlap = 180) => {
  const normalized = text.replace(/\s+/g, ' ').trim();
  const chunks = [];
  for (let start = 0; start < normalized.length; start += maxLength - overlap) {
    const chunk = normalized.slice(start, start + maxLength).trim();
    if (chunk) chunks.push(chunk);
  }
  return chunks;
};

const cosineSimilarity = (left, right) => {
  if (!Array.isArray(left) || left.length !== right.length) return -1;
  let dot = 0;
  let leftNorm = 0;
  let rightNorm = 0;
  for (let index = 0; index < left.length; index += 1) {
    dot += left[index] * right[index];
    leftNorm += left[index] ** 2;
    rightNorm += right[index] ** 2;
  }
  return leftNorm && rightNorm ? dot / (Math.sqrt(leftNorm) * Math.sqrt(rightNorm)) : -1;
};

const indexDocument = async (documentId, text) => {
  const chunks = splitIntoChunks(text);
  if (!chunks.length) return 0;
  if (chunks.length > 500) {
    throw new Error('Tài liệu vượt quá giới hạn 500 đoạn để lập chỉ mục cục bộ.');
  }
  const vectors = await createEmbeddings(chunks);
  const modelName = process.env.AI_EMBEDDING_MODEL || 'sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2';
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('DELETE FROM document_chunks WHERE document_id = $1', [documentId]);
    for (let offset = 0; offset < chunks.length; offset += 1) {
      await client.query(
        `INSERT INTO document_chunks (document_id, chunk_index, content, embedding, model_name)
         VALUES ($1, $2, $3, $4::jsonb, $5)`,
        [documentId, offset, chunks[offset], JSON.stringify(vectors[offset]), modelName]
      );
    }
    await client.query('COMMIT');
    return chunks.length;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

const lexicalRetrieveChunks = (question, text, topK = 5) => {
  const chunks = splitIntoChunks(text || '');
  if (!chunks.length) return [];
  const normalize = (str) =>
    str
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ');

  const tokens = Array.from(
    new Set(
      normalize(question)
        .split(/\s+/)
        .filter((word) => word.length >= 2)
    )
  );

  const scored = chunks.map((content, chunk_index) => {
    const hay = normalize(content);
    let hits = 0;
    for (const token of tokens) {
      if (hay.includes(token)) hits += 1;
    }
    const similarity = tokens.length ? hits / tokens.length : 0.5;
    return { chunk_index, content, similarity };
  });

  const matched = scored.filter((item) => item.similarity > 0).sort((a, b) => b.similarity - a.similarity);
  if (matched.length > 0) return matched.slice(0, topK);

  // Nếu câu hỏi tổng quát (ví dụ: "tài liệu này nói về gì?"), lấy các đoạn đầu tiên làm ngữ cảnh
  return scored.slice(0, Math.min(3, scored.length)).map((item) => ({ ...item, similarity: 0.35 }));
};

const retrieveDocumentContext = async (documentId, question, text) => {
  const modelName = process.env.AI_EMBEDDING_MODEL || 'sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2';
  try {
    let stored = await pool.query(
      `SELECT chunk_index, content, embedding
       FROM document_chunks
       WHERE document_id = $1 AND model_name = $2
       ORDER BY chunk_index`,
      [documentId, modelName]
    );
    if (!stored.rows.length && text.trim()) {
      await indexDocument(documentId, text);
      stored = await pool.query(
        `SELECT chunk_index, content, embedding
         FROM document_chunks
         WHERE document_id = $1 AND model_name = $2
         ORDER BY chunk_index`,
        [documentId, modelName]
      );
    }
    if (!stored.rows.length) return lexicalRetrieveChunks(question, text);
    const [queryVector] = await createEmbeddings([question]);
    const vectorMatches = stored.rows
      .map((row) => ({
        ...row,
        similarity: cosineSimilarity(queryVector, typeof row.embedding === 'string' ? JSON.parse(row.embedding) : row.embedding),
      }))
      .filter((row) => row.similarity >= 0.25)
      .sort((left, right) => right.similarity - left.similarity)
      .slice(0, 5);
    return vectorMatches.length ? vectorMatches : lexicalRetrieveChunks(question, text);
  } catch (err) {
    console.warn(`[RAG Fallback] Dùng tìm kiếm từ khóa cục bộ cho tài liệu #${documentId}: ${err.message}`);
    return lexicalRetrieveChunks(question, text);
  }
};

/**
 * Upload tài liệu và trích xuất nội dung
 * POST /api/documents/upload
 */
const uploadDocument = async (req, res, next) => {
  try {
    const { subject_id } = req.body;
    const file = req.file;

    if (!file) {
      return res.status(400).json({
        success: false,
        message: 'Vui lòng chọn file tài liệu để tải lên.',
      });
    }

    const subjectId = Number(subject_id);
    if (!Number.isSafeInteger(subjectId) || subjectId < 1) {
      if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
      return res.status(400).json({
        success: false,
        message: 'Mã ID môn học (subject_id) không hợp lệ.',
      });
    }

    // Kiểm tra môn học có tồn tại
    const subjectCheck = await pool.query(
      'SELECT id, name FROM subjects WHERE id = $1 AND user_id = $2',
      [subjectId, req.user.id]
    );
    if (subjectCheck.rows.length === 0) {
      if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
      return res.status(404).json({
        success: false,
        message: 'Môn học không tồn tại.',
      });
    }

    const originalName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    let extractedText = '';

    const extension = path.extname(file.path).toLowerCase();
    if (extension === '.pdf') {
      extractedText = await extractTextFromPDF(file.path);
      if (extractedText.replace(/\s/g, '').length < 30) {
        try {
          const ocrResult = await ocrPDF(file.path);
          extractedText = ocrResult.text;
        } catch (ocrError) {
          if (!extractedText.trim()) {
            if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
            return res.status(422).json({
              success: false,
              message: 'File PDF dạng bản quét (scan) cần khởi chạy Python AI Service (OCR) để trích xuất chữ.',
            });
          }
        }
      }
    } else if (extension === '.docx') {
      extractedText = await extractTextFromDOCX(file.path);
    } else if (extension === '.pptx') {
      extractedText = await extractTextFromPPTX(file.path);
    } else if (['.txt', '.md', '.csv', '.json'].includes(extension)) {
      extractedText = fs.readFileSync(file.path, 'utf8').replace(/^\uFEFF/, '');
    }

    if (!extractedText.trim()) {
      if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
      return res.status(422).json({
        success: false,
        message: 'Tài liệu không chứa văn bản có thể đọc được.',
      });
    }
    if (splitIntoChunks(extractedText).length > 500) {
      if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
      return res.status(413).json({
        success: false,
        message: 'Tài liệu vượt quá giới hạn lập chỉ mục 500 đoạn; hãy chia nhỏ tài liệu trước khi tải lên.',
      });
    }

    // Lưu thông tin vào CSDL
    const insertResult = await pool.query(
      `INSERT INTO documents (subject_id, file_name, file_path, file_size, content)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, subject_id, file_name, file_path, file_size, created_at,
                 LENGTH(COALESCE(content, '')) AS content_length`,
      [subjectId, originalName, file.path, file.size, extractedText]
    );

    let indexedChunkCount = 0;
    let indexingWarning = null;
    try {
      indexedChunkCount = await indexDocument(insertResult.rows[0].id, extractedText);
    } catch (indexError) {
      indexingWarning = `Tài liệu đã lưu nhưng chưa lập chỉ mục RAG: ${indexError.message}`;
      console.error('[Document indexing error]:', indexError.message);
    }

    return res.status(201).json({
      success: true,
      message: 'Tải lên tài liệu thành công!',
      data: { ...insertResult.rows[0], indexed_chunk_count: indexedChunkCount, indexing_warning: indexingWarning },
    });
  } catch (error) {
    if (req.file && fs.existsSync(req.file.path)) {
      try {
        fs.unlinkSync(req.file.path);
      } catch (cleanupError) {
        console.error('[Upload cleanup error]:', cleanupError.message);
      }
    }
    next(error);
  }
};

/**
 * Lấy danh sách tài liệu theo môn học
 * GET /api/documents/subject/:subjectId
 */
const getDocumentsBySubject = async (req, res, next) => {
  try {
    const { subjectId } = req.params;

    if (!subjectId || isNaN(parseInt(subjectId, 10))) {
      return res.status(400).json({
        success: false,
        message: 'ID môn học không hợp lệ.',
      });
    }

    const result = await pool.query(
      `SELECT d.id, d.subject_id, d.file_name, d.file_size, d.created_at,
              LENGTH(COALESCE(d.content, '')) AS content_length
       FROM documents d
       JOIN subjects s ON s.id = d.subject_id
       WHERE d.subject_id = $1 AND s.user_id = $2
       ORDER BY d.created_at DESC`,
      [subjectId, req.user.id]
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      data: result.rows,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Trợ giúp lấy nội dung văn bản của tài liệu
 */
const getDocumentContent = async (documentId, userId) => {
  const result = await pool.query(
    `SELECT d.id, d.subject_id, d.file_name, d.file_path, d.content
     FROM documents d
     JOIN subjects s ON s.id = d.subject_id
     WHERE d.id = $1 AND s.user_id = $2`,
    [documentId, userId]
  );

  if (result.rows.length === 0) {
    const error = new Error(`Không tìm thấy tài liệu với ID = ${documentId}`);
    error.statusCode = 404;
    throw error;
  }

  const doc = result.rows[0];
  let text = doc.content;

  if (!text || text.trim().length === 0) {
    if (fs.existsSync(doc.file_path) && path.extname(doc.file_path).toLowerCase() === '.pdf') {
      text = await extractTextFromPDF(doc.file_path);
      if (text.replace(/\s/g, '').length < 30) text = (await ocrPDF(doc.file_path)).text;
      await pool.query('UPDATE documents SET content = $1 WHERE id = $2', [text, doc.id]);
    } else if (fs.existsSync(doc.file_path) && path.extname(doc.file_path).toLowerCase() === '.docx') {
      text = await extractTextFromDOCX(doc.file_path);
      await pool.query('UPDATE documents SET content = $1 WHERE id = $2', [text, doc.id]);
    } else if (fs.existsSync(doc.file_path)) {
      text = fs.readFileSync(doc.file_path, 'utf8');
      await pool.query('UPDATE documents SET content = $1 WHERE id = $2', [text, doc.id]);
    }
  }

  return { doc, text: text || '' };
};

/**
 * Tóm tắt tài liệu bằng mô hình AI local
 * POST /api/documents/:id/summarize
 */
const summarizeDocument = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { doc, text } = await getDocumentContent(id, req.user.id);

    if (!text || text.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: 'File PDF này không có nội dung chữ hoặc là file scan hình ảnh chưa qua OCR.',
      });
    }

    const summary = await summarizeText(text);
    await pool.query(
      `INSERT INTO document_summaries (document_id, summary, model_name)
       VALUES ($1, $2, $3)`,
      [doc.id, summary, process.env.OLLAMA_MODEL || 'qwen2.5:3b']
    );
    if (req.user?.id) {
      await pool.query(
        'INSERT INTO study_records (user_id, activity_type, details) VALUES ($1, $2, $3)',
        [req.user.id, 'summarize', JSON.stringify({ document_id: doc.id, file_name: doc.file_name })]
      );
    }

    return res.status(200).json({
      success: true,
      message: 'Tóm tắt tài liệu thành công!',
      data: {
        document_id: doc.id,
        file_name: doc.file_name,
        summary,
      },
    });
  } catch (error) {
    next(error);
  }
};

const getDocumentSummaries = async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT ds.id, ds.document_id, ds.summary, ds.model_name, ds.created_at
       FROM document_summaries ds
       JOIN documents d ON d.id = ds.document_id
       JOIN subjects s ON s.id = d.subject_id
       WHERE ds.document_id = $1 AND s.user_id = $2
       ORDER BY ds.created_at DESC`,
      [req.params.id, req.user.id]
    );
    if (!result.rows.length) {
      const ownerCheck = await pool.query(
        `SELECT 1 FROM documents d JOIN subjects s ON s.id = d.subject_id
         WHERE d.id = $1 AND s.user_id = $2`,
        [req.params.id, req.user.id]
      );
      if (!ownerCheck.rows.length) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy tài liệu.' });
      }
    }
    return res.status(200).json({ success: true, count: result.rows.length, data: result.rows });
  } catch (error) {
    return next(error);
  }
};

/**
 * Hỏi đáp AI theo ngữ cảnh tài liệu
 * POST /api/documents/:id/chat
 */
const chatWithDocument = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { question } = req.body;

    if (typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Vui lòng nhập câu hỏi của bạn.',
      });
    }

    const { doc, text } = await getDocumentContent(id, req.user.id);
    const matches = await retrieveDocumentContext(doc.id, question.trim(), text);
    const ragContext = matches.map((item, index) =>
      `[Đoạn ${index + 1}] (chunk ${item.chunk_index + 1})\n${item.content}`
    ).join('\n\n');
    const aiAnswer = matches.length ? await answerWithContext(question.trim(), ragContext) : null;
    const answer = aiAnswer?.answer || 'Tôi không tìm thấy nội dung liên quan trong tài liệu này để trả lời.';
    const sources = matches.map((item, index) => ({
      citation: index + 1,
      chunk_index: item.chunk_index,
      similarity: Number(item.similarity.toFixed(4)),
      excerpt: item.content,
      file_name: doc.file_name,
    }));

    const historyResult = await pool.query(
      `INSERT INTO chat_histories (subject_id, document_id, question, answer, sources)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, subject_id, document_id, question, answer, sources, created_at`,
      [doc.subject_id, doc.id, question.trim(), answer, JSON.stringify(sources)]
    );
    if (req.user?.id) {
      await pool.query(
        'INSERT INTO study_records (user_id, activity_type, details) VALUES ($1, $2, $3)',
        [req.user.id, 'chat', JSON.stringify({ document_id: doc.id, subject_id: doc.subject_id })]
      );
    }

    return res.status(200).json({
      success: true,
      data: {
        ...historyResult.rows[0],
        model_mode: aiAnswer?.model_mode || 'no_relevant_context',
        model: aiAnswer?.model || null,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Lấy toàn bộ lịch sử hỏi đáp của tài liệu
 * GET /api/documents/:id/history
 */
const getChatHistory = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!id || isNaN(parseInt(id, 10))) {
      return res.status(400).json({
        success: false,
        message: 'ID tài liệu không hợp lệ.',
      });
    }

    const result = await pool.query(
      `SELECT h.id, h.subject_id, h.document_id, h.question, h.answer, h.sources, h.created_at
       FROM chat_histories h
       JOIN documents d ON d.id = h.document_id
       JOIN subjects s ON s.id = d.subject_id
       WHERE h.document_id = $1 AND s.user_id = $2
       ORDER BY h.created_at ASC`,
      [id, req.user.id]
    );

    return res.status(200).json({
      success: true,
      count: result.rows.length,
      data: result.rows,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Sinh bài trắc nghiệm từ tài liệu (hỗ trợ chọn 5 / 10 / 20 câu, chống trùng lặp và tạo thêm câu hỏi mới)
 * POST /api/documents/:id/quiz
 */
const generateQuizFromDocument = async (req, res, next) => {
  try {
    const { id } = req.params;
    const {
      count = 5,
      language = 'vi',
      exclude_questions: clientExcluded = [],
      append_to_quiz_id: appendToQuizId = null,
    } = req.body || {};
    const cleanLanguage = language === 'en' ? 'en' : 'vi';

    const requestedCount = Number(count);
    if (!Number.isInteger(requestedCount) || requestedCount < 1 || requestedCount > 20) {
      return res.status(400).json({
        success: false,
        message: 'Số lượng câu hỏi phải là số nguyên từ 1 đến 20 (khuyên dùng 5, 10 hoặc 20).',
      });
    }

    const { doc, text } = await getDocumentContent(id, req.user.id);

    if (!text || text.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Tài liệu không có nội dung chữ để tạo bài trắc nghiệm.',
      });
    }

    // Gom các câu hỏi đã từng sinh gần đây cho tài liệu này để tránh lặp lại
    const prevQuizzes = await pool.query(
      `SELECT id, quiz_data FROM quizzes
       WHERE document_id = $1 AND user_id = $2
       ORDER BY created_at DESC
       LIMIT 3`,
      [doc.id, req.user.id]
    );
    const dbExcluded = [];
    for (const row of prevQuizzes.rows) {
      if (Array.isArray(row.quiz_data)) {
        for (const q of row.quiz_data) {
          if (typeof q?.question === 'string' && q.question.trim()) {
            dbExcluded.push(q.question.trim());
          }
        }
      }
    }
    const excludeQuestions = Array.from(
      new Set([
        ...(Array.isArray(clientExcluded) ? clientExcluded.filter((q) => typeof q === 'string') : []),
        ...dbExcluded,
      ])
    );

    const newQuestions = await generateQuiz(text, {
      count: requestedCount,
      language: cleanLanguage,
      excludeQuestions,
    });

    // Nếu người dùng bấm "Tạo thêm câu hỏi mới" nối vào đề hiện tại
    const parsedAppendId = appendToQuizId ? Number(appendToQuizId) : null;
    if (parsedAppendId && Number.isSafeInteger(parsedAppendId) && parsedAppendId > 0) {
      const existingQuiz = await pool.query(
        'SELECT id, quiz_data, created_at FROM quizzes WHERE id = $1 AND document_id = $2 AND user_id = $3',
        [parsedAppendId, doc.id, req.user.id]
      );
      if (existingQuiz.rows.length > 0) {
        const currentList = Array.isArray(existingQuiz.rows[0].quiz_data)
          ? existingQuiz.rows[0].quiz_data
          : [];
        const mergedQuiz = [...currentList, ...newQuestions];
        await pool.query(
          'UPDATE quizzes SET quiz_data = $1::jsonb WHERE id = $2',
          [JSON.stringify(mergedQuiz), parsedAppendId]
        );
        return res.status(200).json({
          success: true,
          message: `Đã tạo thêm ${newQuestions.length} câu hỏi mới!`,
          data: {
            document_id: doc.id,
            file_name: doc.file_name,
            quiz: mergedQuiz,
            added_questions: newQuestions,
            added_count: newQuestions.length,
            quiz_id: parsedAppendId,
            created_at: existingQuiz.rows[0].created_at,
          },
        });
      }
    }

    const savedQuiz = await pool.query(
      `INSERT INTO quizzes (user_id, subject_id, document_id, quiz_data, model_name)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       RETURNING id, created_at`,
      [req.user.id, doc.subject_id, doc.id, JSON.stringify(newQuestions), process.env.OLLAMA_MODEL || 'qwen2.5:3b']
    );

    return res.status(200).json({
      success: true,
      message: `Đã tạo thành công ${newQuestions.length} câu hỏi trắc nghiệm!`,
      data: {
        document_id: doc.id,
        file_name: doc.file_name,
        quiz: newQuestions,
        quiz_id: savedQuiz.rows[0].id,
        created_at: savedQuiz.rows[0].created_at,
      },
    });
  } catch (error) {
    next(error);
  }
};

const generateEssayQuizFromDocument = async (req, res, next) => {
  try {
    const { doc, text } = await getDocumentContent(req.params.id, req.user.id);
    if (!text.trim()) return res.status(422).json({ success: false, message: 'Tài liệu không có nội dung để tạo câu hỏi.' });
    const count = Math.min(10, Math.max(1, Number(req.body?.count) || 5));
    const difficultyMap = { easy: 'dễ', medium: 'trung bình', hard: 'khó' };
    const difficulty = difficultyMap[req.body?.difficulty] || (
      ['dễ', 'trung bình', 'khó'].includes(req.body?.difficulty) ? req.body.difficulty : 'trung bình'
    );
    const questions = await generateEssayQuiz(text, count, difficulty);
    const result = await pool.query(
      `INSERT INTO essay_quizzes (user_id, subject_id, document_id, quiz_data, model_name)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       RETURNING id, created_at`,
      [req.user.id, doc.subject_id, doc.id, JSON.stringify(questions), process.env.OLLAMA_MODEL || 'qwen2.5:3b']
    );
    const visibleQuestions = questions.map(({ question, difficulty: questionDifficulty }) => ({
      question,
      difficulty: questionDifficulty || difficulty,
    }));
    return res.status(201).json({
      success: true,
      data: { quiz_id: result.rows[0].id, document_id: doc.id, questions: visibleQuestions, created_at: result.rows[0].created_at },
    });
  } catch (error) {
    return next(error);
  }
};

const submitEssayQuiz = async (req, res, next) => {
  try {
    const quizId = Number(req.params.quizId);
    const answers = req.body?.user_answers || req.body?.answers;
    if (!Number.isSafeInteger(quizId) || quizId < 1 || !answers || typeof answers !== 'object' ||
        Array.isArray(answers) || Object.entries(answers).some(([index, answer]) => (
          !/^\d+$/.test(index) || typeof answer !== 'string' || answer.length > 20000
        ))) {
      return res.status(400).json({ success: false, message: 'Dữ liệu bài tự luận không hợp lệ.' });
    }
    const quizResult = await pool.query(
      `SELECT eq.quiz_data
       FROM essay_quizzes eq
       JOIN documents d ON d.id = eq.document_id
       JOIN subjects s ON s.id = d.subject_id
       WHERE eq.id = $1 AND eq.user_id = $2 AND s.user_id = $2`,
      [quizId, req.user.id]
    );
    if (!quizResult.rows.length) return res.status(404).json({ success: false, message: 'Không tìm thấy bài tự luận.' });
    const questions = quizResult.rows[0].quiz_data;
    if (!Array.isArray(questions) || !questions.length ||
        Object.keys(answers).some((index) => Number(index) >= questions.length)) {
      return res.status(400).json({ success: false, message: 'Cấu trúc đề tự luận không hợp lệ.' });
    }
    const results = [];
    for (const [index, question] of questions.entries()) {
      if (!(answers[index] || '').trim()) {
        results.push({
          question_index: index,
          score: 0,
          maxScore: 10,
          feedback: 'Chưa nhập câu trả lời.',
          criterionResults: [],
        });
        continue;
      }
      const result = await gradeEssayAnswer({
        question: question.question,
        referenceAnswer: question.referenceAnswer,
        rubric: question.rubric,
        answer: answers[index] || '',
      });
      results.push({ question_index: index, ...result });
    }
    const score = results.reduce((sum, item) => sum + Number(item.score), 0);
    const totalScore = results.reduce((sum, item) => sum + Number(item.maxScore), 0);
    const saved = await pool.query(
      `INSERT INTO essay_quiz_attempts (quiz_id, user_id, user_answers, results, score, total_score)
       VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, $6)
       RETURNING id, quiz_id, user_id, user_answers, results, score, total_score, created_at`,
      [quizId, req.user.id, JSON.stringify(answers), JSON.stringify(results), score, totalScore]
    );
    return res.status(201).json({ success: true, data: saved.rows[0] });
  } catch (error) {
    return next(error);
  }
};

/**
 * Lấy danh sách tất cả bản tóm tắt đã lưu của một môn học
 * GET /api/documents/subject/:subjectId/summaries
 */
const getSubjectSummaries = async (req, res, next) => {
  try {
    const subjectId = Number(req.params.subjectId);
    if (!Number.isSafeInteger(subjectId) || subjectId < 1) {
      return res.status(400).json({ success: false, message: 'ID môn học không hợp lệ.' });
    }
    const result = await pool.query(
      `SELECT ds.id, ds.document_id, ds.summary, ds.model_name, ds.created_at,
              d.file_name, d.subject_id
       FROM document_summaries ds
       JOIN documents d ON d.id = ds.document_id
       JOIN subjects s ON s.id = d.subject_id
       WHERE d.subject_id = $1 AND s.user_id = $2
       ORDER BY ds.created_at DESC
       LIMIT 50`,
      [subjectId, req.user.id]
    );
    return res.status(200).json({ success: true, count: result.rows.length, data: result.rows });
  } catch (error) {
    return next(error);
  }
};

/**
 * Xóa một bản tóm tắt đã lưu
 * DELETE /api/documents/summaries/:summaryId
 */
const deleteDocumentSummary = async (req, res, next) => {
  try {
    const summaryId = Number(req.params.summaryId);
    if (!Number.isSafeInteger(summaryId) || summaryId < 1) {
      return res.status(400).json({ success: false, message: 'ID bản tóm tắt không hợp lệ.' });
    }
    const result = await pool.query(
      `DELETE FROM document_summaries ds
       USING documents d, subjects s
       WHERE ds.id = $1 AND ds.document_id = d.id AND d.subject_id = s.id AND s.user_id = $2
       RETURNING ds.id`,
      [summaryId, req.user.id]
    );
    if (!result.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bản tóm tắt.' });
    }
    return res.status(200).json({ success: true, message: 'Đã xóa bản tóm tắt.', data: { id: summaryId } });
  } catch (error) {
    return next(error);
  }
};

/**
 * Sinh thẻ ghi nhớ (Flashcards) từ tài liệu và tự động lưu vào flashcard_sets
 * POST /api/documents/:id/flashcards
 */
const generateFlashcardsFromDocument = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { doc, text } = await getDocumentContent(id, req.user.id);

    if (!text || text.trim().length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Tài liệu không có nội dung chữ để tạo thẻ ghi nhớ.',
      });
    }

    const flashcards = await generateFlashcards(text);
    const setTitle = `Flashcards · ${doc.file_name}`;

    const saved = await pool.query(
      `INSERT INTO flashcard_sets (user_id, subject_id, document_id, title, cards)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       RETURNING id, user_id, subject_id, document_id, title, cards, created_at`,
      [req.user.id, doc.subject_id, doc.id, setTitle, JSON.stringify(flashcards)]
    );

    return res.status(200).json({
      success: true,
      message: 'Đã tạo và lưu bộ thẻ ghi nhớ thành công!',
      data: {
        set_id: saved.rows[0].id,
        title: saved.rows[0].title,
        subject_id: doc.subject_id,
        document_id: doc.id,
        file_name: doc.file_name,
        flashcards,
        created_at: saved.rows[0].created_at,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Lấy danh sách bộ Flashcard đã lưu theo user (và lọc theo môn học nếu có)
 * GET /api/documents/flashcards hoặc GET /api/documents/flashcards/subject/:subjectId
 */
const getFlashcardSets = async (req, res, next) => {
  try {
    const rawSubjectId = req.params.subjectId ?? req.query.subject_id;
    const params = [req.user.id];
    let subjectClause = '';
    if (rawSubjectId !== undefined && rawSubjectId !== '') {
      const subjectId = Number(rawSubjectId);
      if (!Number.isSafeInteger(subjectId) || subjectId < 1) {
        return res.status(400).json({ success: false, message: 'ID môn học không hợp lệ.' });
      }
      params.push(subjectId);
      subjectClause = `AND f.subject_id = $${params.length}`;
    }

    const result = await pool.query(
      `SELECT f.id, f.user_id, f.subject_id, f.document_id, f.title, f.cards, f.created_at,
              d.file_name, s.name AS subject_name, s.code AS subject_code
       FROM flashcard_sets f
       LEFT JOIN documents d ON d.id = f.document_id
       LEFT JOIN subjects s ON s.id = f.subject_id
       WHERE f.user_id = $1 ${subjectClause}
       ORDER BY f.created_at DESC
       LIMIT 50`,
      params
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
 * Tạo / Lưu thủ công một bộ Flashcard
 * POST /api/documents/flashcards
 */
const createFlashcardSet = async (req, res, next) => {
  try {
    const { subject_id: subjectId = null, document_id: documentId = null, title, cards } = req.body || {};
    if (typeof title !== 'string' || !title.trim() || title.trim().length > 255 || !Array.isArray(cards) || !cards.length) {
      return res.status(400).json({ success: false, message: 'Tiêu đề và danh sách thẻ Flashcard hợp lệ là bắt buộc.' });
    }
    const saved = await pool.query(
      `INSERT INTO flashcard_sets (user_id, subject_id, document_id, title, cards)
       VALUES ($1, $2, $3, $4, $5::jsonb)
       RETURNING id, user_id, subject_id, document_id, title, cards, created_at`,
      [req.user.id, subjectId ? Number(subjectId) : null, documentId ? Number(documentId) : null, title.trim(), JSON.stringify(cards)]
    );
    return res.status(201).json({ success: true, data: saved.rows[0] });
  } catch (error) {
    return next(error);
  }
};

/**
 * Xóa một bộ Flashcard đã lưu
 * DELETE /api/documents/flashcards/:setId
 */
const deleteFlashcardSet = async (req, res, next) => {
  try {
    const setId = Number(req.params.setId);
    if (!Number.isSafeInteger(setId) || setId < 1) {
      return res.status(400).json({ success: false, message: 'ID bộ Flashcard không hợp lệ.' });
    }
    const result = await pool.query(
      'DELETE FROM flashcard_sets WHERE id = $1 AND user_id = $2 RETURNING id, title',
      [setId, req.user.id]
    );
    if (!result.rows.length) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy bộ Flashcard.' });
    }
    return res.status(200).json({ success: true, message: `Đã xóa bộ thẻ "${result.rows[0].title}".`, data: result.rows[0] });
  } catch (error) {
    return next(error);
  }
};

/**
 * Xóa tài liệu
 * DELETE /api/documents/:id
 */
const deleteDocument = async (req, res, next) => {
  try {
    const { id } = req.params;

    const findResult = await pool.query(
      `SELECT d.id, d.file_path, d.file_name
       FROM documents d JOIN subjects s ON s.id = d.subject_id
       WHERE d.id = $1 AND s.user_id = $2`,
      [id, req.user.id]
    );
    if (findResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: `Không tìm thấy tài liệu với ID = ${id}`,
      });
    }

    const doc = findResult.rows[0];

    await pool.query('DELETE FROM documents WHERE id = $1', [id]);

    if (doc.file_path && fs.existsSync(doc.file_path)) {
      try {
        fs.unlinkSync(doc.file_path);
      } catch (err) {
        console.warn('Error deleting physical file:', err.message);
      }
    }

    return res.status(200).json({
      success: true,
      message: `Đã xóa tài liệu "${doc.file_name}".`,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Tóm tắt tài liệu dạng Streaming (SSE) từ Ollama local
 * POST /api/documents/:id/summarize/stream
 */
const summarizeDocumentStream = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { doc, text } = await getDocumentContent(id, req.user.id);
    if (!text || !text.trim()) {
      return res.status(400).json({
        success: false,
        message: 'File tài liệu này không có nội dung chữ để tóm tắt.',
      });
    }

    initSse(res);
    const maxSummaryChars = Number(process.env.OLLAMA_SUMMARY_MAX_CHARS) || 5000;
    const truncatedText = text.slice(0, maxSummaryChars);
    const prompt = `Bạn là chuyên gia sư phạm và Trợ lý AI giáo dục. Dưới đây là nội dung bài giảng/tài liệu học tập:

--- BẮT ĐẦU TÀI LIỆU ---
${truncatedText}
--- KẾT THÚC TÀI LIỆU ---

NHIỆM VỤ: Tóm tắt nội dung trên thành tài liệu ôn tập khoa học dành cho sinh viên theo định dạng Markdown tiếng Việt:
- Dùng tiêu đề ## và ### để phân cấp
- Dùng gạch đầu dòng (-) và in đậm (**từ khóa**) cho định nghĩa quan trọng
- Thêm > 💡 Lưu ý: cho các điểm dễ nhầm lẫn
- Kết thúc bằng phần ## 🎯 Điểm Cốt Lõi Cần Nhớ (3-5 ý)
- Chỉ trả về nội dung Markdown, không giải thích thêm

BẮT ĐẦU TÓM TẮT:`;

    const summary = await streamDirectOllama(
      prompt,
      { temperature: 0.5, num_predict: 1200 },
      (token) => writeSseEvent(res, { token })
    );

    const saved = await pool.query(
      `INSERT INTO document_summaries (document_id, summary, model_name)
       VALUES ($1, $2, $3) RETURNING id, created_at`,
      [doc.id, summary, process.env.OLLAMA_MODEL || 'qwen2.5:3b']
    );
    if (req.user?.id) {
      await pool.query(
        'INSERT INTO study_records (user_id, activity_type, details) VALUES ($1, $2, $3)',
        [req.user.id, 'summarize', JSON.stringify({ document_id: doc.id, file_name: doc.file_name })]
      );
    }

    writeSseEvent(res, {
      done: true,
      id: saved.rows[0]?.id,
      document_id: doc.id,
      file_name: doc.file_name,
      summary,
      created_at: saved.rows[0]?.created_at,
    });
    return res.end();
  } catch (error) {
    if (res.headersSent) {
      writeSseEvent(res, { error: error.message || 'Lỗi khi stream tóm tắt tài liệu.' });
      return res.end();
    }
    return next(error);
  }
};

/**
 * Hỏi đáp AI theo ngữ cảnh tài liệu dạng Streaming (SSE)
 * POST /api/documents/:id/chat/stream
 */
const chatWithDocumentStream = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { question } = req.body || {};
    if (typeof question !== 'string' || !question.trim()) {
      return res.status(400).json({ success: false, message: 'Vui lòng nhập câu hỏi của bạn.' });
    }

    const { doc, text } = await getDocumentContent(id, req.user.id);
    const matches = await retrieveDocumentContext(doc.id, question.trim(), text);
    const sources = matches.map((item, index) => ({
      citation: index + 1,
      chunk_index: item.chunk_index,
      similarity: Number(item.similarity.toFixed(4)),
      excerpt: item.content,
      file_name: doc.file_name,
    }));

    initSse(res);
    writeSseEvent(res, { sources });

    let answer = 'Tôi không tìm thấy nội dung liên quan trong tài liệu này để trả lời.';
    if (matches.length > 0) {
      const ragContext = matches
        .map((item, index) => `[Đoạn ${index + 1}] (chunk ${item.chunk_index + 1})\n${item.content}`)
        .join('\n\n');
      const prompt = `Bạn là trợ lý học tập EduMind AI. Hãy trả lời câu hỏi của sinh viên bằng tiếng Việt rõ ràng, chính xác, CHỈ dựa trên các đoạn tài liệu ngữ cảnh dưới đây.
Nếu có thể, hãy trích dẫn nguồn bằng ký hiệu [Đoạn 1], [Đoạn 2]...
Nếu ngữ cảnh không chứa thông tin để trả lời, hãy nói rõ là tài liệu chưa đề cập.

NGỮ CẢNH TÀI LIỆU:
${ragContext.slice(0, 6500)}

CÂU HỎI CỦA SINH VIÊN:
${question.trim()}

TRẢ LỜI:`;

      answer = await streamDirectOllama(
        prompt,
        { temperature: 0.3, num_predict: 1200 },
        (token) => writeSseEvent(res, { token })
      );
    } else {
      writeSseEvent(res, { token: answer });
    }

    const historyResult = await pool.query(
      `INSERT INTO chat_histories (subject_id, document_id, question, answer, sources)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, subject_id, document_id, question, answer, sources, created_at`,
      [doc.subject_id, doc.id, question.trim(), answer, JSON.stringify(sources)]
    );
    if (req.user?.id) {
      await pool.query(
        'INSERT INTO study_records (user_id, activity_type, details) VALUES ($1, $2, $3)',
        [req.user.id, 'chat', JSON.stringify({ document_id: doc.id, subject_id: doc.subject_id })]
      );
    }

    writeSseEvent(res, { done: true, record: historyResult.rows[0] });
    return res.end();
  } catch (error) {
    if (res.headersSent) {
      writeSseEvent(res, { error: error.message || 'Lỗi khi stream câu trả lời AI.' });
      return res.end();
    }
    return next(error);
  }
};

module.exports = {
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
};
