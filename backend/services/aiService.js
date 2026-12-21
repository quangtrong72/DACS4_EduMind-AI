/**
 * aiService.js — AI Service sử dụng Ollama Local LLM
 * ====================================================
 * KHÔNG dùng Gemini API, OpenAI API hay bất kỳ external AI API nào.
 * Toàn bộ AI chạy local thông qua Ollama (http://localhost:11434).
 *
 * Cách cài đặt Ollama:
 *   1. Tải tại: https://ollama.com/download (Windows)
 *   2. Cài đặt và chạy: ollama serve
 *   3. Tải model: ollama pull qwen2.5:3b
 *   4. Cấu hình .env: OLLAMA_URL=http://localhost:11434
 *                     OLLAMA_MODEL=qwen2.5:3b
 */

const fs = require('fs');
const http = require('http');
const https = require('https');
const { PDFParse } = require('pdf-parse');
const mammoth = require('mammoth');
const JSZip = require('jszip');
require('dotenv').config();

// ============================================================
// CẤU HÌNH AI PROVIDER (ollama | groq | gemini)
// ============================================================
const AI_PROVIDER = (process.env.AI_PROVIDER || 'ollama').trim().toLowerCase();
const OLLAMA_BASE_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'qwen2.5:3b';
const OLLAMA_EMBEDDING_MODEL = process.env.OLLAMA_EMBEDDING_MODEL || 'nomic-embed-text';
const GROQ_API_KEY = (process.env.GROQ_API_KEY || '').trim();
const GROQ_MODEL = (process.env.GROQ_MODEL || 'llama-3.3-70b-versatile').trim();
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-2.0-flash').trim();
const AI_SERVICE_URL = (process.env.AI_SERVICE_URL || '').replace(/\/+$/, '');
const OLLAMA_TIMEOUT_MS = Math.max(300000, parseInt(process.env.OLLAMA_TIMEOUT_MS || '300000', 10)); // tối thiểu 5 phút cho CPU local
const AI_SERVICE_TIMEOUT_MS = parseInt(process.env.AI_SERVICE_TIMEOUT_MS || '600000', 10);

const getActiveModelName = () => {
  if (AI_PROVIDER === 'groq') return GROQ_MODEL;
  if (AI_PROVIDER === 'gemini') return GEMINI_MODEL;
  return OLLAMA_MODEL;
};

const requestAiService = (endpoint, payload) => new Promise((resolve, reject) => {
  if (!AI_SERVICE_URL) {
    reject(new Error('Python AI Service URL is not configured.'));
    return;
  }
  const isBinary = Buffer.isBuffer(payload);
  const serializedPayload = isBinary ? payload : JSON.stringify(payload);
  const urlObj = new URL(`${AI_SERVICE_URL}${endpoint}`);
  const lib = urlObj.protocol === 'https:' ? https : http;
  const request = lib.request({
    hostname: urlObj.hostname,
    port: urlObj.port || (urlObj.protocol === 'https:' ? 443 : 80),
    path: `${urlObj.pathname}${urlObj.search}`,
    method: 'POST',
    headers: {
      'Content-Type': isBinary ? 'application/pdf' : 'application/json',
      'Content-Length': Buffer.byteLength(serializedPayload),
    },
  }, (response) => {
    let responseBody = '';
    response.on('data', (chunk) => { responseBody += chunk; });
    response.on('end', () => {
      let parsed;
      try {
        parsed = JSON.parse(responseBody);
      } catch (error) {
        reject(new Error(`Unable to parse Python AI Service response: ${error.message}`));
        return;
      }
      if (response.statusCode < 200 || response.statusCode >= 300) {
        const detail = typeof parsed.detail === 'string'
          ? parsed.detail
          : parsed.detail ? JSON.stringify(parsed.detail) : `HTTP ${response.statusCode}`;
        reject(new Error(`Python AI Service error: ${detail}`));
        return;
      }
      resolve(parsed);
    });
  });
  request.setTimeout(AI_SERVICE_TIMEOUT_MS, () => {
    request.destroy(new Error(`Python AI Service timeout after ${AI_SERVICE_TIMEOUT_MS / 1000}s.`));
  });
  request.on('error', (error) => reject(new Error(`Python AI Service request failed: ${error.message}`)));
  request.write(serializedPayload);
  request.end();
});

// ============================================================
// CLOUD LLM PROVIDERS (GROQ & GEMINI - TỐI ƯU 0% CPU CHO VPS)
// ============================================================
const callGroq = (prompt, options = {}) => new Promise((resolve, reject) => {
  if (!GROQ_API_KEY) {
    reject(new Error('Chưa cấu hình GROQ_API_KEY trong backend/.env.'));
    return;
  }
  const body = {
    model: GROQ_MODEL,
    messages: [{ role: 'user', content: prompt }],
    temperature: options.temperature ?? 0.6,
    max_tokens: options.num_predict ?? 2048,
    stream: false,
  };
  if (options.format === 'json') {
    body.response_format = { type: 'json_object' };
  }
  const payload = JSON.stringify(body);
  const req = https.request({
    hostname: 'api.groq.com',
    port: 443,
    path: '/openai/v1/chat/completions',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${GROQ_API_KEY}`,
      'Content-Length': Buffer.byteLength(payload),
    },
  }, (res) => {
    let data = '';
    res.on('data', (chunk) => { data += chunk; });
    res.on('end', () => {
      try {
        const parsed = JSON.parse(data);
        if (res.statusCode < 200 || res.statusCode >= 300 || parsed.error) {
          reject(new Error(`Groq API lỗi: ${parsed.error?.message || `HTTP ${res.statusCode}`}`));
          return;
        }
        const text = parsed.choices?.[0]?.message?.content || '';
        resolve(text.trim());
      } catch (err) {
        reject(new Error(`Không thể phân tích phản hồi Groq: ${err.message}`));
      }
    });
  });
  req.setTimeout(90000, () => {
    req.destroy();
    reject(new Error('Groq API timeout sau 90s.'));
  });
  req.on('error', (err) => reject(new Error(`Lỗi kết nối Groq API: ${err.message}`)));
  req.write(payload);
  req.end();
});

const streamGroq = (prompt, options = {}, onToken = () => {}) => new Promise((resolve, reject) => {
  if (!GROQ_API_KEY) {
    reject(new Error('Chưa cấu hình GROQ_API_KEY trong backend/.env.'));
    return;
  }
  const payload = JSON.stringify({
    model: GROQ_MODEL,
    messages: [{ role: 'user', content: prompt }],
    temperature: options.temperature ?? 0.6,
    max_tokens: options.num_predict ?? 2048,
    stream: true,
  });

  let fullText = '';
  let buffer = '';
  let settled = false;
  const finish = (err, text) => {
    if (settled) return;
    settled = true;
    if (err) reject(err);
    else resolve(text);
  };

  const req = https.request({
    hostname: 'api.groq.com',
    port: 443,
    path: '/openai/v1/chat/completions',
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${GROQ_API_KEY}`,
      'Content-Length': Buffer.byteLength(payload),
    },
  }, (res) => {
    if (res.statusCode < 200 || res.statusCode >= 300) {
      let errBody = '';
      res.on('data', (c) => { errBody += c.toString(); });
      res.on('end', () => finish(new Error(`Groq stream HTTP ${res.statusCode}: ${errBody.slice(0, 200)}`)));
      return;
    }

    res.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const raw = trimmed.slice(5).trim();
        if (!raw || raw === '[DONE]') continue;
        try {
          const parsed = JSON.parse(raw);
          const token = parsed.choices?.[0]?.delta?.content;
          if (typeof token === 'string' && token.length > 0) {
            fullText += token;
            onToken(token);
          }
        } catch {}
      }
    });

    res.on('end', () => finish(null, fullText.trim()));
  });

  req.setTimeout(90000, () => {
    req.destroy();
    finish(new Error('Groq stream timeout sau 90s.'));
  });
  req.on('error', (err) => finish(new Error(`Lỗi kết nối Groq stream: ${err.message}`)));
  req.write(payload);
  req.end();
});

