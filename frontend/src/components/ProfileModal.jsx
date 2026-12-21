import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  LogOut,
  Save,
  Loader2,
  Camera,
  Trash2,
  KeyRound,
  Eye,
  EyeOff,
} from 'lucide-react';
import authService, { resolveAvatarUrl } from '../services/authService';

export default function ProfileModal({
  isOpen,
  onClose,
  user,
  onUpdateUser,
  onLogout,
  showToast,
}) {
  const [editing, setEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [stats, setStats] = useState({
    totalSubjects: 0,
    totalDocuments: 0,
    totalChats: 0,
    totalPlans: 0,
  });

  const [name, setName] = useState(user?.name || '');
  const [school, setSchool] = useState(user?.school || '');
  const [major, setMajor] = useState(user?.major || '');
  const [targetGpa, setTargetGpa] = useState(user?.target_gpa || '3.6 / 4.0');

  // Password change state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordLoading, setPasswordLoading] = useState(false);

  const fileInputRef = useRef(null);

  useEffect(() => {
    if (isOpen && user) {
      setName(user.name || '');
      setSchool(user.school || '');
      setMajor(user.major || '');
      setTargetGpa(user.target_gpa || '3.6 / 4.0');
      setEditing(false);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');

      authService
        .getProfile()
        .then((res) => {
          if (res?.data) {
            const { stats: loadedStats, ...freshUser } = res.data;
            if (loadedStats) setStats(loadedStats);
            if (freshUser?.id) onUpdateUser(freshUser);
          }
        })
        .catch((e) => console.warn(e));
    }
  }, [isOpen, user?.id]);

  if (!isOpen || !user) return null;

  const avatarSrc = resolveAvatarUrl(user.avatar);

  const handleAvatarChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast?.('Vui lòng chọn file hình ảnh (.jpg, .png, .webp, .gif).', 'error');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast?.('Ảnh đại diện không được vượt quá 5MB.', 'error');
      return;
    }

    try {
      setAvatarUploading(true);
      const res = await authService.uploadAvatar(file);
      if (res?.success && res.data) {
        onUpdateUser(res.data);
        showToast?.('Đã cập nhật ảnh đại diện thành công!');
      }
    } catch (err) {
      showToast?.(err.message || 'Không thể tải lên ảnh đại diện.', 'error');
    } finally {
      setAvatarUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveAvatar = async () => {
    if (!user.avatar) return;
    try {
      setAvatarUploading(true);
      const res = await authService.updateProfile({
        name: user.name,
        school: user.school || '',
        major: user.major || '',
        target_gpa: user.target_gpa || '3.6 / 4.0',
        avatar: '',
      });
      if (res?.success && res.data) {
        onUpdateUser(res.data);
        showToast?.('Đã gỡ ảnh đại diện.');
      }
    } catch (err) {
      showToast?.(err.message || 'Không thể gỡ ảnh đại diện.', 'error');
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!name.trim()) {
      showToast?.('Họ và tên không được để trống.', 'error');
      return;
    }
    try {
      setLoading(true);
      const res = await authService.updateProfile({
        name: name.trim(),
        school,
        major,
        target_gpa: targetGpa,
      });

      if (res && res.success) {
        showToast?.('Cập nhật hồ sơ cá nhân thành công!');
        onUpdateUser(res.data);
        setEditing(false);
      }
    } catch (err) {
      showToast?.(err.message || 'Không thể lưu thông tin.', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (newPassword.length < 6) {
      showToast?.('Mật khẩu mới phải có ít nhất 6 ký tự.', 'error');
      return;
    }
    if (newPassword !== confirmPassword) {
      showToast?.('Mật khẩu xác nhận không khớp.', 'error');
      return;
    }
    try {
      setPasswordLoading(true);
      await authService.changePassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      showToast?.('Đổi mật khẩu thành công!');
    } catch (err) {
      showToast?.(err.message || 'Không thể đổi mật khẩu.', 'error');
    } finally {
      setPasswordLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div onClick={onClose} className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs" />

      <div className="relative w-full max-w-lg max-h-[90vh] overflow-y-auto bg-white rounded-3xl shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-200">
        {/* Header with Avatar Upload */}
        <div className="px-6 py-5 bg-gradient-to-r from-indigo-600 via-indigo-700 to-violet-800 text-white flex items-center justify-between">
          <div className="flex items-center gap-4">
            <div className="relative group">
              <div className="w-16 h-16 rounded-2xl bg-white/20 backdrop-blur-md flex items-center justify-center text-xl font-black border-2 border-white/40 overflow-hidden shadow-md">
                {avatarSrc ? (
                  <img
                    src={avatarSrc}
                    alt={user.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{user.name?.charAt(0).toUpperCase()}</span>
                )}
              </div>

              <button
                type="button"
                disabled={avatarUploading}
                onClick={() => fileInputRef.current?.click()}
                title="Tải lên / Đổi ảnh đại diện"
                className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 shadow-md flex items-center justify-center transition-transform active:scale-95 disabled:opacity-60"
              >
                {avatarUploading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Camera className="w-3.5 h-3.5" />
                )}
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleAvatarChange}
                className="hidden"
              />
            </div>

            <div>
              <h3 className="text-base font-bold leading-snug">{user.name}</h3>
              <p className="text-xs text-indigo-200">{user.email}</p>
              <div className="mt-1.5 flex items-center gap-2">
                <button
                  type="button"
                  disabled={avatarUploading}
                  onClick={() => fileInputRef.current?.click()}
                  className="text-[11px] font-semibold bg-white/15 hover:bg-white/25 px-2.5 py-0.5 rounded-lg transition-colors"
                >
                  Đổi ảnh đại diện
                </button>
                {user.avatar && (
                  <button
                    type="button"
                    disabled={avatarUploading}
                    onClick={handleRemoveAvatar}
                    title="Gỡ ảnh đại diện"
                    className="text-[11px] font-semibold bg-rose-500/30 hover:bg-rose-500/50 text-white px-2 py-0.5 rounded-lg inline-flex items-center gap-1 transition-colors"
                  >
                    <Trash2 className="w-3 h-3" /> Gỡ
                  </button>
                )}
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-white/80 hover:text-white hover:bg-white/10 self-start"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Stats Grid */}
        <div className="p-6 border-b border-slate-100 bg-slate-50/60">
          <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-3">
            Thống kê tiến độ tự học của bạn
          </h4>
          <div className="grid grid-cols-4 gap-2 text-center">
            <div className="p-2.5 bg-white rounded-2xl border border-slate-200/80 shadow-xs">
              <div className="text-lg font-extrabold text-indigo-600">
                {stats.totalSubjects}
              </div>
              <div className="text-[10px] text-slate-500 font-semibold mt-0.5">Môn học</div>
            </div>

            <div className="p-2.5 bg-white rounded-2xl border border-slate-200/80 shadow-xs">
              <div className="text-lg font-extrabold text-sky-600">
                {stats.totalDocuments}
              </div>
              <div className="text-[10px] text-slate-500 font-semibold mt-0.5">Tài liệu</div>
            </div>

            <div className="p-2.5 bg-white rounded-2xl border border-slate-200/80 shadow-xs">
              <div className="text-lg font-extrabold text-emerald-600">
                {stats.totalChats}
              </div>
              <div className="text-[10px] text-slate-500 font-semibold mt-0.5">Hỏi đáp AI</div>
            </div>

            <div className="p-2.5 bg-white rounded-2xl border border-slate-200/80 shadow-xs">
              <div className="text-lg font-extrabold text-amber-600">
                {stats.totalPlans}
              </div>
              <div className="text-[10px] text-slate-500 font-semibold mt-0.5">Lộ trình</div>
            </div>
          </div>
        </div>

        {/* Profile Info Form */}
        <form onSubmit={handleSave} className="p-6 space-y-4 border-b border-slate-100">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
              Thông tin tài khoản & học tập
            </h4>
            {!editing ? (
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="text-xs text-indigo-600 hover:text-indigo-800 font-bold"
              >
                Chỉnh sửa
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setName(user.name || '');
                  setSchool(user.school || '');
                  setMajor(user.major || '');
                  setTargetGpa(user.target_gpa || '3.6 / 4.0');
                  setEditing(false);
                }}
                className="text-xs text-slate-400 hover:text-slate-600 font-semibold"
              >
                Hủy
              </button>
            )}
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                Họ và tên <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                disabled={!editing}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:border-indigo-500 disabled:opacity-75 disabled:bg-slate-100"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  Trường đại học
                </label>
                <input
                  type="text"
                  disabled={!editing}
                  value={school}
                  onChange={(e) => setSchool(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:border-indigo-500 disabled:opacity-75 disabled:bg-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-500 mb-1">
                  Chuyên ngành
                </label>
                <input
                  type="text"
                  disabled={!editing}
                  value={major}
                  onChange={(e) => setMajor(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:border-indigo-500 disabled:opacity-75 disabled:bg-slate-100"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-500 mb-1">
                Mục tiêu GPA
              </label>
              <input
                type="text"
                disabled={!editing}
                value={targetGpa}
                onChange={(e) => setTargetGpa(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium focus:bg-white focus:outline-none focus:border-indigo-500 disabled:opacity-75 disabled:bg-slate-100"
              />
            </div>
          </div>

          {editing && (
            <div className="pt-1 flex justify-end">
              <button
                type="submit"
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl shadow-xs transition-colors disabled:opacity-60"
              >
                {loading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                <span>Lưu thay đổi</span>
              </button>
            </div>
          )}
        </form>

        {/* Change Password Form */}
        <form onSubmit={handleChangePassword} className="p-6 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-indigo-600" />
              <span>Đổi mật khẩu</span>
            </h4>
            <button
              type="button"
              onClick={() => setShowPasswords((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-700"
            >
              {showPasswords ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showPasswords ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}</span>
            </button>
          </div>

          <input
            type={showPasswords ? 'text' : 'password'}
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder="Mật khẩu hiện tại"
            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:outline-none focus:border-indigo-500"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type={showPasswords ? 'text' : 'password'}
              autoComplete="new-password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Mật khẩu mới (tối thiểu 6 ký tự)"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            <input
              type={showPasswords ? 'text' : 'password'}
              autoComplete="new-password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Nhập lại mật khẩu mới"
              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:bg-white focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={passwordLoading}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold rounded-xl disabled:opacity-50"
            >
              {passwordLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{passwordLoading ? 'Đang cập nhật...' : 'Đổi mật khẩu'}</span>
            </button>
          </div>
        </form>

        {/* Footer actions */}
        <div className="px-6 py-4 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between">
          <button
            onClick={() => {
              onLogout();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 text-xs text-rose-600 hover:text-rose-800 font-bold p-1 transition-colors"
          >
            <LogOut className="w-4 h-4" /> Đăng xuất
          </button>

          <button
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-xl"
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
}
