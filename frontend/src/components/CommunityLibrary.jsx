import React, { useCallback, useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import {
  BookOpen,
  BookmarkPlus,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileText,
  FolderPlus,
  Globe,
  Loader2,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Upload,
  User,
  X,
  XCircle,
} from 'lucide-react';
import libraryService from '../services/libraryService';

const CATEGORY_META = {
  exam: { label: 'Đề thi các năm', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  study_material: { label: 'Tài liệu học tập', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  slide: { label: 'Slide bài giảng', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  summary: { label: 'Đề cương / Tóm tắt', cls: 'bg-teal-50 text-teal-700 border-teal-200' },
};

const STATUS_META = {
  pending: { label: 'Chờ Admin duyệt', cls: 'bg-amber-50 text-amber-700 border-amber-200', icon: Clock },
  approved: { label: 'Đã duyệt', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle2 },
  rejected: { label: 'Từ chối', cls: 'bg-rose-50 text-rose-700 border-rose-200', icon: XCircle },
};

const formatFileSize = (bytes) => {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const CURRENT_YEAR = new Date().getFullYear();
const SUGGESTED_YEARS = Array.from({ length: 8 }, (_, idx) => String(CURRENT_YEAR - idx));

export default function CommunityLibrary({
  currentUser,
  subjects = [],
  onOpenAuth,
  onSavedToSubject,
  showToast,
}) {
  const [activeTab, setActiveTab] = useState('browse'); // 'browse' | 'mine'

  // Public Browse State
  const [items, setItems] = useState([]);
  const [availableYears, setAvailableYears] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [yearFilter, setYearFilter] = useState('');
  const [sort, setSort] = useState('newest');
  const [page, setPage] = useState(1);

  // My Submissions State
  const [myItems, setMyItems] = useState([]);
  const [loadingMine, setLoadingMine] = useState(false);

  // Upload Modal State
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadForm, setUploadForm] = useState({
    title: '',
    category: 'exam',
    subject_name: '',
    academic_year: String(CURRENT_YEAR),
    semester: '',
    description: '',
    file: null,
  });

  // Save-to-subject Modal State
  const [saveModalItem, setSaveModalItem] = useState(null);
  const [selectedSubjectId, setSelectedSubjectId] = useState('');
  const [savingToSubject, setSavingToSubject] = useState(false);

  // AI Quick Summary Modal State
  const [summaryModal, setSummaryModal] = useState({
    open: false,
    title: '',
    loading: false,
    content: '',
    error: '',
  });

  const [downloadingId, setDownloadingId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const loadPublic = useCallback(async () => {
    try {
      setLoading(true);
      const res = await libraryService.getPublicResources({
        page,
        limit: 12,
        search: search.trim() || undefined,
        category: categoryFilter || undefined,
        academic_year: yearFilter || undefined,
        sort,
      });
      if (res?.success && res.data) {
        setItems(res.data.items || []);
        setAvailableYears(res.data.available_years || []);
        setPagination(res.data.pagination || { page: 1, total: 0, totalPages: 1 });
      }
    } catch (err) {
      showToast?.(err.message || 'Không thể tải Thư viện Cộng đồng.', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, search, categoryFilter, yearFilter, sort, showToast]);

  const loadMine = useCallback(async () => {
    if (!currentUser || !localStorage.getItem('studyai_token')) {
      setMyItems([]);
      return;
    }
    try {
      setLoadingMine(true);
      const res = await libraryService.getMyResources();
      setMyItems(res?.data || []);
    } catch {
      setMyItems([]);
    } finally {
      setLoadingMine(false);
    }
  }, [currentUser]);

  useEffect(() => {
    loadPublic();
  }, [loadPublic]);

  useEffect(() => {
    if (activeTab === 'mine') {
      loadMine();
    }
  }, [activeTab, loadMine]);

  const handleOpenUpload = () => {
    if (!currentUser) {
      onOpenAuth?.('login');
      return;
    }
    setUploadModalOpen(true);
  };

  const handleUploadSubmit = async (e) => {
    e.preventDefault();
    if (!uploadForm.file) {
      showToast?.('Vui lòng chọn file tài liệu (.pdf, .docx, .pptx, .txt, .md).', 'error');
      return;
    }
    try {
      setUploading(true);
      const res = await libraryService.uploadResource(uploadForm);
      showToast?.(res.message || 'Đã gửi tài liệu chia sẻ thành công!', 'success');
      setUploadModalOpen(false);
      setUploadForm({
        title: '',
        category: 'exam',
        subject_name: '',
        academic_year: String(CURRENT_YEAR),
        semester: '',
        description: '',
        file: null,
      });
      loadPublic();
      loadMine();
      if (currentUser?.role !== 'admin') {
        setActiveTab('mine');
      }
    } catch (err) {
      showToast?.(err.message || 'Không thể tải lên tài liệu chia sẻ.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (item) => {
    try {
      setDownloadingId(item.id);
      await libraryService.downloadFile(item.id, item.file_name);
      setItems((prev) =>
        prev.map((row) =>
          row.id === item.id ? { ...row, download_count: (row.download_count || 0) + 1 } : row
        )
      );
    } catch (err) {
      showToast?.(err.message || 'Không thể tải tệp xuống.', 'error');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleOpenSaveModal = (item) => {
    if (!currentUser) {
      onOpenAuth?.('login');
      return;
    }
    setSaveModalItem(item);
    setSelectedSubjectId(subjects[0] ? String(subjects[0].id) : '');
  };

  const handleConfirmSaveToSubject = async (e) => {
    e.preventDefault();
    if (!saveModalItem || !selectedSubjectId) return;
    try {
      setSavingToSubject(true);
      const res = await libraryService.saveToSubject(saveModalItem.id, selectedSubjectId);
      showToast?.(res.message || 'Đã lưu vào môn học thành công!', 'success');
      setItems((prev) =>
        prev.map((row) =>
          row.id === saveModalItem.id ? { ...row, save_count: (row.save_count || 0) + 1 } : row
        )
      );
      setSaveModalItem(null);
      onSavedToSubject?.();
    } catch (err) {
      showToast?.(err.message || 'Không thể lưu vào môn học.', 'error');
    } finally {
      setSavingToSubject(false);
    }
  };

  const handleSummarize = async (item) => {
    if (!currentUser) {
      onOpenAuth?.('login');
      return;
    }
    setSummaryModal({
      open: true,
      title: item.title,
      loading: true,
      content: '',
      error: '',
    });
    try {
      const res = await libraryService.summarize(item.id);
      setSummaryModal((prev) => ({
        ...prev,
        loading: false,
        content: res.data?.summary || 'Không có nội dung tóm tắt.',
      }));
    } catch (err) {
      setSummaryModal((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Không thể tóm tắt tài liệu này.',
      }));
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Xóa tài liệu "${item.title}" khỏi Thư viện Cộng đồng?`)) return;
    try {
      setDeletingId(item.id);
      await libraryService.deleteResource(item.id);
      showToast?.('Đã xóa tài liệu chia sẻ.');
      setItems((prev) => prev.filter((r) => r.id !== item.id));
      setMyItems((prev) => prev.filter((r) => r.id !== item.id));
    } catch (err) {
      showToast?.(err.message || 'Không thể xóa tài liệu.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const yearOptions = Array.from(new Set([...availableYears, ...SUGGESTED_YEARS])).sort((a, b) =>
    b.localeCompare(a)
  );

  return (
    <section className="mx-auto max-w-6xl space-y-6">
      {/* Compact Light Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200/80">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Thư viện Cộng đồng
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Chia sẻ và tìm kiếm tài liệu học tập, slide bài giảng và đề thi các năm để cùng ôn tập hiệu quả.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {currentUser && (
            <div className="inline-flex rounded-xl bg-slate-100 border border-slate-200/80 p-1 gap-1">
              <button
                type="button"
                onClick={() => setActiveTab('browse')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  activeTab === 'browse'
                    ? 'bg-white text-indigo-600 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Kho chung
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('mine')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                  activeTab === 'mine'
                    ? 'bg-white text-indigo-600 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Đóng góp của tôi
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={handleOpenUpload}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-sm font-semibold text-white shadow-xs whitespace-nowrap transition-colors"
          >
            <Plus className="h-4 w-4" />
            <span>Chia sẻ tài liệu</span>
          </button>
        </div>
      </header>

      {/* ================= TAB 1: PUBLIC APPROVED LIBRARY ================= */}
      {activeTab === 'browse' ? (
        <div className="space-y-5">
          {/* Filter Bar */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="relative md:col-span-6">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Tìm theo tên môn học, tiêu đề đề thi, từ khóa..."
                  className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 bg-slate-50/50 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div className="md:col-span-3">
                <select
                  value={yearFilter}
                  onChange={(e) => {
                    setYearFilter(e.target.value);
                    setPage(1);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 focus:outline-none focus:border-indigo-500"
                >
                  <option value="">Tất cả các năm</option>
                  {yearOptions.map((yr) => (
                    <option key={yr} value={yr}>
                      Năm {yr}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-3">
                <select
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value);
                    setPage(1);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-700 focus:outline-none focus:border-indigo-500"
                >
                  <option value="newest">Mới nhất</option>
                  <option value="popular">Tải & Lưu nhiều nhất</option>
                </select>
              </div>
            </div>

            {/* Category Pills */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              {[
                { id: '', label: 'Tất cả' },
                { id: 'exam', label: 'Đề thi các năm' },
                { id: 'study_material', label: 'Tài liệu học tập' },
                { id: 'slide', label: 'Slide bài giảng' },
                { id: 'summary', label: 'Đề cương / Tóm tắt' },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setCategoryFilter(cat.id);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    categoryFilter === cat.id
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200/70'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </div>

          {/* Resource Cards Grid */}
          {loading ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-7 w-7 animate-spin text-indigo-600" />
            </div>
          ) : items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center space-y-3">
              <Globe className="mx-auto h-10 w-10 text-slate-300" />
              <p className="text-sm font-semibold text-slate-700">
                Chưa có tài liệu nào khớp bộ lọc
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Hãy là người đầu tiên chia sẻ đề thi hoặc tài liệu môn học để giúp các bạn sinh viên khác ôn tập nhé!
              </p>
              <button
                type="button"
                onClick={handleOpenUpload}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-semibold text-white shadow-xs"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Chia sẻ tài liệu đầu tiên</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {items.map((item) => {
                const cat = CATEGORY_META[item.category] || CATEGORY_META.study_material;
                const canDelete =
                  currentUser &&
                  (currentUser.role === 'admin' || Number(currentUser.id) === Number(item.user_id));

                return (
                  <article
                    key={item.id}
                    className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs hover:border-indigo-300 hover:shadow-md transition-all"
                  >
                    <div className="space-y-3">
                      {/* Badges row */}
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-lg text-[11px] font-bold border ${cat.cls}`}
                          >
                            {cat.label}
                          </span>
                          {item.academic_year && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                              <Calendar className="w-3 h-3 text-slate-500" />
                              {item.academic_year}
                              {item.semester ? ` · ${item.semester}` : ''}
                            </span>
                          )}
                        </div>

                        {canDelete && (
                          <button
                            type="button"
                            disabled={deletingId === item.id}
                            onClick={() => handleDelete(item)}
                            title="Xóa tài liệu"
                            className="p-1 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Title & Subject */}
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 line-clamp-2 leading-snug">
                          {item.title}
                        </h3>
                        <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600">
                          <BookOpen className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{item.subject_name}</span>
                        </p>
                      </div>

                      {item.description && (
                        <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                          {item.description}
                        </p>
                      )}

                      {/* Meta info */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                        <span className="inline-flex items-center gap-1 truncate max-w-[150px]">
                          <User className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="truncate">{item.uploader_name || 'Sinh viên'}</span>
                        </span>
                        <span className="flex items-center gap-2.5 shrink-0">
                          <span title="Lượt tải">{item.download_count || 0} tải</span>
                          <span title="Lượt lưu vào môn học">{item.save_count || 0} lưu</span>
                          <span>{formatFileSize(item.file_size)}</span>
                        </span>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={downloadingId === item.id}
                        onClick={() => handleDownload(item)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition-colors"
                      >
                        {downloadingId === item.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Download className="w-3.5 h-3.5 text-indigo-600" />
                        )}
                        <span>Tải về</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenSaveModal(item)}
                        title="Lưu vào môn học của bạn để dùng AI Chat, Tóm tắt & tạo Quiz"
                        className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white transition-colors"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        <span>Lưu học</span>
                      </button>

                      {item.has_text && (
                        <button
                          type="button"
                          onClick={() => handleSummarize(item)}
                          title="Tóm tắt nhanh bằng AI"
                          className="p-2 rounded-xl border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 transition-colors"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {pagination.totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
              <span>
                Hiển thị trang <strong>{pagination.page}</strong> / {pagination.totalPages} (Tổng{' '}
                {pagination.total} tài liệu)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold hover:bg-slate-50 disabled:opacity-40"
                >
                  Trước
                </button>
                <button
                  type="button"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold hover:bg-slate-50 disabled:opacity-40"
                >
                  Sau
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ================= TAB 2: MY SUBMISSIONS ================= */
        <div className="space-y-4">
          {loadingMine ? (
            <div className="flex justify-center py-12">
              <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
            </div>
          ) : myItems.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-2">
              <FileText className="mx-auto h-9 w-9 text-slate-300" />
              <p className="text-sm font-semibold text-slate-700">Bạn chưa chia sẻ tài liệu nào</p>
              <p className="text-xs text-slate-500">
                Các tài liệu hoặc đề thi bạn gửi lên sẽ hiển thị trạng thái kiểm duyệt tại đây.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {myItems.map((item) => {
                const statusInfo = STATUS_META[item.status] || STATUS_META.pending;
                const StatusIcon = statusInfo.icon;
                const cat = CATEGORY_META[item.category] || CATEGORY_META.study_material;

                return (
                  <div
                    key={item.id}
                    className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg text-[11px] font-bold border ${statusInfo.cls}`}
                        >
                          <StatusIcon className="w-3 h-3" />
                          {statusInfo.label}
                        </span>
                        <span className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold border ${cat.cls}`}>
                          {cat.label}
                        </span>
                        {item.academic_year && (
                          <span className="text-xs font-semibold text-slate-500">Năm {item.academic_year}</span>
                        )}
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 truncate">{item.title}</h3>
                      <p className="text-xs text-slate-500">
                        {item.subject_name} · {item.file_name} ({formatFileSize(item.file_size)})
                      </p>
                      {item.status === 'rejected' && item.reject_reason && (
                        <p className="text-xs font-medium text-rose-600 bg-rose-50 px-2.5 py-1 rounded-lg inline-block mt-1">
                          Lý do từ chối: {item.reject_reason}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={deletingId === item.id}
                      onClick={() => handleDelete(item)}
                      className="inline-flex items-center gap-1.5 self-start sm:self-center px-3 py-1.5 rounded-xl border border-rose-200 text-xs font-semibold text-rose-600 hover:bg-rose-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Xóa</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ================= MODAL: CHIA SẺ TÀI LIỆU MỚI ================= */}
      {uploadModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !uploading && setUploadModalOpen(false)}
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs"
          />
          <div className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900">Chia sẻ tài liệu / Đề thi mới</h3>
                <p className="text-xs text-slate-500">
                  {currentUser?.role === 'admin'
                    ? 'Tài liệu do Admin đăng sẽ được xuất bản ngay.'
                    : 'Tài liệu sẽ được Admin kiểm duyệt trước khi hiển thị công khai.'}
                </p>
              </div>
              <button
                type="button"
                disabled={uploading}
                onClick={() => setUploadModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleUploadSubmit} className="p-6 space-y-4">
              <label className="block space-y-1 text-xs font-bold text-slate-700">
                Tiêu đề tài liệu / Đề thi <span className="text-rose-500">*</span>
                <input
                  required
                  maxLength={255}
                  value={uploadForm.title}
                  onChange={(e) => setUploadForm({ ...uploadForm, title: e.target.value })}
                  placeholder="VD: Đề thi Cuối kỳ Cấu trúc dữ liệu & Giải thuật 2024"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:outline-none focus:border-indigo-500"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1 text-xs font-bold text-slate-700">
                  Phân loại <span className="text-rose-500">*</span>
                  <select
                    value={uploadForm.category}
                    onChange={(e) => setUploadForm({ ...uploadForm, category: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal bg-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="exam">Đề thi các năm</option>
                    <option value="study_material">Tài liệu học tập</option>
                    <option value="slide">Slide bài giảng</option>
                    <option value="summary">Đề cương / Tóm tắt</option>
                  </select>
                </label>

                <label className="block space-y-1 text-xs font-bold text-slate-700">
                  Năm học / Năm thi
                  <select
                    value={uploadForm.academic_year}
                    onChange={(e) => setUploadForm({ ...uploadForm, academic_year: e.target.value })}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal bg-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="">Không xác định</option>
                    {SUGGESTED_YEARS.map((yr) => (
                      <option key={yr} value={yr}>
                        Năm {yr}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="block space-y-1 text-xs font-bold text-slate-700 sm:col-span-2">
                  Tên môn học <span className="text-rose-500">*</span>
                  <input
                    required
                    list="my-subjects-suggestions"
                    maxLength={200}
                    value={uploadForm.subject_name}
                    onChange={(e) => setUploadForm({ ...uploadForm, subject_name: e.target.value })}
                    placeholder="VD: Trí tuệ nhân tạo, Cơ sở dữ liệu..."
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:outline-none focus:border-indigo-500"
                  />
                  <datalist id="my-subjects-suggestions">
                    {subjects.map((s) => (
                      <option key={s.id} value={s.name} />
                    ))}
                  </datalist>
                </label>

                <label className="block space-y-1 text-xs font-bold text-slate-700">
                  Học kỳ
                  <input
                    maxLength={50}
                    value={uploadForm.semester}
                    onChange={(e) => setUploadForm({ ...uploadForm, semester: e.target.value })}
                    placeholder="VD: HK1, HK2"
                    className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:outline-none focus:border-indigo-500"
                  />
                </label>
              </div>

              <label className="block space-y-1 text-xs font-bold text-slate-700">
                Mô tả ngắn / Ghi chú ôn tập
                <textarea
                  rows={2}
                  maxLength={2000}
                  value={uploadForm.description}
                  onChange={(e) => setUploadForm({ ...uploadForm, description: e.target.value })}
                  placeholder="VD: Đề thi có đáp án gợi ý, tập trung chương Tìm kiếm A* và Logic..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal focus:outline-none focus:border-indigo-500"
                />
              </label>

              <label className="block space-y-1 text-xs font-bold text-slate-700">
                Chọn tệp đính kèm (.pdf, .docx, .pptx, .txt, .md — tối đa 100MB){' '}
                <span className="text-rose-500">*</span>
                <input
                  type="file"
                  required
                  accept=".pdf,.docx,.pptx,.txt,.md"
                  onChange={(e) =>
                    setUploadForm({ ...uploadForm, file: e.target.files?.[0] || null })
                  }
                  className="w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 py-2.5 text-xs font-normal text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-indigo-600 file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-indigo-700"
                />
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => setUploadModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white shadow-xs disabled:opacity-60"
                >
                  {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                  <span>{uploading ? 'Đang tải lên...' : 'Gửi chia sẻ'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================= MODAL: LƯU VÀO MÔN HỌC CÁ NHÂN ================= */}
      {saveModalItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !savingToSubject && setSaveModalItem(null)}
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs"
          />
          <div className="relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <FolderPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Lưu vào môn học của bạn</h3>
                  <p className="text-xs text-slate-500 line-clamp-1">{saveModalItem.title}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSaveModalItem(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {subjects.length === 0 ? (
              <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-3">
                Bạn chưa có môn học nào. Hãy tạo ít nhất 1 môn học ở mục <strong>Môn học</strong> trước khi lưu tài liệu vào nhé!
              </p>
            ) : (
              <form onSubmit={handleConfirmSaveToSubject} className="space-y-4">
                <label className="block space-y-1.5 text-xs font-bold text-slate-700">
                  Chọn môn học đích để dùng AI Chat & Tạo Quiz:
                  <select
                    required
                    value={selectedSubjectId}
                    onChange={(e) => setSelectedSubjectId(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-normal bg-white focus:outline-none focus:border-indigo-500"
                  >
                    {subjects.map((sub) => (
                      <option key={sub.id} value={sub.id}>
                        {sub.code} - {sub.name}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSaveModalItem(null)}
                    className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    disabled={savingToSubject}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-xs font-semibold text-white disabled:opacity-60"
                  >
                    {savingToSubject ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <BookmarkPlus className="w-3.5 h-3.5" />
                    )}
                    <span>Lưu ngay</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ================= MODAL: TÓM TẮT NHANH AI ================= */}
      {summaryModal.open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !summaryModal.loading && setSummaryModal((p) => ({ ...p, open: false }))}
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs"
          />
          <div className="relative w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="w-4 h-4 text-indigo-600 shrink-0" />
                <h3 className="text-sm font-bold text-slate-900 truncate">
                  Tóm tắt AI: {summaryModal.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSummaryModal((p) => ({ ...p, open: false }))}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto">
              {summaryModal.loading ? (
                <div className="flex items-center gap-2 py-8 justify-center text-sm text-slate-500">
                  <Loader2 className="w-5 h-5 animate-spin text-indigo-600" />
                  <span>AI đang đọc và tóm tắt nội dung tài liệu...</span>
                </div>
              ) : summaryModal.error ? (
                <p className="text-sm text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-4">
                  {summaryModal.error}
                </p>
              ) : (
                <div className="prose prose-slate prose-sm max-w-none">
                  <ReactMarkdown>{summaryModal.content}</ReactMarkdown>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
