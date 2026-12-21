import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Eye,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Unlock,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import adminService from '../../services/adminService';

const ROLE_LABELS = {
  student: { label: 'Sinh viên', cls: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  admin: { label: 'Admin', cls: 'bg-violet-50 text-violet-700 border-violet-200' },
};

const STATUS_LABELS = {
  active: { label: 'Hoạt động', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  locked: { label: 'Đã khóa', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  blocked: { label: 'Đã khóa', cls: 'bg-rose-50 text-rose-700 border-rose-200' },
  inactive: { label: 'Ngừng hoạt động', cls: 'bg-slate-100 text-slate-600 border-slate-200' },
};

export default function AdminUsers({ currentUser, showToast }) {
  const [users, setUsers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);

  const [actionLoadingId, setActionLoadingId] = useState(null);
  const [selectedUserDetail, setSelectedUserDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [issuedResetInfo, setIssuedResetInfo] = useState(null);
  const [copiedReset, setCopiedReset] = useState(false);

  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      const res = await adminService.getUsers({
        page,
        limit: 10,
        search: search.trim() || undefined,
        role: roleFilter || undefined,
        status: statusFilter || undefined,
      });
      if (res?.success && res.data) {
        setUsers(res.data.users || []);
        setPagination(res.data.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 });
      }
    } catch (err) {
      if (showToast) showToast(err.message || 'Không thể tải danh sách người dùng.', 'error');
    } finally {
      setLoading(false);
    }
  }, [page, search, roleFilter, statusFilter, showToast]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  const handleRoleChange = async (userId, newRole) => {
    try {
      setActionLoadingId(userId);
      const res = await adminService.updateUserRole(userId, newRole);
      if (showToast) showToast(res.message || 'Đã cập nhật vai trò.', 'success');
      fetchUsers();
    } catch (err) {
      if (showToast) showToast(err.message || 'Không thể đổi vai trò.', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleStatusToggle = async (user) => {
    const newStatus = user.status === 'active' ? 'locked' : 'active';
    const confirmText =
      newStatus === 'locked'
        ? `Bạn có chắc muốn KHÓA tài khoản "${user.name}" (${user.email})?`
        : `Mở khóa lại tài khoản "${user.name}"?`;

    if (!window.confirm(confirmText)) return;

    try {
      setActionLoadingId(user.id);
      const res = await adminService.updateUserStatus(user.id, newStatus);
      if (showToast) showToast(res.message || 'Đã cập nhật trạng thái.', 'success');
      fetchUsers();
    } catch (err) {
      if (showToast) showToast(err.message || 'Không thể cập nhật trạng thái.', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleDeleteUser = async (user) => {
    if (
      !window.confirm(
        `CẢNH BÁO: Xóa người dùng "${user.name}" sẽ xóa vĩnh viễn toàn bộ môn học, tài liệu và lịch sử học tập của họ. Bạn có chắc chắn?`
      )
    ) {
      return;
    }

    try {
      setActionLoadingId(user.id);
      const res = await adminService.deleteUser(user.id);
      if (showToast) showToast(res.message || 'Đã xóa người dùng.', 'success');
      fetchUsers();
    } catch (err) {
      if (showToast) showToast(err.message || 'Không thể xóa người dùng.', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleIssueResetCode = async (user) => {
    if (!window.confirm(`Cấp mã đặt lại mật khẩu (hiệu lực 15 phút) cho "${user.name}" (${user.email})?`)) {
      return;
    }
    try {
      setActionLoadingId(user.id);
      const res = await adminService.issueResetCode(user.id);
      if (res?.success && res.data) {
        setIssuedResetInfo(res.data);
        setCopiedReset(false);
        if (showToast) showToast(res.message || 'Đã cấp mã đặt lại mật khẩu.', 'success');
      }
    } catch (err) {
      if (showToast) showToast(err.message || 'Không thể cấp mã đặt lại mật khẩu.', 'error');
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleCopyIssuedCode = async () => {
    if (!issuedResetInfo?.reset_code) return;
    try {
      await navigator.clipboard.writeText(issuedResetInfo.reset_code);
      setCopiedReset(true);
      setTimeout(() => setCopiedReset(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleViewDetail = async (userId) => {
    try {
      setDetailLoading(true);
      const res = await adminService.getUserDetail(userId);
      if (res?.success && res.data) {
        setSelectedUserDetail(res.data);
      }
    } catch (err) {
      if (showToast) showToast(err.message || 'Không thể xem chi tiết người dùng.', 'error');
    } finally {
      setDetailLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
            Quản trị Tài khoản
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900">Quản lý Người dùng</h1>
          <p className="mt-1 text-sm text-slate-500">
            Xem danh sách, phân quyền vai trò (Admin / Sinh viên) và khóa/mở khóa tài khoản.
          </p>
        </div>
        <button
          type="button"
          onClick={fetchUsers}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-indigo-600' : ''}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {/* Banner hiển thị mã đặt lại mật khẩu vừa cấp */}
      {issuedResetInfo && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <p className="text-sm font-bold text-amber-950">
                Mã đặt lại mật khẩu cho {issuedResetInfo.user_name} ({issuedResetInfo.user_email})
              </p>
              <p className="text-xs text-amber-800 mt-0.5">
                Hiệu lực {issuedResetInfo.expires_in_minutes || 15} phút — gửi mã này cho sinh viên để nhập tại mục &ldquo;Quên mật khẩu&rdquo;.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <span className="font-mono text-base font-extrabold tracking-widest px-3 py-1.5 rounded-xl bg-white border border-amber-200 text-amber-950">
              {issuedResetInfo.reset_code}
            </span>
            <button
              type="button"
              onClick={handleCopyIssuedCode}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold"
            >
              {copiedReset ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedReset ? 'Đã chép' : 'Sao chép'}</span>
            </button>
            <button
              type="button"
              onClick={() => setIssuedResetInfo(null)}
              className="p-1.5 rounded-lg text-amber-700 hover:bg-amber-100"
              title="Đóng"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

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
            placeholder="Tìm kiếm theo tên hoặc email..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
          />
        </div>

        <select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
          className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 bg-white focus:outline-none focus:border-indigo-500"
        >
          <option value="">Tất cả vai trò</option>
          <option value="student">Sinh viên (Student)</option>
          <option value="admin">Quản trị viên (Admin)</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 bg-white focus:outline-none focus:border-indigo-500"
        >
          <option value="">Tất cả trạng thái</option>
          <option value="active">Đang hoạt động</option>
          <option value="locked">Đã khóa (Locked)</option>
          <option value="inactive">Ngừng hoạt động</option>
        </select>
      </div>

      {/* Table */}
      <div className="rounded-2xl border border-slate-200/90 bg-white shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="py-3.5 px-4">Người dùng</th>
                <th className="py-3.5 px-4">Trường / Ngành</th>
                <th className="py-3.5 px-4 text-center">Hoạt động</th>
                <th className="py-3.5 px-4">Vai trò</th>
                <th className="py-3.5 px-4">Trạng thái</th>
                <th className="py-3.5 px-4 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {loading && users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    Đang tải danh sách người dùng...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    Không tìm thấy người dùng nào phù hợp.
                  </td>
                </tr>
              ) : (
                users.map((user) => {
                  const isSelf = currentUser?.id === user.id;
                  const statusInfo = STATUS_LABELS[user.status] || STATUS_LABELS.active;
                  const roleInfo = ROLE_LABELS[user.role] || ROLE_LABELS.student;

                  return (
                    <tr key={user.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                            {user.name?.charAt(0).toUpperCase() || 'U'}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 flex items-center gap-1.5">
                              <span className="truncate max-w-[160px]">{user.name}</span>
                              {isSelf && (
                                <span className="px-1.5 py-0.5 text-[10px] rounded bg-indigo-100 text-indigo-700 font-bold">
                                  Bạn
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 truncate max-w-[200px]">
                              {user.email}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <div className="text-xs font-medium text-slate-800 truncate max-w-[160px]">
                          {user.school || '—'}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[160px]">
                          {user.major || '—'}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 text-center">
                        <div className="inline-flex items-center gap-2 text-xs text-slate-600">
                          <span title="Số môn học" className="px-2 py-0.5 rounded-md bg-slate-100 font-semibold">
                            {user.subject_count ?? 0} môn
                          </span>
                          <span title="Số tài liệu" className="px-2 py-0.5 rounded-md bg-slate-100 font-semibold">
                            {user.document_count ?? 0} file
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-4">
                        <select
                          value={user.role || 'student'}
                          disabled={actionLoadingId === user.id}
                          onChange={(e) => handleRoleChange(user.id, e.target.value)}
                          className={`text-xs font-bold px-2.5 py-1 rounded-lg border cursor-pointer focus:outline-none ${roleInfo.cls}`}
                        >
                          <option value="student">Sinh viên</option>
                          <option value="admin">Admin</option>
                        </select>
                      </td>

                      <td className="py-3.5 px-4">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border ${statusInfo.cls}`}
                        >
                          {statusInfo.label}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleViewDetail(user.id)}
                            title="Xem chi tiết"
                            className="p-2 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            disabled={actionLoadingId === user.id}
                            onClick={() => handleIssueResetCode(user)}
                            title="Cấp mã đặt lại mật khẩu (15 phút)"
                            className="p-2 rounded-lg text-indigo-600 hover:bg-indigo-50 transition-colors disabled:opacity-30"
                          >
                            <KeyRound className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            disabled={isSelf || actionLoadingId === user.id}
                            onClick={() => handleStatusToggle(user)}
                            title={user.status === 'active' ? 'Khóa tài khoản' : 'Mở khóa tài khoản'}
                            className={`p-2 rounded-lg transition-colors disabled:opacity-30 ${
                              user.status === 'active'
                                ? 'text-amber-600 hover:bg-amber-50'
                                : 'text-emerald-600 hover:bg-emerald-50'
                            }`}
                          >
                            {user.status === 'active' ? (
                              <Lock className="w-4 h-4" />
                            ) : (
                              <Unlock className="w-4 h-4" />
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={isSelf || actionLoadingId === user.id}
                            onClick={() => handleDeleteUser(user)}
                            title="Xóa tài khoản"
                            className="p-2 rounded-lg text-rose-500 hover:bg-rose-50 transition-colors disabled:opacity-30"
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

        {/* Pagination */}
        <div className="flex items-center justify-between px-4 py-3 border-t border-slate-100 bg-slate-50/50 text-xs text-slate-600">
          <span>
            Tổng cộng <strong>{pagination.total}</strong> người dùng (Trang {pagination.page}/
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

      {/* User Detail Modal */}
      {(selectedUserDetail || detailLoading) && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-xl rounded-3xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50/60">
              <h3 className="font-bold text-slate-900 flex items-center gap-2">
                <UserCheck className="w-5 h-5 text-indigo-600" />
                <span>Chi tiết Người dùng</span>
              </h3>
              <button
                type="button"
                onClick={() => setSelectedUserDetail(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {detailLoading ? (
              <div className="p-8 text-center text-sm text-slate-500">Đang tải thông tin...</div>
            ) : (
              selectedUserDetail && (
                <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
                  <div className="flex items-center gap-4">
                    <div className="w-14 h-14 rounded-2xl bg-indigo-600 text-white font-bold text-xl flex items-center justify-center">
                      {selectedUserDetail.user.name?.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <h4 className="text-lg font-extrabold text-slate-900">
                        {selectedUserDetail.user.name}
                      </h4>
                      <p className="text-sm text-slate-500">{selectedUserDetail.user.email}</p>
                      <div className="flex items-center gap-2 mt-1.5">
                        <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-indigo-50 text-indigo-700">
                          {selectedUserDetail.user.role}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-xs font-bold bg-emerald-50 text-emerald-700">
                          {selectedUserDetail.user.status}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-lg font-extrabold text-slate-900">
                        {selectedUserDetail.stats?.total_subjects ?? 0}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-500">Môn học</div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-lg font-extrabold text-slate-900">
                        {selectedUserDetail.stats?.total_documents ?? 0}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-500">Tài liệu</div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100">
                      <div className="text-lg font-extrabold text-slate-900">
                        {selectedUserDetail.stats?.total_chats ?? 0}
                      </div>
                      <div className="text-[11px] font-semibold text-slate-500">Hỏi đáp AI</div>
                    </div>
                  </div>

                  <div>
                    <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                      Môn học gần đây
                    </h5>
                    {selectedUserDetail.recent_subjects?.length > 0 ? (
                      <div className="space-y-2">
                        {selectedUserDetail.recent_subjects.map((sub) => (
                          <div
                            key={sub.id}
                            className="flex items-center justify-between p-2.5 rounded-xl border border-slate-100 bg-slate-50/50 text-xs"
                          >
                            <div>
                              <span className="font-bold text-indigo-600 mr-2">{sub.code}</span>
                              <span className="font-semibold text-slate-800">{sub.name}</span>
                            </div>
                            <span className="text-slate-500">{sub.document_count} tài liệu</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-400 italic">Chưa tạo môn học nào.</p>
                    )}
                  </div>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
