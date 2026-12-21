import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  Eye,
  FileText,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import adminService from '../../services/adminService';
import { resolveAvatarUrl } from '../../services/authService';

const getDocumentPublicUrl = (filePath) => {
  if (!filePath || typeof filePath !== 'string') return '';
  const normalized = filePath.replace(/\\/g, '/');
  const idx = normalized.lastIndexOf('/uploads/');
  if (idx !== -1) {
    return resolveAvatarUrl(normalized.slice(idx));
  }
  const fileName = normalized.split('/').pop();
  return fileName ? resolveAvatarUrl(`/uploads/${fileName}`) : '';
};

const formatBytes = (bytes) => {
  const num = Number(bytes) || 0;
  if (num === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(num) / Math.log(k));
  return `${parseFloat((num / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
};

const formatDate = (dateStr) => {
  if (!dateStr) return '—';
  return new Date(dateStr).toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

export default function AdminContent({ showToast }) {
  const [activeSubTab, setActiveSubTab] = useState('subjects'); // 'subjects' | 'documents'
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);

  const [subjects, setSubjects] = useState([]);
  const [documents, setDocuments] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const params = { page, limit: 10, search: search.trim() || undefined };
      if (activeSubTab === 'subjects') {
        const res = await adminService.getSubjects(params);
        if (res?.success && res.data) {
          setSubjects(res.data.subjects || []);
          setPagination(res.data.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 });
        }
      } else {
        const res = await adminService.getDocuments(params);
        if (res?.success && res.data) {
          setDocuments(res.data.documents || []);
          setPagination(res.data.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 });
        }
      }
    } catch (err) {
      if (showToast) showToast(err.message || 'Không thể tải dữ liệu.', 'error');
    } finally {
      setLoading(false);
    }
  }, [activeSubTab, page, search, showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleTabSwitch = (tab) => {
    setActiveSubTab(tab);
    setPage(1);
    setSearch('');
  };

  const handleDeleteSubject = async (sub) => {
    if (
      !window.confirm(
        `Xóa môn học "${sub.name}" (${sub.code}) của ${sub.user_name || 'người dùng'}? Tất cả tài liệu bên trong cũng sẽ bị xóa vĩnh viễn.`
      )
    ) {
      return;
    }

    try {
      setDeletingId(sub.id);
      const res = await adminService.deleteSubject(sub.id);
      if (showToast) showToast(res.message || 'Đã xóa môn học.', 'success');
      loadData();
    } catch (err) {
      if (showToast) showToast(err.message || 'Không thể xóa môn học.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteDocument = async (doc) => {
    if (
      !window.confirm(
        `Xóa tài liệu "${doc.file_name}" khỏi môn học "${doc.subject_name}"? File vật lý trên máy chủ cũng sẽ bị xóa.`
      )
    ) {
      return;
    }

    try {
      setDeletingId(doc.id);
      const res = await adminService.deleteDocument(doc.id);
      if (showToast) showToast(res.message || 'Đã xóa tài liệu.', 'success');
      loadData();
    } catch (err) {
      if (showToast) showToast(err.message || 'Không thể xóa tài liệu.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
            Nội dung Học tập Toàn hệ thống
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900">
            Quản lý Môn học & Tài liệu
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Kiểm soát toàn bộ môn học và tài liệu giáo trình do người dùng tải lên.
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-indigo-600' : ''}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {/* Sub-tabs & Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 rounded-2xl border border-slate-200/90 bg-white p-3.5 shadow-xs">
        <div className="inline-flex p-1 rounded-xl bg-slate-100 gap-1">
          <button
            type="button"
            onClick={() => handleTabSwitch('subjects')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
              activeSubTab === 'subjects'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>Tất cả Môn học</span>
          </button>

          <button
            type="button"
            onClick={() => handleTabSwitch('documents')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all ${
              activeSubTab === 'documents'
                ? 'bg-white text-indigo-700 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <FileText className="w-4 h-4" />
            <span>Tất cả Tài liệu</span>
          </button>
        </div>

        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder={
              activeSubTab === 'subjects'
                ? 'Tìm theo tên môn, mã môn hoặc người tạo...'
                : 'Tìm theo tên file, môn học hoặc người tải...'
            }
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>
      </div>

      {/* Content Table */}
      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          {activeSubTab === 'subjects' ? (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">Mã môn</th>
                  <th className="py-3.5 px-4">Tên môn học</th>
                  <th className="py-3.5 px-4">Chủ sở hữu</th>
                  <th className="py-3.5 px-4 text-center">Tài liệu</th>
                  <th className="py-3.5 px-4">Ngày tạo</th>
                  <th className="py-3.5 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loading && subjects.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400">
                      Đang tải danh sách môn học...
                    </td>
                  </tr>
                ) : subjects.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400">
                      Không có môn học nào.
                    </td>
                  </tr>
                ) : (
                  subjects.map((sub) => (
                    <tr key={sub.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4">
                        <span className="px-2.5 py-1 rounded-lg text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                          {sub.code}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 font-bold text-slate-900">{sub.name}</td>
                      <td className="py-3.5 px-4">
                        <div className="text-xs font-semibold text-slate-800">
                          {sub.user_name || 'Hệ thống / Legacy'}
                        </div>
                        <div className="text-[11px] text-slate-500">{sub.user_email || '—'}</div>
                      </td>
                      <td className="py-3.5 px-4 text-center">
                        <span className="px-2.5 py-1 rounded-md bg-slate-100 text-xs font-bold text-slate-700">
                          {sub.document_count ?? 0} file
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-slate-500">
                        {formatDate(sub.created_at)}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          disabled={deletingId === sub.id}
                          onClick={() => handleDeleteSubject(sub)}
                          title="Xóa môn học"
                          className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 transition-colors disabled:opacity-40"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-4">Tên tài liệu</th>
                  <th className="py-3.5 px-4">Môn học</th>
                  <th className="py-3.5 px-4">Người tải lên</th>
                  <th className="py-3.5 px-4">Dung lượng</th>
                  <th className="py-3.5 px-4">Trạng thái AI</th>
                  <th className="py-3.5 px-4 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loading && documents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400">
                      Đang tải danh sách tài liệu...
                    </td>
                  </tr>
                ) : documents.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-12 text-center text-slate-400">
                      Không có tài liệu nào.
                    </td>
                  </tr>
                ) : (
                  documents.map((doc) => (
                    <tr key={doc.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2.5">
                          <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 truncate max-w-[220px]">
                              {doc.file_name}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              {formatDate(doc.created_at)}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-xs font-bold text-indigo-700">{doc.subject_code}</div>
                        <div className="text-xs text-slate-600 truncate max-w-[150px]">
                          {doc.subject_name}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="text-xs font-semibold text-slate-800">
                          {doc.user_name || 'Hệ thống'}
                        </div>
                        <div className="text-[11px] text-slate-500">{doc.user_email || '—'}</div>
                      </td>
                      <td className="py-3.5 px-4 text-xs font-mono text-slate-600">
                        {formatBytes(doc.file_size)}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                          {doc.has_summary && (
                            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Đã tóm tắt
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                            {doc.chunk_count ?? 0} chunks
                          </span>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1">
                          {getDocumentPublicUrl(doc.file_path) && (
                            <a
                              href={getDocumentPublicUrl(doc.file_path)}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Xem tệp tài liệu"
                              className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                            >
                              <Eye className="w-4 h-4" />
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={deletingId === doc.id}
                            onClick={() => handleDeleteDocument(doc)}
                            title="Xóa tài liệu"
                            className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 transition-colors disabled:opacity-40"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 bg-slate-50/50 text-xs text-slate-600">
          <span>
            Tổng cộng <strong>{pagination.total}</strong> mục (Trang {pagination.page}/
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
    </div>
  );
}
