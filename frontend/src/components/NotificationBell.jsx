import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CheckCheck,
  CheckCircle2,
  Info,
  RefreshCw,
  Settings,
} from 'lucide-react';
import notificationService from '../services/notificationService';

const TYPE_STYLES = {
  info: {
    icon: Info,
    cls: 'bg-sky-50 text-sky-600',
  },
  success: {
    icon: CheckCircle2,
    cls: 'bg-emerald-50 text-emerald-600',
  },
  warning: {
    icon: AlertTriangle,
    cls: 'bg-amber-50 text-amber-600',
  },
  system: {
    icon: Settings,
    cls: 'bg-violet-50 text-violet-600',
  },
};

const formatRelativeTime = (dateString) => {
  if (!dateString) return '';
  const date = new Date(dateString);
  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `${diffHours} giờ trước`;
  return date.toLocaleDateString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
};

export default function NotificationBell({ currentUser, showToast }) {
  const [isOpen, setIsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef(null);

  const fetchNotifications = useCallback(async (silent = true) => {
    if (!currentUser || !localStorage.getItem('studyai_token')) {
      setNotifications([]);
      setUnreadCount(0);
      return;
    }

    try {
      if (!silent) setLoading(true);
      const res = await notificationService.getMyNotifications({ limit: 15 });
      if (res?.success && res.data) {
        setNotifications(res.data.notifications || []);
        setUnreadCount(res.data.unread_count ?? 0);
      }
    } catch (err) {
      if (!silent && showToast) {
        showToast(err.message || 'Không thể tải thông báo.', 'error');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [currentUser, showToast]);

  // Load on mount / user change & poll every 60s
  useEffect(() => {
    fetchNotifications(true);
    if (!currentUser) return undefined;
    const interval = setInterval(() => {
      fetchNotifications(true);
    }, 60000);
    return () => clearInterval(interval);
  }, [currentUser, fetchNotifications]);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const handleToggle = () => {
    const nextState = !isOpen;
    setIsOpen(nextState);
    if (nextState) {
      fetchNotifications(false);
    }
  };

  const handleMarkAsRead = async (item) => {
    if (item.is_read) return;
    try {
      await notificationService.markAsRead(item.id);
      setNotifications((prev) =>
        prev.map((n) => (n.id === item.id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch (err) {
      if (showToast) showToast(err.message || 'Không thể đánh dấu đã đọc.', 'error');
    }
  };

  const handleMarkAllAsRead = async () => {
    if (unreadCount === 0) return;
    try {
      await notificationService.markAllAsRead();
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
      if (showToast) showToast('Đã đánh dấu tất cả thông báo là đã đọc.', 'success');
    } catch (err) {
      if (showToast) showToast(err.message || 'Không thể đánh dấu tất cả đã đọc.', 'error');
    }
  };

  if (!currentUser) return null;

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={handleToggle}
        title="Thông báo từ hệ thống"
        className={`relative p-2.5 rounded-xl border transition-all active:scale-95 ${
          isOpen
            ? 'border-indigo-300 bg-indigo-50 text-indigo-600'
            : 'border-slate-200 text-slate-600 hover:text-indigo-600 hover:bg-slate-50 hover:border-slate-300'
        }`}
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-extrabold flex items-center justify-center shadow-xs ring-2 ring-white">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2.5 w-80 sm:w-96 rounded-2xl bg-white border border-slate-200 shadow-2xl z-50 overflow-hidden animate-in fade-in slide-in-from-top-2 duration-150">
          {/* Header */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50/80">
            <div className="flex items-center gap-2">
              <span className="text-sm font-extrabold text-slate-900">Thông báo</span>
              {unreadCount > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-700">
                  {unreadCount} mới
                </span>
              )}
            </div>

            <div className="flex items-center gap-1">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllAsRead}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-indigo-600 hover:bg-indigo-50 transition-colors"
                  title="Đánh dấu tất cả đã đọc"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>Đọc hết</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => fetchNotifications(false)}
                disabled={loading}
                className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-slate-100 transition-colors"
                title="Làm mới thông báo"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-indigo-600' : ''}`} />
              </button>
            </div>
          </div>

          {/* Notification List */}
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {loading && notifications.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                Đang tải thông báo...
              </div>
            ) : notifications.length === 0 ? (
              <div className="py-10 px-4 text-center">
                <Bell className="w-8 h-8 text-slate-200 mx-auto mb-2" />
                <p className="text-xs font-semibold text-slate-500">
                  Hiện chưa có thông báo nào.
                </p>
              </div>
            ) : (
              notifications.map((item) => {
                const style = TYPE_STYLES[item.type] || TYPE_STYLES.info;
                const Icon = style.icon;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleMarkAsRead(item)}
                    className={`w-full text-left px-4 py-3.5 flex items-start gap-3 transition-colors ${
                      item.is_read
                        ? 'bg-white hover:bg-slate-50/80'
                        : 'bg-indigo-50/40 hover:bg-indigo-50/70'
                    }`}
                  >
                    <div className={`p-2 rounded-xl shrink-0 mt-0.5 ${style.cls}`}>
                      <Icon className="w-4 h-4" />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`text-xs leading-snug ${
                            item.is_read
                              ? 'font-semibold text-slate-700'
                              : 'font-extrabold text-slate-900'
                          }`}
                        >
                          {item.title}
                        </p>
                        {!item.is_read && (
                          <span
                            className="w-2 h-2 rounded-full bg-indigo-600 shrink-0 mt-1"
                            title="Chưa đọc"
                          />
                        )}
                      </div>

                      <p className="mt-1 text-xs text-slate-600 line-clamp-3 leading-relaxed">
                        {item.content || item.message}
                      </p>

                      <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-400 font-medium">
                        <span>{formatRelativeTime(item.created_at)}</span>
                        {!item.is_read && (
                          <span className="text-indigo-600 font-semibold">
                            Nhấn để đánh dấu đã đọc
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
