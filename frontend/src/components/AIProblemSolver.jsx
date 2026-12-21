import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  BookOpenCheck,
  Brain,
  Check,
  ClipboardPaste,
  Clock,
  Copy,
  Download,
  Eraser,
  Eye,
  History,
  ImagePlus,
  Loader2,
  Printer,
  RefreshCw,
  ScanText,
  Search,
  Sparkles,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import api from '../services/api';
import { streamSsePost } from '../services/streamClient';
import { downloadMarkdown, exportMarkdownToPdf } from '../utils/exportUtils';

const LEVEL_LABELS = {
  simple: 'Cơ bản',
  student: 'Sinh viên ĐH',
  expert: 'Chuyên sâu',
  analogy: 'Ví dụ & Ẩn dụ',
};

const QUICK_SAMPLES = {
  solve: [
    'Phân tích độ phức tạp thời gian của thuật toán Merge Sort theo định lý thợ (Master Theorem).',
    'Cho lược đồ quan hệ R(A, B, C, D, E) với tập phụ thuộc hàm F = {A -> B, BC -> D, D -> E}. Tìm khóa chính và kiểm tra dạng chuẩn 3NF.',
    'Tìm đường đi ngắn nhất từ đỉnh S đến đỉnh G bằng thuật toán A* với hàm heuristic h(n).',
  ],
  explain: [
    'Sự khác nhau giữa BFS, DFS và A* trong tìm kiếm không gian trạng thái',
    'Tính chất ACID trong Hệ quản trị Cơ sở dữ liệu',
    'Overfitting và Underfitting trong Machine Learning kèm cách khắc phục',
  ],
};