const callGemini = (prompt, options = {}) => new Promise((resolve, reject) => {
  if (!GEMINI_API_KEY) {
    reject(new Error('Chưa cấu hình GEMINI_API_KEY trong backend/.env.'));
    return;
  }
  const generationConfig = {
    temperature: options.temperature ?? 0.6,
    maxOutputTokens: options.num_predict ?? 2048,
  };
  if (options.format === 'json') {
    generationConfig.responseMimeType = 'application/json';
  }
  const payload = JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig,
  });

  const req = https.request({
    hostname: 'generativelanguage.googleapis.com',
    port: 443,
    path: `/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload),
    },
  }, (res) => {
    let data = '';
    res.on('data', (chunk) => { data += chunk; });
    res.on('end', () => {
      try {
        const parsed = JSON.parse(data);
        if (res.statusCode < 200 || res.statusCode >= 300 || parsed.error) {
          reject(new Error(`Gemini API lỗi: ${parsed.error?.message || `HTTP ${res.statusCode}`}`));
          return;
        }
        const parts = parsed.candidates?.[0]?.content?.parts || [];
        const text = parts.map((p) => p.text || '').join('');
        resolve(text.trim());
      } catch (err) {
        reject(new Error(`Không thể phân tích phản hồi Gemini: ${err.message}`));
      }
    });
  });

  req.setTimeout(90000, () => {
    req.destroy();
    reject(new Error('Gemini API timeout sau 90s.'));
  });
  req.on('error', (err) => reject(new Error(`Lỗi kết nối Gemini API: ${err.message}`)));
  req.write(payload);
  req.end();
});

const streamGemini = (prompt, options = {}, onToken = () => {}) => new Promise((resolve, reject) => {
  if (!GEMINI_API_KEY) {
    reject(new Error('Chưa cấu hình GEMINI_API_KEY trong backend/.env.'));
    return;
  }
  const payload = JSON.stringify({
    contents: [{ role: 'user', parts: [{ text: prompt }] }],
    generationConfig: {
      temperature: options.temperature ?? 0.6,
      maxOutputTokens: options.num_predict ?? 2048,
    },
  });

  let fullText = '';
  let buffer = '';
  let settled = false;
  const finish = (err, text) => {
    if (settled) return;
    settled = true;
    if (err) reject(err);
    else resolve(text);
  };

  const req = https.request({
    hostname: 'generativelanguage.googleapis.com',
    port: 443,
    path: `/v1beta/models/${encodeURIComponent(GEMINI_MODEL)}:streamGenerateContent?alt=sse&key=${encodeURIComponent(GEMINI_API_KEY)}`,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload),
    },
  }, (res) => {
    if (res.statusCode < 200 || res.statusCode >= 300) {
      let errBody = '';
      res.on('data', (c) => { errBody += c.toString(); });
      res.on('end', () => finish(new Error(`Gemini stream HTTP ${res.statusCode}: ${errBody.slice(0, 200)}`)));
      return;
    }

    res.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const raw = trimmed.slice(5).trim();
        if (!raw) continue;
        try {
          const parsed = JSON.parse(raw);
          const parts = parsed.candidates?.[0]?.content?.parts || [];
          const token = parts.map((p) => p.text || '').join('');
          if (token) {
            fullText += token;
            onToken(token);
          }
        } catch {}
      }
    });

    res.on('end', () => finish(null, fullText.trim()));
  });

  req.setTimeout(90000, () => {
    req.destroy();
    finish(new Error('Gemini stream timeout sau 90s.'));
  });
  req.on('error', (err) => finish(new Error(`Lỗi kết nối Gemini stream: ${err.message}`)));
  req.write(payload);
  req.end();
});

// ============================================================
// HÀM GỌI OLLAMA / HYBRID LLM API
// ============================================================
/**
 * Gọi LLM (Ollama local mặc định, hoặc Groq / Gemini nếu cấu hình AI_PROVIDER)
 * @param {string} prompt - Nội dung prompt
 * @param {object} options - Tùy chọn thêm (temperature, top_p, ...)
 * @returns {Promise<string>} - Văn bản được sinh ra
 */
const callDirectOllama = (prompt, options = {}) => {
  if (AI_PROVIDER === 'groq') return callGroq(prompt, options);
  if (AI_PROVIDER === 'gemini') return callGemini(prompt, options);

  return new Promise((resolve, reject) => {
  const requestBody = {
    model: OLLAMA_MODEL,
    prompt: prompt,
    stream: false,
    options: {
      temperature: options.temperature ?? 0.7,
      top_p: options.top_p ?? 0.9,
      num_predict: options.num_predict ?? 2048,
      ...options.extra,
    },
  };
  if (options.format) {
    requestBody.format = options.format;
  }
  const payload = JSON.stringify(requestBody);

  const urlObj = new URL(`${OLLAMA_BASE_URL}/api/generate`);
  const isHttps = urlObj.protocol === 'https:';
  const lib = isHttps ? https : http;

  const reqOptions = {
      hostname: urlObj.hostname,
      port: urlObj.port || (isHttps ? 443 : 80),
      path: urlObj.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
      },
    };

    const req = lib.request(reqOptions, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          if (parsed.error) {
            reject(new Error(`Ollama lỗi: ${parsed.error}`));
          } else {
            resolve((parsed.response || '').trim());
          }
        } catch (e) {
          reject(new Error(`Không thể phân tích phản hồi từ Ollama: ${e.message}`));
        }
      });
    });

    req.setTimeout(OLLAMA_TIMEOUT_MS, () => {
      req.destroy();
      reject(new Error(
        `Ollama timeout sau ${OLLAMA_TIMEOUT_MS / 1000}s. ` +
        `Model "${OLLAMA_MODEL}" có thể đang tải lần đầu hoặc máy chưa đủ RAM. ` +
        `Thử model nhẹ hơn: ollama pull qwen2.5:1.5b`
      ));
    });

    req.on('error', (err) => {
      if (err.code === 'ECONNREFUSED') {
        reject(new Error(
          'Không thể kết nối đến Ollama (ECONNREFUSED). ' +
          'Hãy đảm bảo Ollama đang chạy:\n' +
          '  1. Cài Ollama: https://ollama.com/download\n' +
          '  2. Chạy lệnh: ollama serve\n' +
          `  3. Tải model: ollama pull ${OLLAMA_MODEL}`
        ));
      } else {
        reject(new Error(`Lỗi kết nối Ollama: ${err.message}`));
      }
    });

    req.write(payload);
    req.end();
  });
};

const streamDirectOllama = (prompt, options = {}, onToken = () => {}) => {
  if (AI_PROVIDER === 'groq') return streamGroq(prompt, options, onToken);
  if (AI_PROVIDER === 'gemini') return streamGemini(prompt, options, onToken);

  return new Promise((resolve, reject) => {
  const requestBody = {
    model: OLLAMA_MODEL,
    prompt: prompt,
    stream: true,
    options: {
      temperature: options.temperature ?? 0.6,
      top_p: options.top_p ?? 0.9,
      num_predict: options.num_predict ?? 2048,
      ...options.extra,
    },
  };
  const payload = JSON.stringify(requestBody);
  const urlObj = new URL(`${OLLAMA_BASE_URL}/api/generate`);
  const isHttps = urlObj.protocol === 'https:';
  const lib = isHttps ? https : http;

  let fullText = '';
  let lineBuffer = '';
  let settled = false;

  const finish = (err, text) => {
    if (settled) return;
    settled = true;
    if (err) reject(err);
    else resolve(text);
  };

  const req = lib.request({
    hostname: urlObj.hostname,
    port: urlObj.port || (isHttps ? 443 : 80),
    path: urlObj.pathname,
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload),
    },
  }, (res) => {
    if (res.statusCode < 200 || res.statusCode >= 300) {
      let errBody = '';
      res.on('data', (c) => { errBody += c.toString(); });
      res.on('end', () => finish(new Error(`Ollama stream HTTP ${res.statusCode}: ${errBody.slice(0, 200)}`)));
      return;
    }

    res.on('data', (chunk) => {
      lineBuffer += chunk.toString('utf8');
      const lines = lineBuffer.split('\n');
      lineBuffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const parsed = JSON.parse(trimmed);
          if (parsed.error) {
            req.destroy();
            finish(new Error(`Ollama lỗi: ${parsed.error}`));
            return;
          }
          if (typeof parsed.response === 'string' && parsed.response.length > 0) {
            fullText += parsed.response;
            onToken(parsed.response);
          }
        } catch {
          // Bỏ qua dòng JSON chưa hoàn chỉnh
        }
      }
    });

    res.on('end', () => {
      if (lineBuffer.trim()) {
        try {
          const parsed = JSON.parse(lineBuffer.trim());
          if (typeof parsed.response === 'string' && parsed.response.length > 0) {
            fullText += parsed.response;
            onToken(parsed.response);
          }
        } catch {}
      }
      finish(null, fullText.trim());
    });
  });

  req.setTimeout(OLLAMA_TIMEOUT_MS, () => {
    req.destroy();
    finish(new Error(`Ollama stream timeout sau ${OLLAMA_TIMEOUT_MS / 1000}s.`));
  });

  req.on('error', (err) => {
    if (err.code === 'ECONNREFUSED') {
      finish(new Error('Không thể kết nối đến Ollama (ECONNREFUSED). Hãy chạy `ollama serve`.'));
    } else {
      finish(new Error(`Lỗi kết nối Ollama stream: ${err.message}`));
    }
  });

  req.write(payload);
  req.end();
  });
};

const callOllama = async (prompt, options = {}) => {
  if (AI_PROVIDER === 'groq' || AI_PROVIDER === 'gemini') {
    return callDirectOllama(prompt, options);
  }
  if (AI_SERVICE_URL) {
    try {
      const result = await requestAiService('/generate', { prompt, options });
      if (typeof result.response === 'string' && result.response.trim()) {
        return result.response.trim();
      }
    } catch (err) {
      console.warn(`[AI Service] /generate fallback to direct Ollama (${OLLAMA_BASE_URL}): ${err.message}`);
    }
  }
  return callDirectOllama(prompt, options);
};

/**
 * Kiểm tra trạng thái hoạt động của LLM Provider (Ollama local hoặc Groq / Gemini Cloud)
 */
const checkOllamaHealth = () => {
  if (AI_PROVIDER === 'groq') {
    return Promise.resolve({
      running: Boolean(GROQ_API_KEY),
      provider: 'groq',
      models: GROQ_API_KEY ? [GROQ_MODEL] : [],
    });
  }
  if (AI_PROVIDER === 'gemini') {
    return Promise.resolve({
      running: Boolean(GEMINI_API_KEY),
      provider: 'gemini',
      models: GEMINI_API_KEY ? [GEMINI_MODEL] : [],
    });
  }
  return new Promise((resolve) => {
    const urlObj = new URL(`${OLLAMA_BASE_URL}/api/tags`);
    const lib = urlObj.protocol === 'https:' ? https : http;

    const req = lib.get(`${OLLAMA_BASE_URL}/api/tags`, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          const models = (parsed.models || []).map((m) => m.name);
          resolve({ running: true, models });
        } catch {
          resolve({ running: true, models: [] });
        }
      });
    });

    req.setTimeout(5000, () => {
      req.destroy();
      resolve({ running: false, models: [] });
    });

    req.on('error', () => {
      resolve({ running: false, models: [] });
    });
  });
};

const checkAiHealth = () => {
  if (AI_PROVIDER === 'groq' || AI_PROVIDER === 'gemini' || !AI_SERVICE_URL) {
    return checkOllamaHealth().then((health) => ({
      ...health,
      aiServiceEnabled: false,
      aiServiceRunning: false,
      aiServiceReady: false,
      aiServiceStatus: AI_PROVIDER === 'ollama' ? 'not_configured' : `cloud_${AI_PROVIDER}`,
      ollamaRunning: health.running,
      answerMode: AI_PROVIDER,
      qaCheckpointAvailable: false,
      embeddingModelLoaded: false,
    }));
  }
  return new Promise((resolve) => {
    const urlObj = new URL(`${AI_SERVICE_URL}/health`);
    const lib = urlObj.protocol === 'https:' ? https : http;
    const request = lib.get(urlObj, (response) => {
      let data = '';
      response.on('data', (chunk) => { data += chunk; });
      response.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve({
            running: response.statusCode === 200 && parsed.status === 'ready',
            models: Array.isArray(parsed.available_models) ? parsed.available_models : [],
            aiServiceEnabled: true,
            aiServiceRunning: true,
            aiServiceReady: response.statusCode === 200 && parsed.status === 'ready',
            aiServiceStatus: parsed.status || 'unavailable',
            ollamaRunning: parsed.ollama_running === true,
            answerMode: parsed.answer_mode || null,
            qaCheckpointAvailable: parsed.qa_checkpoint_available === true,
            embeddingModelLoaded: parsed.embedding_model_loaded === true,
          });
        } catch {
          resolve({
            running: false,
            models: [],
            aiServiceEnabled: true,
            aiServiceRunning: false,
            aiServiceReady: false,
            aiServiceStatus: 'invalid_response',
            ollamaRunning: false,
          });
        }
      });
    });
    request.setTimeout(5000, async () => {
      request.destroy();
      const ollama = await checkOllamaHealth();
      resolve({
        running: ollama.running,
        models: ollama.models,
        aiServiceEnabled: true,
        aiServiceRunning: false,
        aiServiceReady: false,
        aiServiceStatus: 'timeout',
        ollamaRunning: ollama.running,
        answerMode: ollama.running ? 'ollama_direct' : null,
      });
    });
    request.on('error', async () => {
      const ollama = await checkOllamaHealth();
      resolve({
        running: ollama.running,
        models: ollama.models,
        aiServiceEnabled: true,
        aiServiceRunning: false,
        aiServiceReady: false,
        aiServiceStatus: 'unavailable',
        ollamaRunning: ollama.running,
        answerMode: ollama.running ? 'ollama_direct' : null,
      });
    });
  });
};

const createEmbeddings = async (input) => {
  if (!AI_SERVICE_URL) {
    throw new Error('Local embeddings require the configured Python AI Service.');
  }
  const texts = Array.isArray(input) ? input : [input];
  if (!texts.length || texts.some((text) => typeof text !== 'string' || !text.trim())) {
    throw new Error('Embedding input must contain non-empty text.');
  }
  const embeddings = [];
  for (let offset = 0; offset < texts.length; offset += 32) {
    const result = await requestAiService('/embed', { input: texts.slice(offset, offset + 32) });
    const expectedCount = Math.min(32, texts.length - offset);
    if (!Array.isArray(result.embeddings) || result.embeddings.length !== expectedCount ||
        result.embeddings.some((vector) => !Array.isArray(vector) || !vector.length ||
          vector.some((value) => !Number.isFinite(value)))) {
      throw new Error('Python AI Service returned invalid embeddings.');
    }
    embeddings.push(...result.embeddings);
  }
  return embeddings;
};

const createEmbedding = async (input) => (await createEmbeddings(input))[0];

const ocrPDF = async (input) => {
  if (!AI_SERVICE_URL) throw new Error('PDF OCR requires the configured Python AI Service.');
  const pdf = Buffer.isBuffer(input) ? input : fs.readFileSync(input);
  const result = await requestAiService('/ocr', pdf);
  if (typeof result.text !== 'string' || !result.text.trim()) {
    throw new Error('Python AI Service returned no OCR text.');
  }
  return result;
};

const answerWithContext = async (question, context, maxAnswerTokens = 192) => {
  if (AI_SERVICE_URL) {
    try {
      const result = await requestAiService('/answer', {
        question,
        context,
        max_answer_tokens: Math.min(64, Math.max(1, maxAnswerTokens)),
      });
      if (typeof result.answer === 'string' && result.answer.trim()) {
        return result;
      }
    } catch (err) {
      console.warn(`[AI Service] /answer fallback to direct Ollama (${OLLAMA_MODEL}): ${err.message}`);
    }
  }

  const prompt = `Bạn là trợ lý học tập EduMind AI. Hãy trả lời câu hỏi của sinh viên bằng tiếng Việt rõ ràng, chính xác, CHỈ dựa trên các đoạn tài liệu ngữ cảnh dưới đây.
Nếu có thể, hãy trích dẫn nguồn bằng ký hiệu [Đoạn 1], [Đoạn 2]...
Nếu ngữ cảnh không chứa thông tin để trả lời, hãy nói rõ là tài liệu chưa đề cập.

NGỮ CẢNH TÀI LIỆU:
${String(context || '').slice(0, 6000)}

CÂU HỎI CỦA SINH VIÊN:
${question}

TRẢ LỜI:`;

  const answer = await callDirectOllama(prompt, {
    temperature: 0.3,
    num_predict: 1024,
  });

  return {
    answer,
    model_mode: 'ollama_direct',
    model: OLLAMA_MODEL,
  };
};

// ============================================================
// TRÍCH XUẤT VĂN BẢN TỪ FILE
// ============================================================
/**
 * Trích xuất văn bản từ file PDF
 */
const extractTextFromPDF = async (input) => {
  let parser;
  try {
    let dataBuffer;
    if (typeof input === 'string') {
      dataBuffer = fs.readFileSync(input);
    } else {
      dataBuffer = input;
    }
    parser = new PDFParse({ data: dataBuffer });
    const data = await parser.getText();
    return (data.text || '').trim();
  } catch (error) {
    console.error('[PDF Extract Error]:', error.message);
    throw new Error(`Lỗi khi đọc nội dung file PDF: ${error.message}`);
  } finally {
    if (parser) await parser.destroy();
  }
};

const extractTextFromDOCX = async (input) => {
  try {
    const result = await mammoth.extractRawText({ path: input });
    return result.value.trim();
  } catch (error) {
    throw new Error(`Lỗi khi đọc nội dung file DOCX: ${error.message}`);
  }
};

const decodeXmlEntities = (str) => String(str || '')
  .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
  .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
  .replace(/&amp;/g, '&')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"')
  .replace(/&apos;/g, "'");

const extractDrawingMlParagraphs = (xml) => {
  const paragraphs = [];
  const pMatches = xml.match(/<a:p\b[^>]*>[\s\S]*?<\/a:p>/g) || [];
  for (const pXml of pMatches) {
    const tMatches = pXml.match(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g) || [];
    const line = tMatches
      .map((t) => decodeXmlEntities(t.replace(/<[^>]+>/g, '')))
      .join('')
      .trim();
    if (line) paragraphs.push(line);
  }
  return paragraphs.join('\n');
};

/**
 * Trích xuất toàn bộ văn bản từng slide (và ghi chú giảng viên nếu có) từ file PowerPoint (.pptx)
 */
const extractTextFromPPTX = async (input) => {
  try {
    const buffer = typeof input === 'string' ? fs.readFileSync(input) : input;
    const zip = await JSZip.loadAsync(buffer);

    const slideFiles = Object.keys(zip.files)
      .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
      .sort((a, b) => {
        const numA = parseInt(a.match(/slide(\d+)\.xml/i)[1], 10);
        const numB = parseInt(b.match(/slide(\d+)\.xml/i)[1], 10);
        return numA - numB;
      });

    if (!slideFiles.length) {
      return '';
    }

    const sections = [];
    for (const slidePath of slideFiles) {
      const slideNum = slidePath.match(/slide(\d+)\.xml/i)[1];
      const slideXml = await zip.files[slidePath].async('string');
      const slideText = extractDrawingMlParagraphs(slideXml);

      const notesPath = `ppt/notesSlides/notesSlide${slideNum}.xml`;
      let notesText = '';
      if (zip.files[notesPath]) {
        const notesXml = await zip.files[notesPath].async('string');
        notesText = extractDrawingMlParagraphs(notesXml);
      }

      if (slideText || notesText) {
        let block = `--- Slide ${slideNum} ---`;
        if (slideText) block += `\n${slideText}`;
        if (notesText) block += `\n[Ghi chú slide ${slideNum}]\n${notesText}`;
        sections.push(block);
      }
    }

    return sections.join('\n\n').trim();
  } catch (error) {
    console.error('[PPTX Extract Error]:', error.message);
    throw new Error(`Lỗi khi đọc nội dung file PowerPoint (.pptx): ${error.message}`);
  }
};

// ============================================================
// HELPER: Trích xuất JSON sạch từ phản hồi AI
// ============================================================
const extractCleanJSON = (raw) => {
  let cleaned = String(raw || '').trim();

  // Xóa markdown code block nếu có
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();

  const tryParse = (str) => {
    try {
      return JSON.parse(str);
    } catch {
      // Sửa lỗi dấu phẩy thừa trước ] hoặc }
      const repaired = str.replace(/,\s*([}\]])/g, '$1');
      try {
        return JSON.parse(repaired);
      } catch {
        return null;
      }
    }
  };

  const direct = tryParse(cleaned);
  if (direct !== null) return direct;

  // Thử tìm object JSON
  const objStart = cleaned.indexOf('{');
  const objEnd = cleaned.lastIndexOf('}');
  if (objStart !== -1 && objEnd > objStart) {
    const parsedObj = tryParse(cleaned.substring(objStart, objEnd + 1));
    if (parsedObj !== null) return parsedObj;
  }

  // Thử tìm mảng JSON
  const arrStart = cleaned.indexOf('[');
  const arrEnd = cleaned.lastIndexOf(']');
  if (arrStart !== -1 && arrEnd > arrStart) {
    const parsedArr = tryParse(cleaned.substring(arrStart, arrEnd + 1));
    if (parsedArr !== null) return parsedArr;
  }

  throw new Error(`Không thể phân tích JSON từ AI. Raw: ${cleaned.substring(0, 200)}`);
};

// ============================================================
// CÁC HÀM AI CHÍNH
// ============================================================

/**
 * Tóm tắt nội dung bài giảng thành các ý chính chuẩn Markdown
 */
const summarizeText = async (text) => {
  if (!text || text.trim().length === 0) {
    throw new Error('Tài liệu không có nội dung chữ để tóm tắt.');
  }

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

  return await callOllama(prompt, { temperature: 0.5, num_predict: 1200 });
};

/**
 * Trả lời thắc mắc của sinh viên dựa trên ngữ cảnh bài giảng (RAG)
 */
const askAI = async (textContext, question) => {
  if (!question || !question.trim()) {
    throw new Error('Vui lòng nhập câu hỏi cho AI.');
  }

  const contextSnippet = (textContext || '').slice(0, 10000);
  if (AI_SERVICE_URL && contextSnippet.trim()) {
    const result = await answerWithContext(question.trim(), contextSnippet);
    return result.answer;
  }

  const prompt = `Bạn là Trợ lý Học tập AI thông minh (EduMind AI), hỗ trợ sinh viên học tập.

NGỮ CẢNH TÀI LIỆU:
---
${contextSnippet || 'Không có tài liệu ngữ cảnh. Hãy trả lời dựa trên kiến thức chung.'}
---

CÂU HỎI CỦA SINH VIÊN: "${question.trim()}"

YÊU CẦU:
1. Đọc kỹ ngữ cảnh và trả lời câu hỏi chính xác, thân thiện, có tính sư phạm cao
2. Trích dẫn phần liên quan trong tài liệu nếu có
3. Định dạng bằng Markdown (in đậm, danh sách, bảng, code block nếu là lập trình)
4. Trả lời bằng tiếng Việt

TRẢ LỜI:`;

  return await callOllama(prompt, { temperature: 0.6, num_predict: 1500 });
};

/**
 * Giải thích kiến thức theo nhiều mức độ khác nhau
 * @param {string} concept - Khái niệm cần giải thích
 * @param {string} level - 'simple' | 'student' | 'expert' | 'analogy'
 */
const explainConcept = async (concept, level = 'student') => {
  if (!concept || !concept.trim()) {
    throw new Error('Vui lòng nhập khái niệm hoặc chủ đề cần giải thích.');
  }

  const levelMap = {
    simple:  'theo phong cách ELI5 (giải thích như cho học sinh cấp 2), dùng từ ngữ mộc mạc, gần gũi, tránh thuật ngữ học thuật',
    expert:  'theo mức độ Chuyên Gia/Kỹ Sư: đi sâu vào bản chất kỹ thuật, kiến trúc, cơ chế hoạt động, tối ưu hóa và trường hợp ngoại lệ',
    analogy: 'thông qua một Ẩn dụ thực tế (Analogy) hoặc ví dụ đời thường sinh động, giúp người đọc hình dung bức tranh toàn cảnh',
    student: 'theo mức độ Sinh Viên Đại Học: đầy đủ định nghĩa chuẩn, ý nghĩa, công thức/nguyên lý và ví dụ minh họa',
  };

  const instruction = levelMap[level] || levelMap.student;

  const prompt = `Bạn là chuyên gia sư phạm và Trợ lý AI EduMind. Hãy giải thích chủ đề sau: "${concept.trim()}"

CẤP ĐỘ GIẢI THÍCH: ${instruction}

CẤU TRÚC PHẢN HỒI (Markdown tiếng Việt):
## 📌 Định nghĩa cốt lõi
(Khái niệm này là gì trong 1-2 câu ngắn gọn)

## 🔍 Giải thích chi tiết
(Phân tích rõ ràng theo cấp độ được yêu cầu)

## 💡 Ví dụ minh họa
(Tình huống thực tế hoặc bài toán cụ thể)

## ✅ Tổng kết
(Câu chốt để ghi nhớ lâu dài)

BẮT ĐẦU:`;

  return await callOllama(prompt, { temperature: 0.6, num_predict: 1500 });
};

/**
 * Hỗ trợ giải bài tập chi tiết từng bước
 * @param {string} problemText - Đề bài
 * @param {string} subjectContext - Môn học liên quan
 */
const solveHomework = async (problemText, subjectContext = '') => {
  if (!problemText || !problemText.trim()) {
    throw new Error('Vui lòng nhập nội dung đề bài tập.');
  }

  const prompt = `Bạn là Giáo sư kiêm Trợ lý giải bài tập EduMind AI.

Môn học: ${subjectContext || 'Khoa học kỹ thuật / Đại cương'}
--- ĐỀ BÀI ---
${problemText.trim()}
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

  return await callOllama(prompt, { temperature: 0.4, num_predict: 1500 });
};

/**
 * Sinh kế hoạch học tập cá nhân hóa (Study Plan)
 */
const generateStudyPlan = async ({ subjectName, goal, durationDays = 7, hoursPerDay = 2, currentLevel = 'Cơ bản' }) => {
  const prompt = `Bạn là Cố vấn Học tập AI cao cấp. Hãy lập Kế Hoạch Học Tập tối ưu:

- Môn học: ${subjectName}
- Mục tiêu: ${goal || 'Nắm vững kiến thức và đạt điểm cao'}
- Thời gian: ${durationDays} ngày
- Thời lượng: ${hoursPerDay} giờ/ngày
- Trình độ: ${currentLevel}

QUAN TRỌNG: Chỉ trả về JSON hợp lệ theo cấu trúc này, không thêm bất kỳ văn bản nào ngoài JSON:
{
  "title": "Lộ trình ôn tập ${subjectName} trong ${durationDays} ngày",
  "overview": "Mô tả chiến lược học tập",
  "days": [
    {
      "day": 1,
      "theme": "Chủ đề ngày 1",
      "tasks": ["Nhiệm vụ 1", "Nhiệm vụ 2", "Nhiệm vụ 3"],
      "estimatedHours": ${hoursPerDay}
    }
  ],
  "tips": ["Lời khuyên 1", "Lời khuyên 2", "Lời khuyên 3"]
}`;

  const rawText = await callOllama(prompt, { temperature: 0.4, num_predict: 2048, format: 'json' });
  return extractCleanJSON(rawText);
};

const normalizeQuizQuestions = (parsed, language = 'vi') => {
  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.questions)
      ? parsed.questions
      : Array.isArray(parsed?.quiz)
        ? parsed.quiz
        : [];

  const letters = ['A', 'B', 'C', 'D'];
  const valid = [];

  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const question = typeof item.question === 'string' ? item.question.trim() : '';
    if (!question || question.length < 10 || /^(câu hỏi|question)\s*\d+\??$/i.test(question)) continue;

    let rawOptions = Array.isArray(item.options) ? item.options : [];
    if (rawOptions.length !== 4) continue;

    const options = rawOptions
      .map((opt, idx) => {
        const text = String(opt || '').trim();
        if (!text || /^(lựa chọn|option)\s*\d+$/i.test(text.replace(/^[A-D][.)]\s*/i, ''))) return '';
        return /^[A-D][.)]\s+/i.test(text) ? text : `${letters[idx]}. ${text}`;
      })
      .filter(Boolean);
    if (options.length !== 4) continue;

    const rawAnswer = String(item.answer || '').trim().toUpperCase();
    const answerMatch = rawAnswer.match(/^([A-D])\b/);
    const answer = answerMatch ? answerMatch[1] : '';
    if (!letters.includes(answer)) continue;

    const explanation =
      typeof item.explanation === 'string' && item.explanation.trim().length > 3
        ? item.explanation.trim()
        : language === 'en'
          ? `The correct answer is ${answer} based on the document.`
          : `Đáp án đúng là ${answer} theo nội dung tài liệu.`;

    valid.push({ question, options, answer, explanation });
  }

  return valid;
};

