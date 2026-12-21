import React, { useEffect, useState } from 'react';
import {
  X,
  GraduationCap,
  Mail,
  Lock,
  User,
  Building,
  BookOpen,
  Loader2,
  AlertCircle,
  Shield,
  ArrowRight,
  ArrowLeft,
  KeyRound,
  Copy,
  Check,
  CheckCircle2,
} from 'lucide-react';
import authService from '../services/authService';

export default function AuthModal({
  isOpen,
  onClose,
  onAuthSuccess,
  showToast,
  initialMode = 'login',
}) {
  const [authMode, setAuthMode] = useState(initialMode); // 'login' | 'register' | 'admin' | 'forgot'
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  // Form fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [school, setSchool] = useState('');
  const [major, setMajor] = useState('');

  // Forgot / Reset password state
  const [forgotStep, setForgotStep] = useState('request'); // 'request' | 'reset'
  const [resetCode, setResetCode] = useState('');
  const [devResetCode, setDevResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setAuthMode(initialMode);
      setErrorMsg('');
      setInfoMsg('');
      setForgotStep('request');
      setResetCode('');
      setDevResetCode('');
      setNewPassword('');
      setConfirmNewPassword('');
      setCopiedCode(false);
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const isLoginMode = authMode === 'login';
  const isRegisterMode = authMode === 'register';
  const isAdminMode = authMode === 'admin';
  const isForgotMode = authMode === 'forgot';

  const switchMode = (mode) => {
    setAuthMode(mode);
    setErrorMsg('');
    setInfoMsg('');
    if (mode === 'forgot') {
      setForgotStep('request');
      setDevResetCode('');
      setResetCode('');
      setNewPassword('');
      setConfirmNewPassword('');
    }
  };

  const handleCopyDevCode = async () => {
    if (!devResetCode) return;
    try {
      await navigator.clipboard.writeText(devResetCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');

    try {
      setLoading(true);
      if (isForgotMode) {
        if (forgotStep === 'request') {
          const res = await authService.forgotPassword(email);
          if (res?.success) {
            const generated = res.data?.dev_reset_code || '';
            setDevResetCode(generated);
            if (generated) setResetCode(generated);
            setInfoMsg(res.message || 'Đã tạo mã đặt lại mật khẩu (hiệu lực 15 phút).');
            setForgotStep('reset');
          }
        } else {
          if (newPassword !== confirmNewPassword) {
            setErrorMsg('Mật khẩu xác nhận không khớp.');
            return;
          }
          const res = await authService.resetPassword({
            email,
            token: resetCode,
            newPassword,
          });
          if (res?.success) {
            if (showToast) {
              showToast(res.message || 'Đặt lại mật khẩu thành công!', 'success');
            }
            setPassword('');
            setResetCode('');
            setDevResetCode('');
            setNewPassword('');
            setConfirmNewPassword('');
            setAuthMode('login');
            setInfoMsg('Đặt lại mật khẩu thành công! Vui lòng đăng nhập với mật khẩu mới.');
          }
        }
        return;
      }

      if (isRegisterMode) {
        const res = await authService.register({
          name,
          email,
          password,
          school,
          major,
        });
        if (res && res.success) {
          if (showToast) showToast('Đăng ký tài khoản thành công!');
          onAuthSuccess(res.data.user, { isAdminLogin: false });
          onClose();
        }
      } else {
        // Đăng nhập Sinh viên hoặc Admin
        const res = await authService.login({ email, password });
        if (res && res.success) {
          const user = res.data.user;
          if (isAdminMode && user?.role !== 'admin') {
            authService.logout();
            setErrorMsg(
              'Tài khoản này không có quyền Quản trị viên (Admin). Vui lòng đăng nhập ở tab Sinh viên.'
            );
            return;
          }

          if (showToast) {
            showToast(
              isAdminMode
                ? `Chào mừng Quản trị viên ${user.name}!`
                : `Chào mừng quay trở lại, ${user.name}!`
            );
          }
          onAuthSuccess(user, { isAdminLogin: isAdminMode || user?.role === 'admin' });
          onClose();
        }
      }
    } catch (err) {
      setErrorMsg(err.message || 'Thao tác không thành công. Vui lòng thử lại.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        onClick={() => !loading && onClose()}
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs transition-opacity"
      />

      {/* Modal Dialog */}
      <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200/90 overflow-hidden transform transition-all animate-in fade-in zoom-in-95 duration-200">
        {/* Header Branding */}
        <div
          className={`px-6 pt-6 pb-4 border-b border-slate-100 flex items-center justify-between ${
            isAdminMode
              ? 'bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white'
              : 'bg-gradient-to-br from-indigo-50/70 via-white to-sky-50/50'
          }`}
        >
          <div className="flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-2xl text-white flex items-center justify-center shadow-md ${
                isAdminMode
                  ? 'bg-gradient-to-tr from-indigo-500 to-violet-500 shadow-indigo-500/30'
                  : 'bg-gradient-to-tr from-indigo-600 to-sky-500 shadow-indigo-500/20'
              }`}
            >
              {isAdminMode ? (
                <Shield className="w-5 h-5" />
              ) : isForgotMode ? (
                <KeyRound className="w-5 h-5" />
              ) : (
                <GraduationCap className="w-5 h-5" />
              )}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3
                  className={`text-base font-extrabold ${
                    isAdminMode ? 'text-white' : 'text-slate-900'
                  }`}
                >
                  {isAdminMode
                    ? 'Đăng Nhập Quản Trị Viên'
                    : isForgotMode
                    ? 'Khôi Phục Mật Khẩu'
                    : isLoginMode
                    ? 'Đăng Nhập Tài Khoản'
                    : 'Đăng Ký Thành Viên'}
                </h3>
                {isAdminMode && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/25 border border-indigo-400/40 text-indigo-200">
                    Admin
                  </span>
                )}
              </div>
              <p className={`text-xs ${isAdminMode ? 'text-slate-300' : 'text-slate-500'}`}>
                {isAdminMode
                  ? 'Cổng quản trị hệ thống EduMind AI'
                  : isForgotMode
                  ? 'Mã xác nhận có hiệu lực trong 15 phút'
                  : 'Hệ thống Trợ lý Học tập Thông minh EduMind AI'}
              </p>
            </div>
          </div>
          <button
            onClick={() => !loading && onClose()}
            className={`p-1 rounded-xl transition-colors ${
              isAdminMode
                ? 'text-slate-300 hover:text-white hover:bg-white/10'
                : 'text-slate-400 hover:text-slate-600 hover:bg-slate-100'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab switch: Sinh viên | Đăng ký | Admin (ẩn khi đang ở chế độ Quên mật khẩu) */}
        {!isForgotMode && (
          <div className="px-6 pt-4 grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`py-2 px-2 text-xs font-bold rounded-xl transition-all ${
                isLoginMode
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`py-2 px-2 text-xs font-bold rounded-xl transition-all ${
                isRegisterMode
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              Đăng ký mới
            </button>
            <button
              type="button"
              onClick={() => switchMode('admin')}
              className={`py-2 px-2 text-xs font-bold rounded-xl transition-all inline-flex items-center justify-center gap-1 ${
                isAdminMode
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Admin</span>
            </button>
          </div>
        )}

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="p-6 space-y-3.5">
          {isAdminMode && (
            <div className="p-3 rounded-2xl bg-indigo-50 border border-indigo-100 text-indigo-800 text-xs flex items-start gap-2">
              <Shield className="w-4 h-4 text-indigo-600 flex-shrink-0 mt-0.5" />
              <span>
                Đăng nhập bằng tài khoản có quyền <strong>Admin</strong> để truy cập trực tiếp bảng điều khiển quản trị.
              </span>
            </div>
          )}

          {infoMsg && (
            <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {isForgotMode && devResetCode && (
            <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1.5">
              <div className="font-bold flex items-center justify-between">
                <span>Mã đặt lại (Chế độ Local Dev):</span>
                <button
                  type="button"
                  onClick={handleCopyDevCode}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-200/70 hover:bg-amber-200 text-amber-900 font-bold text-[11px]"
                >
                  {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>{copiedCode ? 'Đã sao chép' : 'Sao chép'}</span>
                </button>
              </div>
              <div className="font-mono text-base font-extrabold tracking-widest text-amber-950 bg-white/80 rounded-xl px-3 py-1.5 text-center border border-amber-200">
                {devResetCode}
              </div>
              <p className="text-[11px] text-amber-700">
                Mã có hiệu lực trong 15 phút và chỉ dùng được 1 lần.
              </p>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Trường Họ tên (khi đăng ký) */}
          {isRegisterMode && (
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Họ và tên <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="VD: Nguyễn Văn A"
                  className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                />
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          )}

          {/* Email */}
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">
              Địa chỉ Email <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={isAdminMode ? 'admin@edumind.edu.vn' : 'sinhvien@daihoc.edu.vn'}
                className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
              />
              <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            </div>
          </div>

          {/* Password (ẩn khi đang ở chế độ Quên mật khẩu) */}
          {!isForgotMode && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-slate-700">
                  Mật khẩu <span className="text-rose-500">*</span>
                </label>
                {isLoginMode && (
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
                  >
                    Quên mật khẩu?
                  </button>
                )}
              </div>
              <div className="relative">
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Tối thiểu 6 ký tự"
                  className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                />
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          )}

          {/* Các trường bước 2 của Quên mật khẩu: Mã xác nhận + Mật khẩu mới */}
          {isForgotMode && forgotStep === 'reset' && (
            <>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Mã xác nhận đặt lại mật khẩu <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value.toUpperCase())}
                    placeholder="VD: A1B2C3D4"
                    className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono uppercase tracking-wider placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                  />
                  <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Mật khẩu mới <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                    className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                  />
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Xác nhận mật khẩu mới <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmNewPassword}
                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                    placeholder="Nhập lại mật khẩu mới"
                    className="w-full pl-9 pr-3.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all"
                  />
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>
            </>
          )}

          {/* Trường bổ sung khi đăng ký: Trường học & Chuyên ngành */}
          {isRegisterMode && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Trường đại học
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={school}
                    onChange={(e) => setSchool(e.target.value)}
                    placeholder="VD: ĐH Bách Khoa"
                    className="w-full pl-8 pr-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 transition-all"
                  />
                  <Building className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Chuyên ngành
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={major}
                    onChange={(e) => setMajor(e.target.value)}
                    placeholder="VD: CNTT, Khoa học dữ liệu"
                    className="w-full pl-8 pr-2.5 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 transition-all"
                  />
                  <BookOpen className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                </div>
              </div>
            </div>
          )}

          <div className="pt-2 space-y-2.5">
            <button
              type="submit"
              disabled={loading}
              className={`w-full py-2.5 text-white text-xs font-bold rounded-xl shadow-sm hover:shadow transition-all flex items-center justify-center gap-2 disabled:opacity-60 ${
                isAdminMode
                  ? 'bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700'
                  : 'bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800'
              }`}
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {isAdminMode && !loading && <Shield className="w-3.5 h-3.5" />}
              <span>
                {isAdminMode
                  ? 'Đăng Nhập Quản Trị'
                  : isForgotMode
                  ? forgotStep === 'request'
                    ? 'Tạo Mã Đặt Lại Mật Khẩu'
                    : 'Cập Nhật Mật Khẩu Mới'
                  : isLoginMode
                  ? 'Đăng Nhập Ngay'
                  : 'Tạo Tài Khoản Mới'}
              </span>
            </button>

            {isForgotMode && (
              <div className="flex flex-col items-center gap-1.5 pt-1">
                {forgotStep === 'request' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setForgotStep('reset');
                    }}
                    className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
                  >
                    Đã có mã xác nhận từ Admin? Nhập mã ngay
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMsg('');
                      setForgotStep('request');
                    }}
                    className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 hover:underline"
                  >
                    Yêu cầu gửi lại mã mới
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-slate-800"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Quay lại đăng nhập</span>
                </button>
              </div>
            )}

            {isLoginMode && (
              <button
                type="button"
                onClick={() => switchMode('admin')}
                className="w-full py-1.5 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 flex items-center justify-center gap-1 transition-colors"
              >
                <Shield className="w-3.5 h-3.5" />
                <span>Bạn là Quản trị viên? Chuyển sang đăng nhập Admin</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </form>

        <div className="px-6 py-3 bg-slate-50 border-t border-slate-100 text-center text-[11px] text-slate-400">
          EduMind AI • Bảo mật thông tin & Hỗ trợ tự học sinh viên
        </div>
      </div>
    </div>
  );
}
