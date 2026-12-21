import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  BookOpen,
  Plus,
  Trash2,
  Search,
  AlertCircle,
  CheckCircle2,
  X,
  Loader2,
  Sparkles,
  GraduationCap,
  Calendar,
  FileText,
  RefreshCw,
  FolderOpen,
  ArrowLeft,
  ChevronRight,
  MessageSquare,
  Award,
  User,
  Calculator,
  Compass,
  CheckSquare,
  BarChart3,
  Lightbulb,
  Shield,
  Pencil,
  Globe
} from 'lucide-react';
import subjectService from './services/subjectService';
import documentService from './services/documentService';
import authService, { resolveAvatarUrl } from './services/authService';
import api from './services/api';

const SUBJECT_ACCENTS = [
  {
    bar: 'bg-indigo-500',
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-100',
    icon: 'text-indigo-600',
  },
  {
    bar: 'bg-sky-500',
    badge: 'bg-sky-50 text-sky-700 border-sky-100',
    icon: 'text-sky-600',
  },
  {
    bar: 'bg-teal-500',
    badge: 'bg-teal-50 text-teal-700 border-teal-100',
    icon: 'text-teal-600',
  },
  {
    bar: 'bg-amber-500',
    badge: 'bg-amber-50 text-amber-700 border-amber-100',
    icon: 'text-amber-600',
  },
];

const getSubjectAccent = (code = '') => {
  const str = String(code || '');
  let hash = 0;
  for (let i = 0; i < str.length; i += 1) {
    hash = (hash * 31 + str.charCodeAt(i)) >>> 0;
  }
  return SUBJECT_ACCENTS[hash % SUBJECT_ACCENTS.length];
};

import DocumentList from './components/DocumentList';
import AIChatWindow from './components/AIChatWindow';
import QuizModule from './components/QuizModule';
import AuthModal from './components/AuthModal';
import ProfileModal from './components/ProfileModal';
import StudyPlanner from './components/StudyPlanner';
import AIProblemSolver from './components/AIProblemSolver';
import Notes from './components/Notes';
import Dashboard from './components/Dashboard';
import AdminLayout from './components/admin/AdminLayout';
import AdminRoute from './components/admin/AdminRoute';
import NotificationBell from './components/NotificationBell';
import PomodoroWidget from './components/PomodoroWidget';
import CommunityLibrary from './components/CommunityLibrary';

