import React, { useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Bell,
  ClipboardList,
  FolderKanban,
  Globe,
  Shield,
  Users,
} from 'lucide-react';
import AdminOverview from './AdminOverview';
import AdminUsers from './AdminUsers';
import AdminContent from './AdminContent';
import AdminLibrary from './AdminLibrary';
import AdminNotifications from './AdminNotifications';
import AdminAuditLogs from './AdminAuditLogs';
import { resolveAvatarUrl } from '../../services/authService';

const SIDEBAR_ITEMS = [
  {
    id: 'overview',
    label: 'Thống kê hệ thống',
    shortLabel: 'Thống kê',
    icon: Activity,
  },
  {
    id: 'users',
    label: 'Quản lý Người dùng',
    shortLabel: 'Người dùng',
    icon: Users,
  },
  {
    id: 'content',
    label: 'Quản lý Môn học & Tài liệu',
    shortLabel: 'Môn học & Tài liệu',
    icon: FolderKanban,
  },
  {
    id: 'library',
    label: 'Duyệt Tài liệu Cộng đồng',
    shortLabel: 'Duyệt tài liệu',
    icon: Globe,
  },
  {
    id: 'notifications',
    label: 'Quản lý Thông báo',
    shortLabel: 'Thông báo',
    icon: Bell,
  },
  {
    id: 'audit',
    label: 'Nhật ký quản trị',
    shortLabel: 'Nhật ký',
    icon: ClipboardList,
  },
];

export default function AdminLayout({ currentUser, onExitAdmin, showToast }) {
  const [activeSection, setActiveSection] = useState('overview');

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-72 bg-white border-r border-slate-200/90 shrink-0 sticky top-0 h-screen">
        {/* Brand Header */}
        <div className="p-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-white shadow-md shadow-indigo-500/25">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-lg font-extrabold tracking-tight text-slate-900">
                  EduMind
                </span>
                <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-md bg-indigo-600 text-white">
                  Admin
                </span>
              </div>
              <p className="text-[11px] text-slate-400 font-medium">
                Bảng điều khiển Quản trị
              </p>
            </div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
          <p className="px-3 pb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Danh mục quản lý
          </p>
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl text-sm font-bold transition-all text-left ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Footer User & Back to App */}
        <div className="p-4 border-t border-slate-100 space-y-3 bg-slate-50/50">
          {currentUser && (
            <div className="flex items-center gap-2.5 px-2">
              <div className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center text-xs font-bold shrink-0 overflow-hidden">
                {resolveAvatarUrl(currentUser.avatar) ? (
                  <img
                    src={resolveAvatarUrl(currentUser.avatar)}
                    alt={currentUser.name}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  currentUser.name?.charAt(0).toUpperCase()
                )}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-bold text-slate-900 truncate">
                  {currentUser.name}
                </div>
                <div className="text-[11px] text-slate-500 truncate">{currentUser.email}</div>
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={onExitAdmin}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay lại ứng dụng học tập</span>
          </button>
        </div>
      </aside>

      {/* Mobile Top Bar & Tabs */}
      <div className="lg:hidden sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="flex items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-white">
              <Shield className="w-4 h-4" />
            </div>
            <span className="font-extrabold text-slate-900">EduMind Admin</span>
          </div>

          <button
            type="button"
            onClick={onExitAdmin}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Thoát Admin</span>
          </button>
        </div>

        <div className="flex items-center gap-1 px-3 pb-2.5 overflow-x-auto no-scrollbar">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
                  isActive
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Admin Content */}
      <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto w-full">
        {activeSection === 'overview' && <AdminOverview showToast={showToast} />}
        {activeSection === 'users' && (
          <AdminUsers currentUser={currentUser} showToast={showToast} />
        )}
        {activeSection === 'content' && <AdminContent showToast={showToast} />}
        {activeSection === 'library' && <AdminLibrary showToast={showToast} />}
        {activeSection === 'notifications' && <AdminNotifications showToast={showToast} />}
        {activeSection === 'audit' && <AdminAuditLogs showToast={showToast} />}
      </main>
    </div>
  );
}
