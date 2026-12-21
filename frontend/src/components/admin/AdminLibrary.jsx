import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileText,
  Globe,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  User,
  X,
  XCircle,
} from 'lucide-react';
import adminService from '../../services/adminService';
import libraryService from '../../services/libraryService';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api').replace(/\/+$/, '');

const CATEGORY_LABELS = {
  exam: 'Đề thi các năm',
  study_material: 'Tài liệu học tập',
  slide: 'Slide bài giảng',
  summary: 'Đề cương / Tóm tắt',
};

const STATUS_BADGES = {
  pending: { label: 'Chờ duyệt', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  approved: { label: 'Đã duyệt', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: 'Từ chối', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
};

const formatSize = (bytes) => {
  if (!bytes) return '0 B';
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export default function AdminLibrary({ showToast }) {
  const [items, setItems] = useState([]);
  const [counts, setCounts] = useState({ pending_count: 0, approved_count: 0, rejected_count: 0 });
  const [pagination, setPagination] = useState({ page: 1, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState(null);

  const [statusFilter, setStatusFilter] = useState('pending');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  // Preview & Inspection Modal State
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewData, setPreviewData] = useState(null);
  const [previewTab, setPreviewTab] = useState('text'); // 'pdf' | 'text'
  const [pdfBlobUrl, setPdfBlobUrl] = useState('');
  const [rejectReasonInput, setRejectReasonInput] = useState('');
  const [showRejectBox, setShowRejectBox] = useState(false);

  const fetchItems = useCallback(async () => {
    try {
      setLoading(true);
      const res = await adminService.getLibraryResources({
        page,
        limit: 15,
        status: statusFilter || undefined,
        search: search.trim() || undefined,
      });
      if (res?.success && res.data) {
        setItems(res.data.items || []);
        setCounts(res.data.counts || { pending_count: 0, approved_count: 0, rejected_count: 0 });
        setPagination(res.data.pagination || { page: 1, total: 0, totalPages: 1 });
      }
    } catch (err) {
      showToast?.(err.message || 'Không thể tải danh sách kiểm duyệt.', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, statusFilter, search, showToast]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  // Cleanup PDF Object URL when modal closes
  useEffect(() => {
    return () => {
      if (pdfBlobUrl) URL.revokeObjectURL(pdfBlobUrl);
    };
  }, [pdfBlobUrl]);

  const closePreview = () => {
    setPreviewOpen(false);
    setPreviewData(null);
    setShowRejectBox(false);
    setRejectReasonInput('');
    if (pdfBlobUrl) {
      URL.revokeObjectURL(pdfBlobUrl);
      setPdfBlobUrl('');
    }
  };

  const handleOpenPreview = async (item) => {
    setPreviewOpen(true);
    setPreviewLoading(true);
    setPreviewData(null);
    setShowRejectBox(false);
    setRejectReasonInput('');
    if (pdfBlobUrl) {
      URL.revokeObjectURL(pdfBlobUrl);
      setPdfBlobUrl('');
    }

    try {
      const res = await adminService.getLibraryResourceDetail(item.id);
      const detail = res?.data;
      setPreviewData(detail);

      if (detail?.is_pdf && detail?.file_exists) {
        setPreviewTab('pdf');
        const token = localStorage.getItem('studyai_token');
        const fileRes = await fetch(`${API_BASE}/library/${item.id}/download`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (fileRes.ok) {
          const blob = await fileRes.blob();
          const pdfBlob = new Blob([blob], { type: 'application/pdf' });
          setPdfBlobUrl(URL.createObjectURL(pdfBlob));
        }
      } else {
        setPreviewTab('text');
      }
    } catch (err) {
      showToast?.(err.message || 'Không thể tải nội dung xem trước.', 'error');
      closePreview();
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleApprove = async (item) => {
    try {
      setActionId(item.id);
      const res = await adminService.reviewLibraryResource(item.id, { status: 'approved' });
      showToast?.(res.message || 'Đã duyệt tài liệu!', 'success');
      if (previewOpen && previewData?.id === item.id) closePreview();
      fetchItems();
    } catch (err) {
      showToast?.(err.message || 'Không thể duyệt tài liệu.', 'error');
    } finally {
      setActionId(null);
    }
  };

  const handleReject = async (item, explicitReason) => {
    const reason =
      explicitReason !== undefined
        ? explicitReason
        : window.prompt(
            `Nhập lý do từ chối tài liệu "${item.title}" (sẽ gửi thông báo cho sinh viên):`,
            'Nội dung chưa rõ ràng hoặc không đúng môn học.'
          );
    if (reason === null) return;
    try {
      setActionId(item.id);
      const res = await adminService.reviewLibraryResource(item.id, {
        status: 'rejected',
        reject_reason: reason,
      });
      showToast?.(res.message || 'Đã từ chối tài liệu.', 'success');
      if (previewOpen && previewData?.id === item.id) closePreview();
      fetchItems();
    } catch (err) {
      showToast?.(err.message || 'Không thể từ chối tài liệu.', 'error');
    } finally {
      setActionId(null);
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Xóa vĩnh viễn tài liệu "${item.title}"?`)) return;
    try {
      setActionId(item.id);
      await adminService.deleteLibraryResource(item.id);
      showToast?.('Đã xóa tài liệu khỏi hệ thống.');
      if (previewOpen && previewData?.id === item.id) closePreview();
      fetchItems();
    } catch (err) {
      showToast?.(err.message || 'Không thể xóa tài liệu.', 'error');
    } finally {
      setActionId(null);
    }
  };

  const handleDownloadPreview = async (item) => {
    try {
      await libraryService.downloadFile(item.id, item.file_name);
    } catch (err) {
      showToast?.(err.message || 'Không thể tải tệp kiểm tra.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
            Kiểm duyệt Nội dung Cộng đồng
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900">
            Duyệt Tài liệu & Đề thi Cộng đồng
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Xem trước nội dung, kiểm tra chất lượng rồi phê duyệt hoặc từ chối tài liệu sinh viên đóng góp.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchItems}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-indigo-600' : ''}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {/* Status Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => {
            setStatusFilter('pending');
            setPage(1);
          }}
          className={`rounded-2xl border p-4 text-left transition-all ${
            statusFilter === 'pending'
              ? 'border-amber-400 bg-amber-50/70 ring-2 ring-amber-200'
              : 'border-slate-200 bg-white hover:bg-slate-50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-amber-700">Chờ duyệt</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">{counts.pending_count}</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter('approved');
            setPage(1);
          }}
          className={`rounded-2xl border p-4 text-left transition-all ${
            statusFilter === 'approved'
              ? 'border-emerald-400 bg-emerald-50/70 ring-2 ring-emerald-200'
              : 'border-slate-200 bg-white hover:bg-slate-50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-700">Đã duyệt công khai</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">{counts.approved_count}</div>
        </button>

        <button
          type="button"
          onClick={() => {
            setStatusFilter('rejected');
            setPage(1);
          }}
          className={`rounded-2xl border p-4 text-left transition-all ${
            statusFilter === 'rejected'
              ? 'border-rose-400 bg-rose-50/70 ring-2 ring-rose-200'
              : 'border-slate-200 bg-white hover:bg-slate-50'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-rose-700">Đã từ chối</span>
            <XCircle className="w-4 h-4 text-rose-600" />
          </div>
          <div className="mt-2 text-2xl font-extrabold text-slate-900">{counts.rejected_count}</div>
        </button>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm theo tiêu đề, môn học, người đăng..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-indigo-500"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 bg-white"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="pending">Chờ duyệt</option>
          <option value="approved">Đã duyệt</option>
          <option value="rejected">Từ chối</option>
        </select>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-4">Tài liệu / Đề thi</th>
                <th className="py-3.5 px-4">Môn & Năm</th>
                <th className="py-3.5 px-4">Người gửi</th>
                <th className="py-3.5 px-4">Trạng thái</th>
                <th className="py-3.5 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading && items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    Đang tải danh sách tài liệu...
                  </td>
                </tr>
              ) : items.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <Globe className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                    Không có tài liệu nào trong mục này.
                  </td>
                </tr>
              ) : (
                items.map((item) => {
                  const badge = STATUS_BADGES[item.status] || STATUS_BADGES.pending;
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 max-w-xs">
                        <button
                          type="button"
                          onClick={() => handleOpenPreview(item)}
                          className="text-left group"
                        >
                          <div className="font-bold text-slate-900 group-hover:text-indigo-600 line-clamp-1 transition-colors">
                            {item.title}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {item.file_name} ({formatSize(item.file_size)})
                          </div>
                        </button>
                        {item.reject_reason && (
                          <div className="text-[11px] text-rose-600 mt-0.5 line-clamp-1">
                            Lý do: {item.reject_reason}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="text-xs font-semibold text-slate-800">{item.subject_name}</div>
                        <div className="text-[11px] text-slate-500">
                          {CATEGORY_LABELS[item.category] || item.category}
                          {item.academic_year ? ` · Năm ${item.academic_year}` : ''}
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="text-xs font-semibold text-slate-800">
                          {item.uploader_name || '—'}
                        </div>
                        <div className="text-[11px] text-slate-500">{item.uploader_email || ''}</div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenPreview(item)}
                            title="Xem trước nội dung tài liệu trước khi duyệt"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-bold"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Xem trước</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleDownloadPreview(item)}
                            title="Tải tệp gốc về máy"
                            className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                          >
                            <Download className="w-4 h-4" />
                          </button>

                          {item.status !== 'approved' && (
                            <button
                              type="button"
                              disabled={actionId === item.id}
                              onClick={() => handleApprove(item)}
                              title="Duyệt công khai"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-40"
                            >
                              {actionId === item.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              )}
                              <span>Duyệt</span>
                            </button>
                          )}

                          {item.status !== 'rejected' && (
                            <button
                              type="button"
                              disabled={actionId === item.id}
                              onClick={() => handleReject(item)}
                              title="Từ chối"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-bold disabled:opacity-40"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Từ chối</span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={actionId === item.id}
                            onClick={() => handleDelete(item)}
                            title="Xóa vĩnh viễn"
                            className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 disabled:opacity-40"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 bg-slate-50/50 text-xs text-slate-600">
          <span>
            Tổng cộng <strong>{pagination.total}</strong> tài liệu (Trang {pagination.page}/
            {Math.max(1, pagination.totalPages)})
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
      </div>

      {/* ================= MODAL XEM TRƯỚC & KIỂM DUYỆT TÀI LIỆU ================= */}
      {previewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={closePreview}
            className="fixed inset-0 bg-slate-900/55 backdrop-blur-xs"
          />
          <div className="relative w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-100 bg-slate-50/70">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600">
                    <Eye className="w-3.5 h-3.5" /> Kiểm tra nội dung trước khi duyệt
                  </span>
                  {previewData && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-bold border ${
                        (STATUS_BADGES[previewData.status] || STATUS_BADGES.pending).cls
                      }`}
                    >
                      {(STATUS_BADGES[previewData.status] || STATUS_BADGES.pending).label}
                    </span>
                  )}
                </div>
                <h3 className="mt-1 text-base font-extrabold text-slate-900 truncate">
                  {previewData?.title || 'Đang tải thông tin...'}
                </h3>
              </div>

              <button
                type="button"
                onClick={closePreview}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-200/70 hover:text-slate-700 shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {previewLoading || !previewData ? (
                <div className="flex flex-col items-center justify-center py-16 text-sm text-slate-500 gap-2">
                  <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
                  <span>Đang tải nội dung tài liệu...</span>
                </div>
              ) : (
                <>
                  {/* Metadata Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                      <span className="text-slate-400 font-semibold flex items-center gap-1">
                        <BookOpen className="w-3.5 h-3.5" /> Môn học
                      </span>
                      <p className="mt-1 font-bold text-slate-800">{previewData.subject_name}</p>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                      <span className="text-slate-400 font-semibold flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" /> Phân loại & Năm
                      </span>
                      <p className="mt-1 font-bold text-slate-800">
                        {CATEGORY_LABELS[previewData.category] || previewData.category}
                        {previewData.academic_year ? ` · ${previewData.academic_year}` : ''}
                        {previewData.semester ? ` (${previewData.semester})` : ''}
                      </p>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                      <span className="text-slate-400 font-semibold flex items-center gap-1">
                        <User className="w-3.5 h-3.5" /> Người đóng góp
                      </span>
                      <p className="mt-1 font-bold text-slate-800 truncate">
                        {previewData.uploader_name || '—'}
                      </p>
                      <p className="text-[11px] text-slate-500 truncate">{previewData.uploader_email}</p>
                    </div>

                    <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
                      <span className="text-slate-400 font-semibold flex items-center gap-1">
                        <FileText className="w-3.5 h-3.5" /> Tệp đính kèm
                      </span>
                      <p className="mt-1 font-bold text-slate-800 truncate" title={previewData.file_name}>
                        {previewData.file_name}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {formatSize(previewData.file_size)} · {previewData.content_length?.toLocaleString('vi-VN') || 0} ký tự
                      </p>
                    </div>
                  </div>

                  {previewData.description && (
                    <div className="rounded-xl border border-indigo-100 bg-indigo-50/50 px-4 py-3 text-xs text-slate-700">
                      <strong className="text-indigo-700">Mô tả từ người đăng: </strong>
                      {previewData.description}
                    </div>
                  )}

                  {/* Switcher for PDF vs Extracted Text */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
                      {previewData.is_pdf && (
                        <button
                          type="button"
                          onClick={() => setPreviewTab('pdf')}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                            previewTab === 'pdf'
                              ? 'bg-white text-indigo-600 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Xem file PDF gốc
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setPreviewTab('text')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                          previewTab === 'text'
                            ? 'bg-white text-indigo-600 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        Nội dung văn bản trích xuất
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleDownloadPreview(previewData)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
                    >
                      <Download className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Tải tệp gốc về máy</span>
                    </button>
                  </div>

                  {/* Viewer Content */}
                  {previewTab === 'pdf' && previewData.is_pdf ? (
                    pdfBlobUrl ? (
                      <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-100 h-[460px]">
                        <iframe
                          title="Xem trước PDF"
                          src={pdfBlobUrl}
                          className="w-full h-full border-0"
                        />
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-xs text-slate-500">
                        Không thể hiển thị khung PDF trực tiếp. Hãy chuyển sang tab{' '}
                        <strong>Nội dung văn bản trích xuất</strong> hoặc bấm <strong>Tải tệp gốc</strong>.
                      </div>
                    )
                  ) : (
                    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 max-h-[420px] overflow-y-auto">
                      {previewData.content_preview?.trim() ? (
                        <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-700">
                          {previewData.content_preview}
                          {previewData.content_length > 50000
                            ? '\n\n... (Đã cắt gọn hiển thị 50.000 ký tự đầu tiên — tải file gốc để xem toàn bộ)'
                            : ''}
                        </pre>
                      ) : (
                        <p className="text-center py-8 text-xs text-slate-500">
                          Tệp này không có văn bản trích xuất (có thể là file ảnh scan hoặc slide chỉ chứa hình ảnh). Hãy bấm{' '}
                          <strong>Tải tệp gốc về máy</strong> để kiểm tra trực tiếp.
                        </p>
                      )}
                    </div>
                  )}

                  {/* Inline Reject Reason Input */}
                  {showRejectBox && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-4 space-y-2.5">
                      <label className="block text-xs font-bold text-rose-800">
                        Lý do từ chối (sẽ gửi thông báo cho sinh viên):
                      </label>
                      <input
                        type="text"
                        value={rejectReasonInput}
                        onChange={(e) => setRejectReasonInput(e.target.value)}
                        placeholder="VD: Tài liệu bị mờ, sai môn học hoặc không liên quan học tập..."
                        className="w-full rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs focus:outline-none focus:border-rose-400"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowRejectBox(false)}
                          className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-white"
                        >
                          Hủy
                        </button>
                        <button
                          type="button"
                          disabled={actionId === previewData.id}
                          onClick={() =>
                            handleReject(
                              previewData,
                              rejectReasonInput.trim() || 'Nội dung không phù hợp quy định.'
                            )
                          }
                          className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Xác nhận từ chối</span>
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Modal Footer: Direct Approve / Reject Actions */}
            {previewData && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-6 py-3.5 border-t border-slate-100 bg-slate-50/70">
                <button
                  type="button"
                  onClick={closePreview}
                  className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Đóng
                </button>

                <div className="flex items-center gap-2">
                  {previewData.status !== 'rejected' && (
                    <button
                      type="button"
                      disabled={actionId === previewData.id}
                      onClick={() => setShowRejectBox((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-rose-200 bg-white text-rose-600 hover:bg-rose-50 text-xs font-bold disabled:opacity-40"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Từ chối</span>
                    </button>
                  )}

                  {previewData.status !== 'approved' && (
                    <button
                      type="button"
                      disabled={actionId === previewData.id}
                      onClick={() => handleApprove(previewData)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs disabled:opacity-40"
                    >
                      {actionId === previewData.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4" />
                      )}
                      <span>Duyệt công khai ngay</span>
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