export default function App() {
  // Navigation / Main View State
  const [currentView, setCurrentView] = useState(() =>
    window.location.pathname.startsWith('/admin') ? 'admin' : 'subjects'
  ); // 'subjects' | 'planner' | 'solver' | 'dashboard' | 'notes' | 'admin'
  const [activeSubject, setActiveSubject] = useState(null);
  const [activeTab, setActiveTab] = useState('documents'); // 'documents' | 'chat' | 'quiz'
  const [selectedDocId, setSelectedDocId] = useState(null);

  // User Auth State
  const [currentUser, setCurrentUser] = useState(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState('login');
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);

  const openAuthModal = useCallback((mode = 'login') => {
    setAuthModalMode(mode);
    setIsAuthModalOpen(true);
  }, []);

  // Subject List State
  const [subjects, setSubjects] = useState([]);
  const [loadingSubjects, setLoadingSubjects] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [upcomingDeadlineCount, setUpcomingDeadlineCount] = useState(0);

  // Documents State (for active subject)
  const [documents, setDocuments] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(false);

  // Subject Create / Edit Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  // Delete Subject Modal State
  const [deletingId, setDeletingId] = useState(null);
  const [subjectToDelete, setSubjectToDelete] = useState(null);

  // Toast Notification State
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 4000);
  }, []);

  const navigateView = useCallback((view) => {
    setActiveSubject(null);
    setCurrentView(view);
    const targetPath = view === 'admin' ? '/admin' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState(null, '', targetPath);
    }
  }, []);

  // Check saved user on mount & sync popstate
  useEffect(() => {
    const saved = authService.getCurrentUser();
    if (saved) setCurrentUser(saved);

    const handlePopState = () => {
      setActiveSubject(null);
      setCurrentView(window.location.pathname.startsWith('/admin') ? 'admin' : 'subjects');
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // Fetch subjects list from backend
  const fetchSubjects = async () => {
    if (!localStorage.getItem('studyai_token')) {
      setSubjects([]);
      setLoadingSubjects(false);
      return;
    }
    try {
      setLoadingSubjects(true);
      const res = await subjectService.getAll();
      if (res && res.success) {
        setSubjects(res.data || []);
      } else {
        setSubjects(res || []);
      }
    } catch (err) {
      console.error('Lỗi khi tải môn học:', err);
      showToast(err.message || 'Không thể kết nối đến máy chủ Backend.', 'error');
    } finally {
      setLoadingSubjects(false);
    }
  };

  useEffect(() => {
    fetchSubjects();
  }, []);

  // Load upcoming / overdue study plan deadlines count for Home greeting summary
  useEffect(() => {
    if (!currentUser || !localStorage.getItem('studyai_token')) {
      setUpcomingDeadlineCount(0);
      return;
    }
    let cancelled = false;
    api
      .get('/ai/study-plans')
      .then((res) => {
        if (cancelled) return;
        const plans = res.data?.data || [];
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        let dueCount = 0;
        plans.forEach((plan) => {
          const total = plan.total_tasks || 0;
          const completed = Object.values(plan.task_states || {}).filter(Boolean).length;
          if (total > 0 && completed >= total) return;
          if (plan.deadline) {
            const target = new Date(`${String(plan.deadline).slice(0, 10)}T00:00:00`);
            const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);
            if (diffDays <= 3) dueCount += 1;
          }
        });
        setUpcomingDeadlineCount(dueCount);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentUser, currentView]);

  // Fetch documents for the active subject
  const fetchDocuments = useCallback(async (subjectId) => {
    if (!subjectId) return;
    try {
      setLoadingDocs(true);
      const res = await documentService.getBySubject(subjectId);
      if (res && res.success) {
        setDocuments(res.data || []);
        setSubjects((prev) =>
          prev.map((s) =>
            s.id === subjectId ? { ...s, document_count: res.data.length } : s
          )
        );
      }
    } catch (err) {
      console.error('Lỗi khi tải tài liệu:', err);
      showToast(err.message || 'Không thể tải danh sách tài liệu.', 'error');
    } finally {
      setLoadingDocs(false);
    }
  }, [showToast]);

  // When switching active subject
  useEffect(() => {
    if (activeSubject) {
      fetchDocuments(activeSubject.id);
      setActiveTab('documents');
      setSelectedDocId(null);
    }
  }, [activeSubject, fetchDocuments]);

  // Filtered subjects based on search query
  const filteredSubjects = useMemo(() => {
    if (!searchQuery.trim()) return subjects;
    const query = searchQuery.toLowerCase();
    return subjects.filter(
      (s) =>
        s.code.toLowerCase().includes(query) ||
        s.name.toLowerCase().includes(query)
    );
  }, [subjects, searchQuery]);

  // Total documents across all subjects
  const totalAllDocuments = useMemo(() => {
    return subjects.reduce((sum, s) => sum + (s.document_count || 0), 0);
  }, [subjects]);

  // Handle open/close add or edit subject modal
  const handleOpenModal = () => {
    if (!currentUser) {
      openAuthModal('login');
      return;
    }
    setEditingSubject(null);
    setCode('');
    setName('');
    setFormError('');
    setIsModalOpen(true);
  };

  const handleOpenEditModal = (sub) => {
    if (!currentUser) {
      openAuthModal('login');
      return;
    }
    setEditingSubject(sub);
    setCode(sub.code || '');
    setName(sub.name || '');
    setFormError('');
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    if (submitting) return;
    setIsModalOpen(false);
    setEditingSubject(null);
    setFormError('');
  };

  // Create or Update subject submit
  const handleCreateSubject = async (e) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) {
      setFormError('Vui lòng điền đầy đủ Mã môn học và Tên môn học.');
      return;
    }

    try {
      setSubmitting(true);
      setFormError('');
      const payload = {
        code: code.trim().toUpperCase(),
        name: name.trim(),
      };

      if (editingSubject) {
        const res = await subjectService.update(editingSubject.id, payload);
        if (res && res.success) {
          showToast(`Đã cập nhật môn học: ${res.data.name} (${res.data.code})`);
          setSubjects((prev) =>
            prev.map((item) =>
              item.id === editingSubject.id
                ? { ...item, ...res.data, document_count: res.data.document_count ?? item.document_count }
                : item
            )
          );
          if (activeSubject && activeSubject.id === editingSubject.id) {
            setActiveSubject((prev) => ({ ...prev, ...res.data }));
          }
          handleCloseModal();
        }
      } else {
        const res = await subjectService.create(payload);
        if (res && res.success) {
          showToast(`Đã thêm môn học: ${res.data.name} (${res.data.code})`);
          setSubjects((prev) => [res.data, ...prev]);
          handleCloseModal();
        }
      }
    } catch (err) {
      setFormError(
        err.message ||
          (editingSubject
            ? 'Không thể cập nhật môn học. Vui lòng thử lại.'
            : 'Không thể thêm môn học. Vui lòng thử lại.')
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Confirm delete subject
  const confirmDelete = async () => {
    if (!subjectToDelete) return;
    try {
      setDeletingId(subjectToDelete.id);
      await subjectService.delete(subjectToDelete.id);
      setSubjects((prev) => prev.filter((s) => s.id !== subjectToDelete.id));
      if (activeSubject && activeSubject.id === subjectToDelete.id) {
        setActiveSubject(null);
      }
      showToast(`Đã xóa thành công môn học "${subjectToDelete.name}".`);
      setSubjectToDelete(null);
    } catch (err) {
      showToast(err.message || 'Không thể xóa môn học.', 'error');
    } finally {
      setDeletingId(null);
    }
  };

  // Switch to chat tab with specific document
  const handleSelectDocForChat = (docId) => {
    setSelectedDocId(docId);
    setActiveTab('chat');
  };

  // Switch to quiz tab with specific document
  const handleSelectDocForQuiz = (docId) => {
    setSelectedDocId(docId);
    setActiveTab('quiz');
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'Gần đây';
    try {
      const date = new Date(dateString);
      return new Intl.DateTimeFormat('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).format(date);
    } catch {
      return dateString;
    }
  };

  const handleLogout = () => {
    authService.logout();
    setCurrentUser(null);
    setSubjects([]);
    setDocuments([]);
    navigateView('subjects');
    showToast('Đã đăng xuất tài khoản.');
  };

  if (currentView === 'admin') {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col selection:bg-indigo-500 selection:text-white">
        {toast && (
          <div
            className={`fixed top-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-2xl shadow-xl border backdrop-blur-md transition-all duration-300 animate-in fade-in slide-in-from-top-3 ${
              toast.type === 'error'
                ? 'bg-rose-50/95 border-rose-200 text-rose-800'
                : 'bg-emerald-50/95 border-emerald-200 text-emerald-800'
            }`}
          >
            {toast.type === 'error' ? (
              <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0" />
            ) : (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
            )}
            <span className="text-sm font-semibold">{toast.message}</span>
            <button
              onClick={() => setToast(null)}
              className="p-1 hover:bg-black/5 rounded-lg transition-colors ml-2"
            >
              <X className="w-4 h-4 text-slate-500" />
            </button>
          </div>
        )}

        <AdminRoute
          currentUser={currentUser}
          onOpenAdminLogin={() => openAuthModal('admin')}
          onGoHome={() => navigateView('subjects')}
        >
          <AdminLayout
            currentUser={currentUser}
            onExitAdmin={() => navigateView('subjects')}
            showToast={showToast}
          />
        </AdminRoute>

        <AuthModal
          isOpen={isAuthModalOpen}
          initialMode={authModalMode}
          onClose={() => setIsAuthModalOpen(false)}
          onAuthSuccess={(user, options) => {
            setCurrentUser(user);
            fetchSubjects();
            if (options?.isAdminLogin && user?.role === 'admin') {
              navigateView('admin');
            }
          }}
          showToast={showToast}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col selection:bg-indigo-500 selection:text-white">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed top-5 right-5 z-50 flex items-center gap-3 px-4 py-3 rounded-2xl shadow-xl border backdrop-blur-md transition-all duration-300 animate-in fade-in slide-in-from-top-3 ${
            toast.type === 'error'
              ? 'bg-rose-50/95 border-rose-200 text-rose-800'
              : 'bg-emerald-50/95 border-emerald-200 text-emerald-800'
          }`}
        >
          {toast.type === 'error' ? (
            <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
          )}
          <span className="text-sm font-semibold">{toast.message}</span>
          <button
            onClick={() => setToast(null)}
            className="p-1 hover:bg-black/5 rounded-lg transition-colors ml-2"
          >
            <X className="w-4 h-4 text-slate-500" />
          </button>
        </div>
      )}

      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          {/* Logo */}
          <button
            onClick={() => {
              setActiveSubject(null);
              setCurrentView('subjects');
            }}
            className="flex items-center gap-2.5 text-left shrink-0 hover:opacity-90 transition-opacity"
          >
            <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center text-white shadow-xs">
              <GraduationCap className="w-5 h-5" />
            </div>
            <span className="text-base font-extrabold tracking-tight text-slate-900 whitespace-nowrap">
              EduMind <span className="text-indigo-600">AI</span>
            </span>
          </button>

          {/* Main Navigation Tabs (Single-line, never wraps) */}
          <nav className="hidden md:flex items-center p-1 bg-slate-100/90 border border-slate-200/70 rounded-xl gap-0.5 shrink-0">
            <button
              onClick={() => {
                setActiveSubject(null);
                setCurrentView('subjects');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                currentView === 'subjects' && !activeSubject
                  ? 'bg-white text-indigo-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5 shrink-0" />
              <span>Môn học</span>
            </button>

            <button
              onClick={() => {
                setActiveSubject(null);
                setCurrentView('dashboard');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                currentView === 'dashboard'
                  ? 'bg-white text-indigo-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5 shrink-0" />
              <span>Thống kê</span>
            </button>

            <button
              onClick={() => {
                setActiveSubject(null);
                setCurrentView('planner');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                currentView === 'planner'
                  ? 'bg-white text-indigo-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span>Lộ trình</span>
            </button>

            <button
              onClick={() => {
                setActiveSubject(null);
                setCurrentView('solver');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                currentView === 'solver'
                  ? 'bg-white text-indigo-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Lightbulb className="w-3.5 h-3.5 shrink-0" />
              <span>Giải bài AI</span>
            </button>

            <button
              onClick={() => {
                setActiveSubject(null);
                setCurrentView('notes');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                currentView === 'notes'
                  ? 'bg-white text-indigo-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FileText className="w-3.5 h-3.5 shrink-0" />
              <span>Ghi chú</span>
            </button>

            <button
              onClick={() => {
                setActiveSubject(null);
                setCurrentView('library');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                currentView === 'library'
                  ? 'bg-white text-indigo-600 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span>Cộng đồng</span>
            </button>

            {currentUser?.role === 'admin' && (
              <button
                onClick={() => navigateView('admin')}
                title="Trang Quản Trị hệ thống (Admin)"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap text-indigo-700 bg-indigo-50 hover:bg-indigo-100 transition-all"
              >
                <Shield className="w-3.5 h-3.5 shrink-0" />
                <span>Quản trị</span>
              </button>
            )}
          </nav>

          {/* Right Utilities: NotificationBell, Refresh (icon only), User Profile */}
          <div className="flex items-center gap-2 shrink-0">
            <NotificationBell currentUser={currentUser} showToast={showToast} />

            <button
              onClick={() =>
                activeSubject
                  ? fetchDocuments(activeSubject.id)
                  : fetchSubjects()
              }
              disabled={loadingSubjects || loadingDocs}
              title="Làm mới dữ liệu"
              className="p-2 rounded-xl border border-slate-200 bg-white text-slate-600 hover:text-indigo-600 hover:bg-slate-50 transition-colors disabled:opacity-50"
            >
              <RefreshCw
                className={`w-4 h-4 ${
                  loadingSubjects || loadingDocs
                    ? 'animate-spin text-indigo-600'
                    : ''
                }`}
              />
            </button>

            {currentUser ? (
              <button
                onClick={() => setIsProfileModalOpen(true)}
                className="inline-flex items-center gap-2 pl-1.5 pr-3 py-1 bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-900 rounded-xl transition-colors"
              >
                <div className="w-7 h-7 rounded-lg bg-indigo-600 text-white flex items-center justify-center text-xs font-bold overflow-hidden shrink-0">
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
                <span className="text-xs font-semibold text-slate-800 hidden sm:inline whitespace-nowrap max-w-[130px] truncate">
                  {currentUser.name}
                </span>
              </button>
            ) : (
              <button
                onClick={() => openAuthModal('login')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl whitespace-nowrap transition-colors"
              >
                <User className="w-3.5 h-3.5" />
                <span>Đăng nhập</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile secondary navigation (Single-line scrollable) */}
        <div className="flex md:hidden items-center gap-1 px-3 py-2 border-t border-slate-100 bg-white overflow-x-auto no-scrollbar text-xs font-semibold text-slate-600">
          <button
            onClick={() => {
              setActiveSubject(null);
              setCurrentView('subjects');
            }}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap ${currentView === 'subjects' && !activeSubject ? 'bg-indigo-50 text-indigo-600 font-bold' : ''}`}
          >
            Môn học
          </button>
          <button
            onClick={() => {
              setActiveSubject(null);
              setCurrentView('dashboard');
            }}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap ${currentView === 'dashboard' ? 'bg-indigo-50 text-indigo-600 font-bold' : ''}`}
          >
            Thống kê
          </button>
          <button
            onClick={() => {
              setActiveSubject(null);
              setCurrentView('planner');
            }}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap ${currentView === 'planner' ? 'bg-indigo-50 text-indigo-600 font-bold' : ''}`}
          >
            Lộ trình
          </button>
          <button
            onClick={() => {
              setActiveSubject(null);
              setCurrentView('solver');
            }}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap ${currentView === 'solver' ? 'bg-indigo-50 text-indigo-600 font-bold' : ''}`}
          >
            Giải bài AI
          </button>
          <button
            onClick={() => {
              setActiveSubject(null);
              setCurrentView('notes');
            }}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap ${currentView === 'notes' ? 'bg-indigo-50 text-indigo-600 font-bold' : ''}`}
          >
            Ghi chú
          </button>
          <button
            onClick={() => {
              setActiveSubject(null);
              setCurrentView('library');
            }}
            className={`px-3 py-1.5 rounded-lg whitespace-nowrap ${currentView === 'library' ? 'bg-indigo-50 text-indigo-600 font-bold' : ''}`}
          >
            Cộng đồng
          </button>
          {currentUser?.role === 'admin' && (
            <button
              onClick={() => navigateView('admin')}
              className="px-3 py-1.5 rounded-lg whitespace-nowrap text-indigo-700 bg-indigo-50 font-bold"
            >
              Quản trị
            </button>
          )}
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* ================= VIEW 1: SUBJECT DETAIL VIEW ================= */}
        {activeSubject ? (
          <div className="space-y-6 animate-in fade-in duration-200">
            {/* Breadcrumb & Subject Header */}
            <div className="bg-white border border-slate-200/90 rounded-3xl p-6 shadow-xs">
              <button
                onClick={() => setActiveSubject(null)}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-indigo-600 mb-4 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Quay lại danh sách môn học</span>
              </button>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2.5 mb-1.5">
                    <span className="px-3 py-1 rounded-lg text-xs font-bold tracking-wider bg-indigo-600 text-white shadow-xs">
                      {activeSubject.code}
                    </span>
                    <span className="text-xs text-slate-400 font-medium">
                      Tạo ngày {formatDate(activeSubject.created_at)}
                    </span>
                  </div>
                  <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                    {activeSubject.name}
                  </h1>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleOpenEditModal(activeSubject)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border border-slate-200 bg-white text-slate-700 hover:text-indigo-600 hover:border-indigo-200 hover:bg-indigo-50 transition-colors"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Chỉnh sửa</span>
                  </button>
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 text-slate-700">
                    <FileText className="w-4 h-4 text-indigo-600" />
                    <span>{documents.length} tài liệu giáo trình</span>
                  </span>
                </div>
              </div>

              {/* 3 Navigation Tabs */}
              <div className="flex items-center gap-2 mt-6 pt-5 border-t border-slate-100 overflow-x-auto no-scrollbar">
                <button
                  onClick={() => setActiveTab('documents')}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-bold transition-all ${
                    activeTab === 'documents'
                      ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <FileText className="w-4 h-4" />
                  <span>Tài liệu bài giảng</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] ${
                      activeTab === 'documents'
                        ? 'bg-white/20 text-white'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {documents.length}
                  </span>
                </button>

                <button
                  onClick={() => setActiveTab('chat')}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-bold transition-all ${
                    activeTab === 'chat'
                      ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Hỏi đáp Trợ lý AI</span>
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                </button>

                <button
                  onClick={() => setActiveTab('quiz')}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-xs font-bold transition-all ${
                    activeTab === 'quiz'
                      ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/30'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Award className="w-4 h-4" />
                  <span>Ôn tập & Luyện thi</span>
                </button>
              </div>
            </div>

            {/* Tab Contents */}
            <div>
              {activeTab === 'documents' && (
                <DocumentList
                  subject={activeSubject}
                  documents={documents}
                  loading={loadingDocs}
                  onRefresh={() => fetchDocuments(activeSubject.id)}
                  onSelectDocumentForChat={handleSelectDocForChat}
                  onSelectDocumentForQuiz={handleSelectDocForQuiz}
                  showToast={showToast}
                />
              )}

              {activeTab === 'chat' && (
                <AIChatWindow
                  subject={activeSubject}
                  documents={documents}
                  selectedDocId={selectedDocId}
                  onSelectDocId={setSelectedDocId}
                  showToast={showToast}
                />
              )}

              {activeTab === 'quiz' && (
                <QuizModule
                  subject={activeSubject}
                  documents={documents}
                  selectedDocId={selectedDocId}
                  onSelectDocId={setSelectedDocId}
                  showToast={showToast}
                />
              )}
            </div>
          </div>
        ) : currentView === 'planner' ? (
          /* ================= VIEW 2: STUDY PLANNER ================= */
          <StudyPlanner subjects={subjects} showToast={showToast} />
        ) : currentView === 'solver' ? (
          /* ================= VIEW 3: PROBLEM SOLVER & EXPLAINER ================= */
          <AIProblemSolver subjects={subjects} showToast={showToast} />
        ) : currentView === 'dashboard' ? (
          <Dashboard
            showToast={showToast}
            onStartQuiz={() => {
              if (subjects.length > 0) {
                setCurrentView('subjects');
                setActiveSubject(subjects[0]);
                setTimeout(() => setActiveTab('quiz'), 0);
              } else {
                navigateView('subjects');
              }
            }}
          />
        ) : currentView === 'notes' ? (
          <Notes subjects={subjects} showToast={showToast} />
        ) : currentView === 'library' ? (
          <CommunityLibrary
            currentUser={currentUser}
            subjects={subjects}
            onOpenAuth={openAuthModal}
            onSavedToSubject={fetchSubjects}
            showToast={showToast}
          />
        ) : (
          /* ================= VIEW 4: SUBJECTS LIST VIEW ================= */
          <div className="space-y-6">
            {/* Personalized Light Page Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200/80">
              <div>
                <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
                  {currentUser?.name
                    ? `Chào ${currentUser.name.trim().split(/\s+/).slice(-1)[0]}, sẵn sàng ôn thi chưa?`
                    : 'Chào mừng đến với EduMind AI'}
                </h1>
                <p className="mt-1 text-sm text-slate-500">
                  Bạn đang có <strong className="text-slate-700">{subjects.length}</strong> môn học,{' '}
                  <strong className="text-slate-700">{totalAllDocuments}</strong> tài liệu giáo trình
                  {currentUser && (
                    <>
                      {' '}và{' '}
                      <button
                        type="button"
                        onClick={() => setCurrentView('planner')}
                        className={`font-semibold underline decoration-dotted underline-offset-2 ${
                          upcomingDeadlineCount > 0 ? 'text-amber-600 hover:text-amber-700' : 'text-indigo-600 hover:text-indigo-700'
                        }`}
                      >
                        {upcomingDeadlineCount} kế hoạch sắp đến hạn
                      </button>
                    </>
                  )}
                  .
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => setCurrentView('planner')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap transition-colors"
                >
                  <Calendar className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Lập lộ trình</span>
                </button>
                <button
                  onClick={() => setCurrentView('solver')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap transition-colors"
                >
                  <Lightbulb className="w-3.5 h-3.5 text-indigo-600" />
                  <span>Giải bài AI</span>
                </button>
              </div>
            </div>

            {/* Quick Stats Summary Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-lg font-extrabold text-slate-900">{subjects.length}</div>
                  <div className="text-xs text-slate-500 font-medium">Môn học</div>
                </div>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-lg font-extrabold text-slate-900">{totalAllDocuments}</div>
                  <div className="text-xs text-slate-500 font-medium">Tài liệu giáo trình</div>
                </div>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">Quiz & Flashcard</div>
                  <div className="text-xs text-slate-500 font-medium">Ôn thi thông minh</div>
                </div>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-xs flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                  <Calendar className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-bold text-slate-900">Lộ trình AI</div>
                  <div className="text-xs text-slate-500 font-medium">Kế hoạch cá nhân</div>
                </div>
              </div>
            </div>

            {/* Toolbar: Subject Count, Search Box & Add Subject Button */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">Danh sách môn học</h2>
                <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-indigo-50 text-indigo-700 border border-indigo-100">
                  {filteredSubjects.length} / {subjects.length}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                {/* Search Box */}
                <div className="relative w-full sm:w-64">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm kiếm mã hoặc tên môn..."
                    className="w-full pl-10 pr-8 py-2 bg-white border border-slate-200 rounded-xl text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all shadow-xs"
                  />
                  {searchQuery && (
                    <button
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 text-slate-400 hover:text-slate-600 rounded-md"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Add Subject Button (Moved from Header) */}
                <button
                  onClick={handleOpenModal}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white font-semibold rounded-xl shadow-xs transition-all text-sm whitespace-nowrap shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Thêm môn học</span>
                </button>
              </div>
            </div>

            {/* Loading State */}
            {loadingSubjects && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {[1, 2, 3, 4, 5, 6].map((idx) => (
                  <div
                    key={idx}
                    className="bg-white border border-slate-200/80 rounded-2xl p-5 shadow-xs animate-pulse"
                  >
                    <div className="flex items-center justify-between mb-4">
                      <div className="w-20 h-6 bg-slate-200 rounded-lg"></div>
                      <div className="w-8 h-8 bg-slate-200 rounded-lg"></div>
                    </div>
                    <div className="w-3/4 h-5 bg-slate-200 rounded-md mb-3"></div>
                    <div className="w-1/2 h-4 bg-slate-100 rounded-md mb-6"></div>
                    <div className="pt-4 border-t border-slate-100 flex justify-between items-center">
                      <div className="w-20 h-4 bg-slate-200 rounded"></div>
                      <div className="w-24 h-4 bg-slate-200 rounded"></div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Empty State: No subjects created yet */}
            {!loadingSubjects && subjects.length === 0 && (
              <div className="bg-white border border-slate-200 rounded-3xl p-12 text-center max-w-md mx-auto shadow-xs my-8">
                <div className="w-16 h-16 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center mx-auto mb-4 ring-8 ring-indigo-50/50">
                  <FolderOpen className="w-8 h-8" />
                </div>
                <h3 className="text-lg font-bold text-slate-800 mb-1">
                  Chưa có môn học nào
                </h3>
                <p className="text-sm text-slate-500 mb-6">
                  Bắt đầu bằng việc thêm môn học đầu tiên để lưu trữ tài liệu và sử dụng AI local.
                </p>
                <button
                  onClick={handleOpenModal}
                  className="inline-flex items-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-xl shadow-sm hover:shadow transition-all"
                >
                  <Plus className="w-4 h-4" />
                  Thêm môn học ngay
                </button>
              </div>
            )}

            {/* Empty State: Search found nothing */}
            {!loadingSubjects && subjects.length > 0 && filteredSubjects.length === 0 && (
              <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-sm mx-auto shadow-xs my-6">
                <Search className="w-10 h-10 text-slate-300 mx-auto mb-3" />
                <h3 className="text-base font-semibold text-slate-700 mb-1">
                  Không tìm thấy môn học
                </h3>
                <p className="text-xs text-slate-500 mb-4">
                  Không có môn học nào khớp với từ khóa "{searchQuery}".
                </p>
                <button
                  onClick={() => setSearchQuery('')}
                  className="text-xs text-indigo-600 hover:text-indigo-800 font-semibold"
                >
                  Xóa bộ lọc tìm kiếm
                </button>
              </div>
            )}

            {/* Subject Cards Grid */}
            {!loadingSubjects && filteredSubjects.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredSubjects.map((sub) => {
                  const accent = getSubjectAccent(sub.code);
                  return (
                    <div
                      key={sub.id}
                      onClick={() => setActiveSubject(sub)}
                      className="group relative overflow-hidden bg-white border border-slate-200 hover:border-indigo-300 rounded-2xl shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 flex flex-col justify-between cursor-pointer"
                    >
                      {/* Top Color Accent Strip */}
                      <div className={`h-1.5 w-full ${accent.bar}`} />

                      <div className="p-5 flex-1 flex flex-col justify-between">
                        <div>
                          {/* Top: Subject Code & Actions */}
                          <div className="flex items-start justify-between gap-3 mb-3">
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold tracking-wider border ${accent.badge}`}
                            >
                              {sub.code}
                            </span>

                            {/* Edit & Delete action buttons */}
                            <div className="flex items-center gap-1 opacity-75 group-hover:opacity-100 transition-opacity">
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleOpenEditModal(sub);
                                }}
                                title="Chỉnh sửa môn học"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>

                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSubjectToDelete(sub);
                                }}
                                disabled={deletingId === sub.id}
                                title="Xóa môn học"
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                              >
                                {deletingId === sub.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-rose-600" />
                                ) : (
                                  <Trash2 className="w-3.5 h-3.5" />
                                )}
                              </button>
                            </div>
                          </div>

                          {/* Subject Name */}
                          <h3 className="text-base font-bold text-slate-900 group-hover:text-indigo-600 transition-colors line-clamp-2 mb-2">
                            {sub.name}
                          </h3>
                        </div>

                        {/* Footer Info: Document count & CTA */}
                        <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between text-xs">
                          <div className="flex items-center gap-1.5 font-medium text-slate-600">
                            <FileText className={`w-3.5 h-3.5 ${accent.icon}`} />
                            <span>{sub.document_count || 0} tài liệu</span>
                          </div>
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 group-hover:bg-indigo-600 text-slate-700 group-hover:text-white font-semibold transition-colors">
                            <span>Vào học</span>
                            <ChevronRight className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Modal: Thêm Môn Học Mới */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={handleCloseModal}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity"
          />

          <div className="relative w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200/80 overflow-hidden transform transition-all animate-in fade-in zoom-in-95 duration-200">
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center">
                  <BookOpen className="w-4 h-4" />
                </div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingSubject ? 'Chỉnh Sửa Môn Học' : 'Thêm Môn Học Mới'}
                </h3>
              </div>
              <button
                onClick={handleCloseModal}
                disabled={submitting}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body / Form */}
            <form onSubmit={handleCreateSubject} className="p-6">
              {formError && (
                <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Mã môn học <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="VD: INT3306, CS101, MAT1093"
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm font-semibold uppercase placeholder:normal-case placeholder:font-normal placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">
                    Mã định danh duy nhất của học phần.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-1.5">
                    Tên môn học <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="VD: Trí tuệ nhân tạo, Cấu trúc dữ liệu..."
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm placeholder:text-slate-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500 transition-all"
                  />
                </div>
              </div>

              <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  disabled={submitting}
                  className="px-4 py-2 text-sm font-medium text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-xl transition-colors"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2 bg-indigo-600 hover:bg-indigo-700 active:bg-indigo-800 text-white text-sm font-semibold rounded-xl shadow-sm hover:shadow transition-all disabled:opacity-60"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {submitting
                      ? 'Đang lưu...'
                      : editingSubject
                      ? 'Cập nhật môn học'
                      : 'Lưu môn học'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirmation Modal: Xóa Môn Học */}
      {subjectToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !deletingId && setSubjectToDelete(null)}
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs transition-opacity"
          />
          <div className="relative w-full max-w-sm bg-white rounded-3xl shadow-2xl border border-slate-200 p-6 animate-in fade-in zoom-in-95 duration-150">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
              <Trash2 className="w-6 h-6" />
            </div>
            <h3 className="text-base font-bold text-slate-900 mb-1">
              Xác nhận xóa môn học?
            </h3>
            <p className="text-sm text-slate-500 mb-5 leading-relaxed">
              Bạn có chắc chắn muốn xóa môn học{' '}
              <strong className="text-slate-800">"{subjectToDelete.name}"</strong> (
              {subjectToDelete.code})? Tất cả tài liệu liên quan sẽ bị xóa theo.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setSubjectToDelete(null)}
                disabled={deletingId !== null}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-xl transition-colors"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={confirmDelete}
                disabled={deletingId !== null}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold rounded-xl shadow-sm transition-all disabled:opacity-60"
              >
                {deletingId ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Trash2 className="w-4 h-4" />
                )}
                <span>{deletingId ? 'Đang xóa...' : 'Xóa ngay'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Auth Modal (Đăng nhập / Đăng ký / Admin) */}
      <AuthModal
        isOpen={isAuthModalOpen}
        initialMode={authModalMode}
        onClose={() => setIsAuthModalOpen(false)}
        onAuthSuccess={(user, options) => {
          setCurrentUser(user);
          fetchSubjects();
          if (options?.isAdminLogin && user?.role === 'admin') {
            navigateView('admin');
          }
        }}
        showToast={showToast}
      />

      {/* Profile Modal (Hồ sơ sinh viên & Thống kê) */}
      <ProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        user={currentUser}
        onUpdateUser={(updated) => setCurrentUser(updated)}
        onLogout={handleLogout}
        showToast={showToast}
      />

      {/* Đồng hồ tập trung Pomodoro nổi góc phải */}
      <PomodoroWidget showToast={showToast} />

      {/* Footer */}
      <footer className="mt-auto py-6 border-t border-slate-200/80 bg-white text-center text-xs text-slate-400">
        <p>© 2026 EduMind AI • Hệ thống Trợ lý Học tập Thông minh & Tự nghiên cứu dành cho Sinh viên</p>
      </footer>
    </div>
  );
}
