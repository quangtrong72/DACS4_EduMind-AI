import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCircle2,
  Edit3,
  Globe,
  Info,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Trash2,
  User,
  X,
} from 'lucide-react';
import adminService from '../../services/adminService';

const TYPE_CONFIG = {
  info: {
    label: 'Thông tin',
    icon: Info,
    cls: 'bg-sky-50 text-sky-700 border-sky-200',
  },
  success: {
    label: 'Thành công',
    icon: CheckCircle2,
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  },
  warning: {
    label: 'Cảnh báo',
    icon: AlertTriangle,
    cls: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  system: {
    label: 'Hệ thống',
    icon: Settings,
    cls: 'bg-violet-50 text-violet-700 border-violet-200',
  },
};

export default function AdminNotifications({ showToast }) {
  const [notifications, setNotifications] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [page, setPage] = useState(1);

  // Modal Create / Edit
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [formData, setFormData] = useState({
    title: '',
    message: '',
    type: 'info',
    user_id: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const loadNotifications = useCallback(async () => {
    try {
      setLoading(true);
      const res = await adminService.getNotifications({
        page,
        limit: 10,
        type: typeFilter || undefined,
        search: search.trim() || undefined,
      });
      if (res?.success && res.data) {
        setNotifications(res.data.notifications || []);
        setPagination(res.data.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 });
      }
    } catch (err) {
      if (showToast) showToast(err.message || 'Không thể tải danh sách thông báo.', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, typeFilter, search, showToast]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  const openCreateModal = () => {
    setEditingItem(null);
    setFormData({ title: '', message: '', type: 'info', user_id: '' });
    setIsModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingItem(item);
    setFormData({
      title: item.title || '',
      message: item.message || '',
      type: item.type || 'info',
      user_id: item.user_id ? String(item.user_id) : '',
    });
    setIsModalOpen(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.title.trim() || !formData.message.trim()) {
      if (showToast) showToast('Vui lòng nhập tiêu đề và nội dung thông báo.', 'error');
      return;
    }

    const payload = {
      title: formData.title.trim(),
      content: formData.message.trim(),
      message: formData.message.trim(),
      type: formData.type,
      user_id: formData.user_id.trim() ? parseInt(formData.user_id.trim(), 10) : null,
    };

    try {
      setSubmitting(true);
      if (editingItem) {
        const res = await adminService.updateNotification(editingItem.id, payload);
        if (showToast) showToast(res.message || 'Đã cập nhật thông báo.', 'success');
      } else {
        const res = await adminService.createNotification(payload);
        if (showToast) showToast(res.message || 'Đã tạo thông báo thành công.', 'success');
      }
      setIsModalOpen(false);
      loadNotifications();
    } catch (err) {
      if (showToast) showToast(err.message || 'Không thể lưu thông báo.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Bạn có chắc muốn xóa thông báo "${item.title}"?`)) return;

    try {
      const res = await adminService.deleteNotification(item.id);
      if (showToast) showToast(res.message || 'Đã xóa thông báo.', 'success');
      loadNotifications();
    } catch (err) {
      if (showToast) showToast(err.message || 'Không thể xóa thông báo.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
            Trung tâm Thông báo
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900">Quản lý Thông báo</h1>
          <p className="mt-1 text-sm text-slate-500">
            Phát thông báo toàn hệ thống hoặc gửi nhắc nhở trực tiếp tới từng người dùng.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadNotifications}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-indigo-600' : ''}`} />
            <span className="hidden sm:inline">Làm mới</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 text-sm font-semibold shadow-sm shadow-indigo-600/30 transition-all active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo Thông báo</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm kiếm tiêu đề hoặc nội dung thông báo..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e) => {
            setTypeFilter(e.target.value);
            setPage(1);
          }}
          className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 bg-white focus:outline-none focus:border-indigo-500"
        >
          <option value="">Tất cả loại</option>
          <option value="info">Thông tin (Info)</option>
          <option value="success">Thành công (Success)</option>
          <option value="warning">Cảnh báo (Warning)</option>
          <option value="system">Hệ thống (System)</option>
        </select>
      </div>

      {/* Notifications List */}
      <div className="space-y-3">
        {loading && notifications.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-sm text-slate-400">
            Đang tải danh sách thông báo...
          </div>
        ) : notifications.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center">
            <Bell className="w-10 h-10 text-slate-300 mx-auto mb-3" />
            <p className="text-sm font-semibold text-slate-600">Chưa có thông báo nào.</p>
            <p className="text-xs text-slate-400 mt-1">
              Nhấn "Tạo Thông báo" để gửi tin nhắn đến người dùng.
            </p>
          </div>
        ) : (
          notifications.map((item) => {
            const typeInfo = TYPE_CONFIG[item.type] || TYPE_CONFIG.info;
            const TypeIcon = typeInfo.icon;

            return (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs hover:shadow-md transition-shadow flex flex-col sm:flex-row sm:items-start justify-between gap-4"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className={`p-2.5 rounded-xl border shrink-0 ${typeInfo.cls}`}>
                    <TypeIcon className="w-5 h-5" />
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-slate-900 text-base">{item.title}</h3>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[11px] font-bold border ${typeInfo.cls}`}
                      >
                        {typeInfo.label}
                      </span>
                      {item.user_id ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-slate-100 text-slate-700">
                          <User className="w-3 h-3" />
                          {item.user_name || `User #${item.user_id}`}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-indigo-50 text-indigo-700">
                          <Globe className="w-3 h-3" /> Toàn hệ thống
                        </span>
                      )}
                    </div>

                    <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                      {item.content || item.message}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 pt-1">
                      <span>
                        Tạo lúc:{' '}
                        {new Date(item.created_at).toLocaleString('vi-VN', {
                          hour: '2-digit',
                          minute: '2-digit',
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                        })}
                      </span>
                      {typeof item.recipient_count === 'number' && (
                        <span className="font-semibold text-slate-500">
                          • Đã đọc: {item.read_count ?? 0}/{item.recipient_count}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-start">
                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    title="Chỉnh sửa"
                    className="p-2 rounded-xl border border-slate-200 text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 hover:border-indigo-200 transition-colors"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    title="Xóa thông báo"
                    className="p-2 rounded-xl border border-slate-200 text-rose-500 hover:bg-rose-50 hover:border-rose-200 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination */}
      {pagination.totalPages > 1 && (
        <div className="flex items-center justify-between px-4 py-3 rounded-2xl border border-slate-200 bg-white text-xs text-slate-600">
          <span>
            Tổng cộng <strong>{pagination.total}</strong> thông báo (Trang {pagination.page}/
            {pagination.totalPages})
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold hover:bg-slate-50 disabled:opacity-40"
            >
              Trước
            </button>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 font-semibold hover:bg-slate-50 disabled:opacity-40"
            >
              Sau
            </button>
          </div>
        </div>
      )}

      {/* Modal Create / Edit */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/70">
              <h3 className="font-bold text-slate-900 flex items-center gap-2">
                <Send className="w-4 h-4 text-indigo-600" />
                <span>{editingItem ? 'Chỉnh sửa Thông báo' : 'Tạo Thông báo Mới'}</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Tiêu đề thông báo <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  maxLength={255}
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  placeholder="VD: Bảo trì hệ thống AI vào 22:00 tối nay"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    Loại thông báo
                  </label>
                  <select
                    value={formData.type}
                    onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-indigo-500"
                  >
                    <option value="info">Thông tin (Info)</option>
                    <option value="success">Thành công (Success)</option>
                    <option value="warning">Cảnh báo (Warning)</option>
                    <option value="system">Hệ thống (System)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">
                    ID Người nhận (để trống = toàn bộ)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={formData.user_id}
                    onChange={(e) => setFormData({ ...formData, user_id: e.target.value })}
                    placeholder="VD: 12 (tùy chọn)"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5">
                  Nội dung thông báo <span className="text-rose-500">*</span>
                </label>
                <textarea
                  required
                  rows={4}
                  value={formData.message}
                  onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                  placeholder="Nhập nội dung chi tiết thông báo..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-sm shadow-indigo-600/30 disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span>{submitting ? 'Đang lưu...' : editingItem ? 'Lưu thay đổi' : 'Phát thông báo'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