const formatBytes = (bytes) => {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const formatOcrStatus = (status) => {
  const map = {
    'loading tesseract core': 'Đang tải bộ máy nhận diện chữ...',
    'initializing tesseract': 'Đang khởi tạo OCR...',
    'loading language traineddata': 'Đang tải gói ngôn ngữ Tiếng Việt & Anh...',
    'initializing api': 'Đang chuẩn bị nhận diện...',
    'recognizing text': 'Đang đọc chữ từ ảnh đề bài...',
  };
  return map[status] || 'Đang quét nội dung ảnh...';
};

export default function AIProblemSolver({ subjects = [], showToast }) {
  const [mode, setMode] = useState('solve');
  const [problem, setProblem] = useState('');
  const [subject, setSubject] = useState('');
  const [level, setLevel] = useState('student');
  const [result, setResult] = useState('');
  const [activeHistoryItem, setActiveHistoryItem] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [copiedResult, setCopiedResult] = useState(false);

  // Image paste / upload & OCR state
  const [attachedImage, setAttachedImage] = useState(null); // { url, name, size, file }
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrStatusText, setOcrStatusText] = useState('');
  const [ocrLang, setOcrLang] = useState('vie+eng');
  const [autoSolveAfterOcr, setAutoSolveAfterOcr] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [zoomImageOpen, setZoomImageOpen] = useState(false);
  const fileInputRef = useRef(null);
  const textareaRef = useRef(null);

  // History State (from study_records)
  const [history, setHistory] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [deletingHistoryId, setDeletingHistoryId] = useState(null);
  const [historySearch, setHistorySearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState('all'); // 'all' | 'solve' | 'explain'

  const loadHistory = useCallback(async () => {
    if (!localStorage.getItem('studyai_token')) {
      setHistory([]);
      return;
    }
    try {
      setLoadingHistory(true);
      const res = await api.get('/ai/solver-history');
      setHistory(res.data?.data || []);
    } catch {
      setHistory([]);
    } finally {
      setLoadingHistory(false);
    }
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  // Cleanup object URL on unmount or image change
  useEffect(() => {
    return () => {
      if (attachedImage?.url) {
        URL.revokeObjectURL(attachedImage.url);
      }
    };
  }, [attachedImage]);

  const executeSolve = useCallback(
    async (textOverride) => {
      const cleanText = (typeof textOverride === 'string' ? textOverride : problem).trim();
      if (!cleanText) {
        setError(mode === 'solve' ? 'Hãy nhập hoặc dán ảnh đề bài cần giải.' : 'Hãy nhập khái niệm cần giải thích.');
        return;
      }

      try {
        setLoading(true);
        setError('');
        setResult('');
        setActiveHistoryItem(null);
        let streamedText = '';
        try {
          const streamPath = mode === 'solve' ? '/ai/solve-exercise/stream' : '/ai/explain/stream';
          const body =
            mode === 'solve'
              ? { problem: cleanText, subject }
              : { concept: cleanText, level };
          await streamSsePost(streamPath, body, {
            onToken: (_token, fullText) => {
              streamedText = fullText;
              setResult(fullText);
            },
          });
          if (!streamedText.trim()) throw new Error('Stream rỗng.');
        } catch (streamErr) {
          if (streamedText.trim()) throw streamErr;
          const response =
            mode === 'solve'
              ? await api.post('/ai/solve-exercise', { problem: cleanText, subject }, { timeout: 300000 })
              : await api.post('/ai/explain', { concept: cleanText, level }, { timeout: 300000 });
          if (!response.data?.success) throw new Error('AI không trả về kết quả.');
          setResult(response.data?.data?.solution || response.data?.data?.explanation || '');
        }
        loadHistory();
      } catch (requestError) {
        setError(requestError.message || 'Không thể nhận phản hồi từ AI Service.');
        showToast?.(requestError.message || 'Không thể kết nối dịch vụ AI.', 'error');
      } finally {
        setLoading(false);
      }
    },
    [problem, mode, subject, level, loadHistory, showToast]
  );

  const runOcrOnImage = useCallback(
    async (imageSource, lang = ocrLang) => {
      try {
        setOcrLoading(true);
        setOcrProgress(5);
        setOcrStatusText('Đang khởi tạo bộ đọc ảnh (OCR)...');
        setError('');

        const { createWorker } = await import('tesseract.js');
        const worker = await createWorker(lang, 1, {
          logger: (m) => {
            if (m.status) {
              setOcrStatusText(formatOcrStatus(m.status));
            }
            if (typeof m.progress === 'number') {
              setOcrProgress(Math.max(5, Math.min(99, Math.round(m.progress * 100))));
            }
          },
        });

        const {
          data: { text },
        } = await worker.recognize(imageSource);
        await worker.terminate();

        const cleanedText = (text || '')
          .replace(/\r\n/g, '\n')
          .replace(/\n{3,}/g, '\n\n')
          .trim();

        setOcrProgress(100);

        if (!cleanedText) {
          showToast?.('Không đọc được chữ rõ ràng từ ảnh. Hãy thử ảnh nét hơn hoặc gõ bổ sung.', 'error');
          return;
        }

        let nextProblem = '';
        setProblem((prev) => {
          const base = prev.trim();
          nextProblem = base ? `${base}\n\n${cleanedText}` : cleanedText;
          return nextProblem;
        });

        showToast?.('Đã nhận diện chữ từ ảnh thành công!', 'success');

        if (autoSolveAfterOcr) {
          setTimeout(() => {
            executeSolve(nextProblem || cleanedText);
          }, 150);
        } else {
          textareaRef.current?.focus();
        }
      } catch (err) {
        console.error('[Image OCR error]:', err);
        showToast?.('Không thể nhận diện chữ từ ảnh. Vui lòng thử lại.', 'error');
      } finally {
        setOcrLoading(false);
        setOcrStatusText('');
      }
    },
    [ocrLang, autoSolveAfterOcr, executeSolve, showToast]
  );

  const handleImageFile = useCallback(
    (file) => {
      if (!file) return;
      if (!file.type || !file.type.startsWith('image/')) {
        showToast?.('Vui lòng chỉ dán hoặc chọn tệp hình ảnh (PNG, JPG, WEBP).', 'error');
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        showToast?.('Ảnh vượt quá 15MB. Vui lòng chọn ảnh nhẹ hơn.', 'error');
        return;
      }

      const objectUrl = URL.createObjectURL(file);
      const imageObj = {
        url: objectUrl,
        name: file.name || `anh-de-bai-${new Date().toLocaleTimeString('vi-VN').replace(/:/g, '-')}.png`,
        size: file.size,
        file,
      };
      setAttachedImage((prev) => {
        if (prev?.url) URL.revokeObjectURL(prev.url);
        return imageObj;
      });
      runOcrOnImage(objectUrl, ocrLang);
    },
    [ocrLang, runOcrOnImage, showToast]
  );

  // Lắng nghe Ctrl+V toàn trang khi đang ở màn hình Giải bài tập
  useEffect(() => {
    const onGlobalPaste = (event) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.type && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            event.preventDefault();
            handleImageFile(file);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onGlobalPaste);
    return () => window.removeEventListener('paste', onGlobalPaste);
  }, [handleImageFile]);

  const handlePasteFromClipboardButton = async () => {
    try {
      if (!navigator.clipboard || !navigator.clipboard.read) {
        showToast?.('Trình duyệt không hỗ trợ nút dán nhanh — bạn hãy nhấn Ctrl+V trực tiếp!', 'error');
        return;
      }
      const clipboardItems = await navigator.clipboard.read();
      for (const clipItem of clipboardItems) {
        const imageType = clipItem.types.find((t) => t.startsWith('image/'));
        if (imageType) {
          const blob = await clipItem.getType(imageType);
          const file = new File([blob], 'clipboard-image.png', { type: imageType });
          handleImageFile(file);
          return;
        }
      }
      showToast?.('Không thấy ảnh trong bộ nhớ tạm (Clipboard). Hãy chụp màn hình hoặc copy ảnh rồi thử lại.', 'error');
    } catch {
      showToast?.('Hãy nhấn tổ hợp phím Ctrl + V trực tiếp để dán ảnh vào đây.', 'error');
    }
  };

  const handleRemoveImage = () => {
    setAttachedImage((prev) => {
      if (prev?.url) URL.revokeObjectURL(prev.url);
      return null;
    });
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClearAll = () => {
    setProblem('');
    handleRemoveImage();
    setError('');
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    executeSolve();
  };

  const handleKeyDown = (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter' && !loading && !ocrLoading) {
      event.preventDefault();
      executeSolve();
    }
  };

  const handleCopyResult = async () => {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(result);
      setCopiedResult(true);
      showToast?.('Đã sao chép lời giải vào clipboard!');
      setTimeout(() => setCopiedResult(false), 1800);
    } catch {
      showToast?.('Không thể sao chép tự động.', 'error');
    }
  };

  const handleViewHistoryItem = (item) => {
    const details = item.details || {};
    const isSolve = item.activity_type === 'solve';
    setMode(isSolve ? 'solve' : 'explain');
    setProblem(isSolve ? details.problem || '' : details.concept || '');
    if (isSolve) {
      setSubject(details.subject || '');
    } else {
      setLevel(details.level || 'student');
    }
    const savedAnswer = isSolve ? details.solution : details.explanation;
    setResult(
      savedAnswer ||
        '_Bản ghi cũ này được lưu trước khi bật lưu lời giải chi tiết. Bạn có thể bấm "Giải bài" / "Giải thích" để AI tạo lại và lưu đầy đủ._'
    );
    setActiveHistoryItem(item);
    setError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDeleteHistoryItem = async (item, e) => {
    e.stopPropagation();
    if (!window.confirm('Xóa mục lịch sử này?')) return;
    try {
      setDeletingHistoryId(item.id);
      await api.delete(`/ai/solver-history/${item.id}`);
      setHistory((prev) => prev.filter((row) => row.id !== item.id));
      if (activeHistoryItem?.id === item.id) {
        setActiveHistoryItem(null);
      }
      showToast?.('Đã xóa mục lịch sử.');
    } catch (err) {
      showToast?.(err.message || 'Không thể xóa mục lịch sử.', 'error');
    } finally {
      setDeletingHistoryId(null);
    }
  };

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return history.filter((item) => {
      if (historyFilter !== 'all' && item.activity_type !== historyFilter) return false;
      if (!q) return true;
      const details = item.details || {};
      const title = (details.problem || details.concept || '').toLowerCase();
      const sub = (details.subject || '').toLowerCase();
      return title.includes(q) || sub.includes(q);
    });
  }, [history, historySearch, historyFilter]);

  return (
    <section className="mx-auto max-w-6xl space-y-6">
      {/* Compact Light Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200/80">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Giải bài tập & Kiến thức AI
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Phân tích đề bài từng bước và giải thích khái niệm chuyên sâu với AI local.
          </p>
        </div>

        {/* Segmented Mode Switcher */}
        <div className="inline-flex self-start sm:self-auto rounded-xl border border-slate-200/80 bg-slate-100 p-1 gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              setMode('solve');
              setResult('');
              setActiveHistoryItem(null);
              setError('');
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
              mode === 'solve'
                ? 'bg-white text-indigo-600 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpenCheck className="h-3.5 w-3.5" />
            <span>Giải bài tập</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('explain');
              setResult('');
              setActiveHistoryItem(null);
              setError('');
            }}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
              mode === 'explain'
                ? 'bg-white text-indigo-600 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Giải thích khái niệm</span>
          </button>
        </div>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_330px]">
        {/* Main Solver Column */}
        <div className="min-w-0 space-y-5">

          {/* Unified Composer Card (supports Drag & Drop + Ctrl+V Image Paste) */}
          <form
            onSubmit={handleSubmit}
            onDragEnter={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDragActive(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDragActive(true);
            }}
            onDragLeave={(e) => {
              e.preventDefault();
              e.stopPropagation();
              if (e.currentTarget.contains(e.relatedTarget)) return;
              setDragActive(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setDragActive(false);
              const file = e.dataTransfer?.files?.[0];
              if (file) handleImageFile(file);
            }}
            className={`relative overflow-hidden rounded-2xl border bg-white shadow-xs transition-all ${
              dragActive
                ? 'border-indigo-500 ring-4 ring-indigo-500/15'
                : 'border-slate-200'
            }`}
          >
            {/* Hidden Image File Input */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleImageFile(file);
              }}
              className="hidden"
            />

            {/* Drag Overlay */}
            {dragActive && (
              <div className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-indigo-600/10 backdrop-blur-[2px]">
                <div className="rounded-2xl border-2 border-dashed border-indigo-600 bg-white/95 px-6 py-4 text-center shadow-lg">
                  <ImagePlus className="mx-auto h-8 w-8 text-indigo-600" />
                  <p className="mt-2 text-sm font-bold text-indigo-900">
                    Thả ảnh đề bài vào đây để tự động nhận diện chữ (OCR)
                  </p>
                </div>
              </div>
            )}

            {/* Top Action Bar inside Composer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-4 py-3 sm:px-5">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                {mode === 'solve' ? 'Nội dung đề bài' : 'Khái niệm / Chủ đề'}
              </span>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  disabled={ocrLoading}
                  onClick={handlePasteFromClipboardButton}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  <span>Dán ảnh</span>
                </button>

                <button
                  type="button"
                  disabled={ocrLoading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  <ImagePlus className="h-3.5 w-3.5 text-indigo-600" />
                  <span>Chọn ảnh</span>
                </button>
              </div>
            </div>

            {/* Attached Image Preview & OCR Progress Card */}
            {attachedImage && (
              <div className="border-b border-slate-100 bg-indigo-50/40 px-4 py-3.5 sm:px-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                  <div
                    onClick={() => setZoomImageOpen(true)}
                    title="Nhấn để phóng to ảnh"
                    className="group relative h-20 w-28 shrink-0 cursor-zoom-in overflow-hidden rounded-xl border border-indigo-200 bg-white shadow-xs"
                  >
                    <img
                      src={attachedImage.url}
                      alt="Ảnh đề bài"
                      className="h-full w-full object-cover transition-transform group-hover:scale-105"
                    />
                    <div className="absolute inset-0 flex items-center justify-center bg-slate-900/0 transition-colors group-hover:bg-slate-900/30">
                      <ZoomIn className="h-5 w-5 text-white opacity-0 transition-opacity group-hover:opacity-100" />
                    </div>
                  </div>

                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-800">
                          {attachedImage.name}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {formatBytes(attachedImage.size)} • Nhấn vào ảnh để xem phóng to
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleRemoveImage}
                        title="Xóa ảnh đính kèm"
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    {ocrLoading ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-[11px] font-semibold text-indigo-700">
                          <span className="inline-flex items-center gap-1.5">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            {ocrStatusText || 'Đang nhận diện chữ trong ảnh...'}
                          </span>
                          <span>{ocrProgress}%</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-indigo-100">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-violet-500 transition-all duration-200"
                            style={{ width: `${ocrProgress}%` }}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700 ring-1 ring-emerald-200">
                          <ScanText className="h-3 w-3" />
                          Đã quét chữ vào ô đề bài
                        </span>

                        <select
                          value={ocrLang}
                          onChange={(e) => {
                            const nextLang = e.target.value;
                            setOcrLang(nextLang);
                            runOcrOnImage(attachedImage.url, nextLang);
                          }}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none"
                        >
                          <option value="vie+eng">Ngôn ngữ: Việt + Anh</option>
                          <option value="eng">Ngôn ngữ: Chỉ Tiếng Anh</option>
                        </select>

                        <button
                          type="button"
                          onClick={() => runOcrOnImage(attachedImage.url, ocrLang)}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-700 hover:bg-slate-50"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>Quét lại</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* Textarea Body */}
            <div className="p-4 sm:p-5">
              <textarea
                ref={textareaRef}
                value={problem}
                onChange={(event) => setProblem(event.target.value)}
                onKeyDown={handleKeyDown}
                maxLength={12000}
                rows={6}
                placeholder={
                  mode === 'solve'
                    ? 'Nhập đề bài cần giải, hoặc nhấn Ctrl + V / kéo thả ảnh đề bài vào đây để AI tự đọc chữ...'
                    : 'Nhập khái niệm cần giải thích, hoặc nhấn Ctrl + V để dán ảnh slide / giáo trình...'
                }
                className="w-full resize-y border-0 bg-transparent text-sm leading-relaxed text-slate-800 placeholder:text-slate-400 focus:outline-none"
              />

              {/* Quick Sample Prompts when empty */}
              {!problem.trim() && !attachedImage && (
                <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Gợi ý thử nhanh (1 chạm không cần gõ):
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {QUICK_SAMPLES[mode].map((sample, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setProblem(sample)}
                        className="max-w-full truncate rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-left text-xs font-medium text-slate-600 transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-700"
                >
                  {error}
                </div>
              )}
            </div>

            {/* Bottom Controls Toolbar */}
            <div className="flex flex-col gap-3 border-t border-slate-100 bg-slate-50/70 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div className="flex flex-wrap items-center gap-2.5">
                {mode === 'solve' ? (
                  <select
                    value={subject}
                    onChange={(event) => setSubject(event.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="">Môn học: AI tự nhận diện</option>
                    {subjects.map((item) => (
                      <option key={item.id} value={item.name}>
                        {item.code} - {item.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <select
                    value={level}
                    onChange={(event) => setLevel(event.target.value)}
                    className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="simple">Mức độ: Cơ bản, dễ hiểu</option>
                    <option value="student">Mức độ: Sinh viên đại học</option>
                    <option value="expert">Mức độ: Chuyên sâu</option>
                    <option value="analogy">Mức độ: Ví dụ & Ẩn dụ</option>
                  </select>
                )}

                <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-600 select-none">
                  <input
                    type="checkbox"
                    checked={autoSolveAfterOcr}
                    onChange={(e) => setAutoSolveAfterOcr(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Tự giải ngay sau khi dán ảnh</span>
                </label>
              </div>

              <div className="flex items-center justify-end gap-2">
                {(problem.trim() || attachedImage) && (
                  <button
                    type="button"
                    disabled={loading || ocrLoading}
                    onClick={handleClearAll}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <Eraser className="h-3.5 w-3.5" />
                    <span>Xóa</span>
                  </button>
                )}

                <button
                  type="submit"
                  disabled={loading || ocrLoading}
                  className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-all disabled:cursor-wait disabled:opacity-60"
                >
                  {loading ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : mode === 'solve' ? (
                    <BookOpenCheck className="h-4 w-4" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  <span>
                    {loading
                      ? 'AI đang phân tích...'
                      : mode === 'solve'
                      ? 'Giải bài ngay'
                      : 'Giải thích ngay'}
                  </span>
                </button>
              </div>
            </div>
          </form>

          {/* AI Result Card */}
          {(result || loading) && (
            <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3.5">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900 sm:text-base">
                      {activeHistoryItem ? 'Xem lại lời giải đã lưu' : 'Lời giải chi tiết từ EduMind AI'}
                    </h2>
                    {activeHistoryItem ? (
                      <span className="text-[11px] text-slate-400">
                        Lưu lúc {new Date(activeHistoryItem.created_at).toLocaleString('vi-VN')}
                      </span>
                    ) : loading ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600">
                        <Loader2 className="h-3 w-3 animate-spin" /> Đang stream câu trả lời theo thời gian thực...
                      </span>
                    ) : null}
                  </div>
                </div>

                {result && !loading && (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopyResult}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      {copiedResult ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      <span>{copiedResult ? 'Đã chép' : 'Sao chép'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        downloadMarkdown(
                          `${mode === 'solve' ? 'loi-giai-bai-tap' : 'giai-thich-kien-thuc'}-${Date.now()}.md`,
                          `# ${mode === 'solve' ? 'Đề bài & Lời giải chi tiết' : 'Giải thích kiến thức'}\n\n## Đề bài / Chủ đề\n${problem}\n\n## Phản hồi từ EduMind AI\n${result}`
                        )
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5 text-indigo-600" />
                      <span>.MD</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        exportMarkdownToPdf({
                          title: mode === 'solve' ? 'Lời giải bài tập - EduMind AI' : 'Giải thích kiến thức - EduMind AI',
                          subtitle: subject || LEVEL_LABELS[level] || '',
                          markdown: `## Đề bài / Chủ đề\n${problem}\n\n## Lời giải & Phân tích\n${result}`,
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
                    >
                      <Printer className="h-3.5 w-3.5 text-indigo-600" />
                      <span>PDF</span>
                    </button>
                  </div>
                )}
              </div>

              {result ? (
                <div className="prose prose-slate prose-sm sm:prose-base max-w-none">
                  <ReactMarkdown>{result}</ReactMarkdown>
                </div>
              ) : (
                <div className="flex items-center gap-2 py-8 text-sm text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                  <span>AI đang suy luận và chuẩn bị các bước giải...</span>
                </div>
              )}
            </article>
          )}
        </div>

        {/* History Sidebar */}
        <aside className="h-fit space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-sm font-extrabold text-slate-900">
              <History className="h-4 w-4 text-indigo-600" />
              <span>Lịch sử đã giải ({history.length})</span>
            </h2>
            {loadingHistory && <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />}
          </div>

          {history.length > 0 && (
            <div className="space-y-2">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Tìm trong lịch sử..."
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 py-1.5 pl-8 pr-3 text-xs text-slate-700 focus:border-indigo-500 focus:bg-white focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                {[
                  { id: 'all', label: 'Tất cả' },
                  { id: 'solve', label: 'Giải bài' },
                  { id: 'explain', label: 'Giải thích' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setHistoryFilter(tab.id)}
                    className={`rounded-lg py-1 text-[11px] font-bold transition-all ${
                      historyFilter === tab.id
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {filteredHistory.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-slate-200 p-5 text-center text-xs text-slate-400">
              {history.length === 0
                ? 'Chưa có bài tập nào được lưu. Khi bạn đăng nhập và giải bài, lịch sử sẽ tự động lưu tại đây.'
                : 'Không tìm thấy mục lịch sử nào khớp bộ lọc.'}
            </p>
          ) : (
            <div className="max-h-[600px] space-y-2.5 overflow-y-auto pr-1">
              {filteredHistory.map((item) => {
                const details = item.details || {};
                const isSolve = item.activity_type === 'solve';
                const title = isSolve ? details.problem : details.concept;
                const isSelected = activeHistoryItem?.id === item.id;

                return (
                  <div
                    key={item.id}
                    onClick={() => handleViewHistoryItem(item)}
                    className={`cursor-pointer space-y-1.5 rounded-2xl border p-3.5 transition-all ${
                      isSelected
                        ? 'border-indigo-300 bg-indigo-50/70 shadow-xs'
                        : 'border-slate-200 bg-slate-50/50 hover:border-indigo-200 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${
                          isSolve
                            ? 'bg-indigo-100 text-indigo-700'
                            : 'bg-violet-100 text-violet-700'
                        }`}
                      >
                        {isSolve ? 'Giải bài tập' : 'Giải thích'}
                      </span>

                      <button
                        type="button"
                        disabled={deletingHistoryId === item.id}
                        onClick={(e) => handleDeleteHistoryItem(item, e)}
                        title="Xóa lịch sử"
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-40"
                      >
                        {deletingHistoryId === item.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>

                    <p className="line-clamp-2 text-xs font-bold text-slate-800">
                      {title || 'Bài tập đã lưu'}
                    </p>

                    <div className="flex items-center justify-between pt-1 text-[10px] text-slate-500">
                      <span className="max-w-[140px] truncate">
                        {isSolve
                          ? details.subject || 'Tự nhận diện'
                          : LEVEL_LABELS[details.level] || details.level || 'Sinh viên ĐH'}
                      </span>
                      <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-indigo-600">
                        <Eye className="h-3 w-3" /> Xem lại
                      </span>
                    </div>

                    <div className="flex items-center gap-1 text-[10px] text-slate-400">
                      <Clock className="h-3 w-3" />
                      <span>{new Date(item.created_at).toLocaleDateString('vi-VN')}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </aside>
      </div>

      {/* Image Zoom Lightbox Modal */}
      {zoomImageOpen && attachedImage && (
        <div
          onClick={() => setZoomImageOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-2xl bg-white p-2 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setZoomImageOpen(false)}
              className="absolute right-3 top-3 rounded-xl bg-slate-900/70 p-2 text-white hover:bg-slate-900"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={attachedImage.url}
              alt="Phóng to ảnh đề bài"
              className="max-h-[85vh] w-auto rounded-xl object-contain"
            />
          </div>
        </div>
      )}
    </section>
  );
}