const normalizeForDedup = (text) =>
  String(text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const isDuplicateQuestion = (candidateText, existingNormalizedList) => {
  const norm = normalizeForDedup(candidateText);
  if (!norm) return true;
  const candTokens = new Set(norm.split(' ').filter((w) => w.length >= 2));

  for (const prev of existingNormalizedList) {
    if (prev === norm) return true;
    const prevTokens = new Set(prev.split(' ').filter((w) => w.length >= 2));
    if (!candTokens.size || !prevTokens.size) continue;
    let intersection = 0;
    for (const token of candTokens) {
      if (prevTokens.has(token)) intersection += 1;
    }
    const union = candTokens.size + prevTokens.size - intersection;
    if (union > 0 && intersection / union >= 0.68) {
      return true;
    }
  }
  return false;
};

const QUIZ_ANGLES = [
  'tập trung vào định nghĩa, khái niệm cốt lõi và thuật ngữ quan trọng',
  'tập trung vào so sánh, phân biệt ưu nhược điểm và điều kiện áp dụng',
  'tập trung vào phân tích cơ chế hoạt động, quy trình từng bước và công thức/độ phức tạp',
  'tập trung vào tình huống thực tế, ví dụ ứng dụng và ngoại lệ dễ nhầm lẫn',
];

const QUIZ_ANGLES_EN = [
  'focusing on core definitions, concepts, and key terminology',
  'focusing on comparisons, pros/cons, and conditions of applicability',
  'focusing on underlying mechanisms, step-by-step workflows, and formulas/complexity',
  'focusing on practical scenarios, real-world applications, and common edge cases',
];

/**
 * Sinh N câu hỏi trắc nghiệm khác nhau từ tài liệu (hỗ trợ 5 / 10 / 20 câu, tiếng Việt hoặc tiếng Anh)
 * @param {string} textContext
 * @param {{ count?: number, excludeQuestions?: string[], language?: 'vi' | 'en' }} options
 */
const generateQuiz = async (textContext, options = {}) => {
  if (!textContext || textContext.trim().length === 0) {
    throw new Error('Tài liệu không có nội dung để tạo bài trắc nghiệm.');
  }

  const targetCount = Math.min(20, Math.max(1, Number(options.count) || 5));
  const language = options.language === 'en' ? 'en' : 'vi';
  const initialExcluded = Array.isArray(options.excludeQuestions)
    ? options.excludeQuestions.filter((q) => typeof q === 'string' && q.trim())
    : [];

  const fullText = textContext.trim();
  const collected = [];
  const seenNormalized = initialExcluded.map(normalizeForDedup).filter(Boolean);
  const seenRawQuestions = [...initialExcluded];

  const maxBatches = Math.ceil(targetCount / 5) + 2;
  let lastError = null;

  for (let batch = 0; batch < maxBatches && collected.length < targetCount; batch += 1) {
    const remaining = targetCount - collected.length;
    const batchSize = Math.min(5, remaining);

    // Xoay lát cắt tài liệu nếu tài liệu dài để mỗi batch khai thác phần kiến thức khác nhau
    const windowSize = 6500;
    let contextSnippet;
    if (fullText.length <= windowSize) {
      contextSnippet = fullText;
    } else {
      const maxStart = fullText.length - windowSize;
      const start = Math.floor(((batch % 4) / 3) * maxStart);
      contextSnippet = fullText.slice(start, start + windowSize);
    }

    const recentExcluded = seenRawQuestions.slice(-18);
    let prompt;

    if (language === 'en') {
      const angleEn = QUIZ_ANGLES_EN[batch % QUIZ_ANGLES_EN.length];
      const excludeBlockEn = recentExcluded.length
        ? `\nDO NOT repeat or paraphrase any of the following existing questions:\n${recentExcluded
            .map((q, idx) => `${idx + 1}. ${q}`)
            .join('\n')}\n`
        : '';

      prompt = `You are a university professor. Read the document carefully and create EXACTLY ${batchSize} NEW, DISTINCT multiple-choice questions strictly in ENGLISH (${angleEn}).
Even if the source document is written in Vietnamese or another language, you MUST write ALL questions, all 4 options, and all explanations in natural academic ENGLISH.
NEVER write placeholder text like "Question 1?" or "Option 1".
${excludeBlockEn}
--- DOCUMENT CONTENT ---
${contextSnippet}
------------------------

Return ONLY valid JSON (top-level object with key "questions" containing an array of ${batchSize} items):
Each item in "questions" must have exactly 4 fields:
- "question": a clear, specific, self-contained question in English
- "options": an array of exactly 4 strings starting with "A. ", "B. ", "C. ", "D. " in English
- "answer": a single uppercase letter "A", "B", "C", or "D"
- "explanation": a concise explanation in English of why that answer is correct

Return ONLY valid JSON.`;
    } else {
      const angle = QUIZ_ANGLES[batch % QUIZ_ANGLES.length];
      const excludeBlock = recentExcluded.length
        ? `\nTUYỆT ĐỐI KHÔNG lặp lại hoặc hỏi trùng ý với các câu hỏi đã có sau:\n${recentExcluded
            .map((q, idx) => `${idx + 1}. ${q}`)
            .join('\n')}\n`
        : '';

      prompt = `Bạn là giảng viên đại học. Hãy đọc kỹ tài liệu dưới đây và tạo ĐÚNG ${batchSize} câu hỏi trắc nghiệm MỚI, KHÁC NHAU hoàn toàn bằng TIẾNG VIỆT (${angle}).
QUAN TRỌNG: Dù tài liệu gốc viết bằng tiếng Anh hay ngôn ngữ khác, BẮT BUỘC phải viết toàn bộ câu hỏi, 4 đáp án A/B/C/D và phần giải thích bằng TIẾNG VIỆT tự nhiên (có thể giữ nguyên thuật ngữ chuyên ngành tiếng Anh trong ngoặc nếu cần).
TUYỆT ĐỐI không viết nội dung mẫu chung chung như "Câu hỏi 1?" hay "Lựa chọn 1".
${excludeBlock}
--- NỘI DUNG TÀI LIỆU ---
${contextSnippet}
-------------------------

Yêu cầu định dạng JSON duy nhất (top-level object có khóa "questions" là mảng ${batchSize} phần tử):
Mỗi phần tử trong mảng "questions" gồm đúng 4 trường:
- "question": chuỗi câu hỏi cụ thể, độc lập, viết bằng tiếng Việt
- "options": mảng đúng 4 đáp án tiếng Việt bắt đầu bằng "A. ", "B. ", "C. ", "D. "
- "answer": chỉ 1 chữ cái in hoa "A", "B", "C" hoặc "D"
- "explanation": giải thích ngắn gọn bằng tiếng Việt vì sao đáp án đó đúng

Chỉ trả về JSON hợp lệ.`;
    }

    try {
      const rawText = await callOllama(prompt, {
        temperature: Math.min(0.75, 0.35 + batch * 0.08),
        num_predict: 2500,
        format: 'json',
      });
      const parsed = extractCleanJSON(rawText);
      const candidates = normalizeQuizQuestions(parsed, language);

      for (const q of candidates) {
        if (collected.length >= targetCount) break;
        if (!isDuplicateQuestion(q.question, seenNormalized)) {
          collected.push(q);
          seenNormalized.push(normalizeForDedup(q.question));
          seenRawQuestions.push(q.question);
        }
      }
    } catch (err) {
      lastError = err;
      console.warn(`[generateQuiz] Batch ${batch + 1} thất bại:`, err.message);
    }
  }

  if (collected.length > 0) {
    return collected.slice(0, targetCount);
  }

  throw lastError || new Error('Không thể tạo bài trắc nghiệm từ AI. Vui lòng thử lại.');
};

const generateEssayQuiz = async (textContext, count = 5, difficulty = 'trung bình') => {
  if (!textContext || !textContext.trim()) {
    throw new Error('Tài liệu không có nội dung để tạo câu hỏi tự luận.');
  }
  const prompt = `Dựa duy nhất vào tài liệu dưới đây, tạo ${count} câu hỏi tự luận ${difficulty}.
Mỗi câu gồm question, referenceAnswer, rubric (mảng tiêu chí chấm), difficulty.
Chỉ trả về JSON hợp lệ dạng {"questions":[...]} bằng tiếng Việt.
Tài liệu:
${textContext.slice(0, 10000)}`;
  const raw = await callOllama(prompt, { temperature: 0.4, num_predict: 2500, format: 'json' });
  const result = extractCleanJSON(raw);
  const questions = Array.isArray(result) ? result : result.questions;
  if (!Array.isArray(questions) || !questions.length ||
      questions.some((item) => !item.question || !item.referenceAnswer || !Array.isArray(item.rubric))) {
    throw new Error('AI trả về bộ câu hỏi tự luận không đúng định dạng.');
  }
  return questions;
};

const gradeEssayAnswer = async ({ question, referenceAnswer, rubric, answer }) => {
  if (!answer || !answer.trim()) throw new Error('Vui lòng nhập câu trả lời.');
  const prompt = `Chấm câu trả lời tự luận dựa trên đáp án tham khảo và tiêu chí. Chấm công bằng, không bịa kiến thức.
Chỉ trả về JSON hợp lệ: {"score":number,"maxScore":number,"feedback":"...","criterionResults":[{"criterion":"...","score":number,"feedback":"..."}]}
Câu hỏi: ${question}
Đáp án tham khảo: ${referenceAnswer}
Tiêu chí: ${JSON.stringify(rubric)}
Câu trả lời của sinh viên: ${answer}`;
  const raw = await callOllama(prompt, { temperature: 0.1, num_predict: 1200, format: 'json' });
  const result = extractCleanJSON(raw);
  if (!Number.isFinite(Number(result.score)) || !Number.isFinite(Number(result.maxScore)) ||
      Number(result.score) < 0 || Number(result.maxScore) <= 0 ||
      Number(result.score) > Number(result.maxScore) || typeof result.feedback !== 'string') {
    throw new Error('AI trả về kết quả chấm điểm không hợp lệ.');
  }
  return result;
};

const normalizeFlashcards = (parsed) => {
  const list = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.flashcards)
      ? parsed.flashcards
      : Array.isArray(parsed?.cards)
        ? parsed.cards
        : [];

  const valid = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const front = typeof item.front === 'string' ? item.front.trim() : '';
    const back = typeof item.back === 'string' ? item.back.trim() : '';
    if (!front || !back || front.length < 2 || back.length < 4) continue;
    const hint =
      typeof item.hint === 'string' && item.hint.trim()
        ? item.hint.trim()
        : 'Ôn lại khái niệm chính trong tài liệu.';
    valid.push({ front, back, hint });
  }
  return valid;
};

