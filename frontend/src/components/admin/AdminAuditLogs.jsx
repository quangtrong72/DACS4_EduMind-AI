import React, { useCallback, useEffect, useState } from 'react';
import {
  Calendar,
  ClipboardList,
  Download,
  Filter,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
} from 'lucide-react';
import adminService from '../../services/adminService';

const ACTION_META = {
  USER_LOCK: { label: 'Khóa tài khoản', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  USER_UNLOCK: { label: 'Mở khóa tài khoản', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  USER_ROLE_UPDATE: { label: 'Đổi vai trò', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  USER_DELETE: { label: 'Xóa người dùng', cls: 'bg-rose-100 text-rose-800 border-rose-300' },
  USER_RESET_CODE_ISSUE: { label: 'Cấp mã đặt lại MK', cls: 'bg-amber-50 text-amber-700 border-amber-200' },
  SUBJECT_DELETE: { label: 'Xóa môn học', cls: 'bg-orange-50 text-orange-700 border-orange-200' },
  DOCUMENT_DELETE: { label: 'Xóa tài liệu', cls: 'bg-orange-50 text-orange-700 border-orange-200' },
  NOTIFICATION_CREATE: { label: 'Tạo thông báo', cls: 'bg-sky-50 text-sky-700 border-sky-200' },
  NOTIFICATION_UPDATE: { label: 'Sửa thông báo', cls: 'bg-violet-50 text-violet-700 border-violet-200' },
  NOTIFICATION_DELETE: { label: 'Xóa thông báo', cls: 'bg-slate-100 text-slate-700 border-slate-300' },
  RESOURCE_APPROVE: { label: 'Duyệt tài liệu CĐ', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  RESOURCE_REJECT: { label: 'Từ chối tài liệu CĐ', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  RESOURCE_DELETE: { label: 'Xóa tài liệu CĐ', cls: 'bg-orange-50 text-orange-700 border-orange-200' },
};

const TARGET_TYPE_LABELS = {
  user: 'Người dùng',
  subject: 'Môn học',
  document: 'Tài liệu',
  notification: 'Thông báo',
  shared_resource: 'Tài liệu cộng đồng',
};

const formatDateTime = (iso) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('vi-VN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
};

const formatDetailsSummary = (details) => {
  if (!details || typeof details !== 'object') return '—';
  const parts = [];
  if (details.user_name || details.user_email) {
    parts.push(`${details.user_name || ''}${details.user_email ? ` (${details.user_email})` : ''}`.trim());
  }
  if (details.previous_role && details.new_role) {
    parts.push(`Quyền: ${details.previous_role} → ${details.new_role}`);
  }
  if (details.previous_status && details.new_status) {
    parts.push(`Trạng thái: ${details.previous_status} → ${details.new_status}`);
  }
  if (details.subject_name) {
    parts.push(`Môn: ${details.subject_code ? `[${details.subject_code}] ` : ''}${details.subject_name}`);
  }
  if (details.file_name) {
    parts.push(`Tệp: ${details.file_name}`);
  }
  if (details.title) {
    parts.push(`Tiêu đề: "${details.title}"`);
  }
  if (details.expires_in_minutes) {
    parts.push(`Hiệu lực ${details.expires_in_minutes} phút`);
  }
  if (parts.length > 0) return parts.join(' • ');
  const keys = Object.keys(details);
  if (!keys.length) return '—';
  return JSON.stringify(details);
};

const escapeCsvCell = (value) => {
  const str = value === null || value === undefined ? '' : String(value);
  const escaped = str.replace(/"/g, '""');
  return `"${escaped}"`;
};

export default function AdminAuditLogs({ showToast }) {
  const [logs, setLogs] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [page, setPage] = useState(1);

  const fetchLogs = useCallback(async () => {
    try {
      setLoading(true);
      const res = await adminService.getAuditLogs({
        page,
        limit: 20,
        search: search.trim() || undefined,
        action: actionFilter || undefined,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
      });
      if (res?.success && res.data) {
        setLogs(res.data.logs || []);
        setPagination(res.data.pagination || { page: 1, limit: 20, total: 0, totalPages: 1 });
      }
    } catch (err) {
      if (showToast) showToast(err.message || 'Không thể tải nhật ký quản trị.', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, search, actionFilter, fromDate, toDate, showToast]);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const handleResetFilters = () => {
    setSearch('');
    setActionFilter('');
    setFromDate('');
    setToDate('');
    setPage(1);
  };

  const handleExportCsv = async () => {
    try {
      setExporting(true);
      const res = await adminService.getAuditLogs({
        page: 1,
        limit: 500,
        search: search.trim() || undefined,
        action: actionFilter || undefined,
        from_date: fromDate || undefined,
        to_date: toDate || undefined,
      });

      const exportRows = res?.data?.logs || [];
      if (!exportRows.length) {
        if (showToast) showToast('Không có dữ liệu nhật ký nào để xuất CSV.', 'error');
        return;
      }

      const headers = [
        'ID',
        'Thời gian',
        'Quản trị viên',
        'Email Admin',
        'Mã hành động',
        'Hành động',
        'Loại đối tượng',
        'ID đối tượng',
        'Chi tiết',
      ];

      const lines = [
        headers.map(escapeCsvCell).join(','),
        ...exportRows.map((log) => {
          const meta = ACTION_META[log.action] || { label: log.action };
          return [
            log.id,
            formatDateTime(log.created_at),
            log.admin_name || `Admin #${log.admin_id || '?'}`,
            log.admin_email || '',
            log.action,
            meta.label,
            TARGET_TYPE_LABELS[log.target_type] || log.target_type || '',
            log.target_id || '',
            formatDetailsSummary(log.details),
          ]
            .map(escapeCsvCell)
            .join(',');
        }),
      ];

      // BOM UTF-8 để Excel hiển thị đúng tiếng Việt
      const csvContent = `\uFEFF${lines.join('\r\n')}`;
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `edumind-audit-logs-${stamp}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      if (showToast) showToast(`Đã xuất ${exportRows.length} bản ghi nhật ký ra file CSV.`, 'success');
    } catch (err) {
      if (showToast) showToast(err.message || 'Xuất báo cáo CSV thất bại.', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
            Giám sát & Kiểm toán
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900">Nhật ký Quản trị (Audit Logs)</h1>
          <p className="mt-1 text-sm text-slate-500">
            Ghi nhận tự động mọi thao tác quản trị hệ thống: phân quyền, khóa tài khoản, xóa nội dung và phát thông báo.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={exporting || loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 text-sm font-bold text-white shadow-xs disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            <span>{exporting ? 'Đang xuất...' : 'Xuất báo cáo CSV'}</span>
          </button>

          <button
            type="button"
            onClick={fetchLogs}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-indigo-600' : ''}`} />
            <span>Làm mới</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="relative md:col-span-4">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm theo admin, email hoặc chi tiết..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>

        <div className="relative md:col-span-3">
          <Filter className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <select
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 bg-white focus:outline-none focus:border-indigo-500"
          >
            <option value="">Tất cả hành động</option>
            {Object.entries(ACTION_META).map(([key, meta]) => (
              <option key={key} value={key}>
                {meta.label}
              </option>
            ))}
          </select>
        </div>

        <div className="relative md:col-span-2">
          <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="date"
            value={fromDate}
            onChange={(e) => {
              setFromDate(e.target.value);
              setPage(1);
            }}
            title="Từ ngày"
            className="w-full pl-9 pr-2.5 py-2.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div className="relative md:col-span-2">
          <Calendar className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="date"
            value={toDate}
            onChange={(e) => {
              setToDate(e.target.value);
              setPage(1);
            }}
            title="Đến ngày"
            className="w-full pl-9 pr-2.5 py-2.5 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 bg-white focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div className="md:col-span-1 flex items-center justify-end">
          <button
            type="button"
            onClick={handleResetFilters}
            title="Đặt lại bộ lọc"
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-600"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="md:hidden">Đặt lại</span>
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-4">Thời gian</th>
                <th className="py-3.5 px-4">Quản trị viên</th>
                <th className="py-3.5 px-4">Hành động</th>
                <th className="py-3.5 px-4">Đối tượng</th>
                <th className="py-3.5 px-4">Chi tiết thay đổi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading && logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    Đang tải nhật ký quản trị...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center text-slate-400">
                    <ClipboardList className="w-8 h-8 mx-auto mb-2 text-slate-300" />
                    Chưa có bản ghi nhật ký nào khớp bộ lọc.
                  </td>
                </tr>
              ) : (
                logs.map((log) => {
                  const meta = ACTION_META[log.action] || {
                    label: log.action,
                    cls: 'bg-slate-100 text-slate-700 border-slate-200',
                  };
                  return (
                    <tr key={log.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4 whitespace-nowrap text-xs font-medium text-slate-600">
                        {formatDateTime(log.created_at)}
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                            <Shield className="w-3.5 h-3.5" />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate max-w-[160px]">
                              {log.admin_name || `Admin #${log.admin_id || '?'}`}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                              {log.admin_email || '—'}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-bold border ${meta.cls}`}
                        >
                          {meta.label}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="text-xs font-semibold text-slate-700">
                          {TARGET_TYPE_LABELS[log.target_type] || log.target_type || '—'}
                        </span>
                        {log.target_id && (
                          <span className="ml-1.5 text-[11px] font-mono text-slate-400">
                            #{log.target_id}
                          </span>
                        )}
                      </td>

                      <td className="py-3.5 px-4 text-xs text-slate-600 max-w-md">
                        {formatDetailsSummary(log.details)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 bg-slate-50/50 text-xs text-slate-600">
          <span>
            Tổng cộng <strong>{pagination.total}</strong> bản ghi (Trang {pagination.page}/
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
