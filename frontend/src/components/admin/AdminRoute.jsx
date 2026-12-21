import React from 'react';
import { ArrowLeft, Shield } from 'lucide-react';

/**
 * AdminRoute — Bảo vệ tuyến /admin, chỉ cho phép user có role === 'admin' truy cập.
 */
export default function AdminRoute({
  currentUser,
  onOpenAdminLogin,
  onGoHome,
  children,
}) {
  if (currentUser?.role === 'admin') {
    return children;
  }

  return (
    <div className="flex-1 flex items-center justify-center p-6">
      <div className="max-w-md w-full rounded-3xl bg-white border border-slate-200 p-8 text-center shadow-lg">
        <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-4">
          <Shield className="w-7 h-7" />
        </div>
        <h1 className="text-xl font-extrabold text-slate-900">
          Truy cập bị từ chối (403)
        </h1>
        <p className="mt-2 text-sm text-slate-500">
          Bạn cần đăng nhập bằng tài khoản có quyền <strong>Quản trị viên (Admin)</strong> để truy cập khu vực này.
        </p>
        <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
          {onOpenAdminLogin && (
            <button
              type="button"
              onClick={onOpenAdminLogin}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-sm font-bold shadow-sm shadow-indigo-600/30 transition-all"
            >
              <Shield className="w-4 h-4" />
              <span>Đăng nhập Admin</span>
            </button>
          )}
          <button
            type="button"
            onClick={onGoHome}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-bold transition-all"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại</span>
          </button>
        </div>
      </div>
    </div>
  );
}