/**
 * Sinh 6 thẻ ghi nhớ (Flashcards) từ tài liệu (JSON mode + retry tự động)
 */
const generateFlashcards = async (textContext) => {
  if (!textContext || textContext.trim().length === 0) {
    throw new Error('Tài liệu không có nội dung để tạo thẻ ghi nhớ.');
  }

  const contextSnippet = textContext.slice(0, 8000);
  const prompt = `Bạn là trợ lý học tập EduMind AI. Từ nội dung tài liệu dưới đây, hãy trích xuất ĐÚNG 6 khái niệm hoặc thuật ngữ quan trọng bằng tiếng Việt để tạo thẻ Flashcard ôn tập.

--- NỘI DUNG TÀI LIỆU ---
${contextSnippet}
-------------------------

Yêu cầu định dạng JSON duy nhất (top-level object có khóa "flashcards" là mảng 6 phần tử):
Mỗi phần tử trong mảng "flashcards" gồm đúng 3 trường chuỗi:
- "front": thuật ngữ hoặc câu hỏi ngắn gọn
- "back": định nghĩa hoặc giải thích chính xác dựa trên tài liệu
- "hint": gợi ý ngắn gọn để dễ nhớ

Chỉ trả về JSON hợp lệ.`;

  let lastError = null;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const rawText = await callOllama(prompt, {
        temperature: attempt === 1 ? 0.35 : 0.5,
        num_predict: 2048,
        format: 'json',
      });
      const parsed = extractCleanJSON(rawText);
      const cards = normalizeFlashcards(parsed);
      if (cards.length >= 3) {
        return cards.slice(0, 6);
      }
      lastError = new Error('AI tạo chưa đủ thẻ Flashcard hợp lệ từ tài liệu.');
    } catch (err) {
      lastError = err;
      console.warn(`[generateFlashcards] Lần thử ${attempt}/3 thất bại:`, err.message);
    }
  }

  throw lastError || new Error('Không thể tạo bộ Flashcard từ AI. Vui lòng thử lại.');
};

// ============================================================
// EXPORT
// ============================================================
module.exports = {
  extractTextFromPDF,
  extractTextFromDOCX,
  extractTextFromPPTX,
  summarizeText,
  askAI,
  answerWithContext,
  explainConcept,
  solveHomework,
  generateStudyPlan,
  generateQuiz,
  generateEssayQuiz,
  gradeEssayAnswer,
  generateFlashcards,
  checkOllamaHealth,
  checkAiHealth,
  streamDirectOllama,
  createEmbedding,
  createEmbeddings,
  ocrPDF,
  AI_PROVIDER,
  OLLAMA_MODEL: getActiveModelName(),
  OLLAMA_BASE_URL,
  OLLAMA_EMBEDDING_MODEL,
  AI_SERVICE_URL,
};
