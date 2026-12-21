import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Award,
  BookOpen,
  Calendar,
  FileText,
  MessageSquare,
  RefreshCw,
  StickyNote,
} from 'lucide-react';
import dashboardService from '../services/dashboardService';

const metricCards = [
  { key: 'subject_count', label: 'Môn học', icon: BookOpen, tone: 'indigo' },
  { key: 'document_count', label: 'Tài liệu', icon: FileText, tone: 'sky' },
  { key: 'note_count', label: 'Ghi chú', icon: StickyNote, tone: 'amber' },
  { key: 'chat_count', label: 'Lượt hỏi đáp AI', icon: MessageSquare, tone: 'violet' },
  { key: 'quiz_attempt_count', label: 'Lần làm Quiz', icon: Award, tone: 'emerald' },
];

const toneClasses = {
  indigo: 'bg-indigo-50 text-indigo-600',
  sky: 'bg-sky-50 text-sky-600',
  amber: 'bg-amber-50 text-amber-600',
  violet: 'bg-violet-50 text-violet-600',
  emerald: 'bg-emerald-50 text-emerald-600',
};

export default function Dashboard({ showToast, onStartQuiz }) {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadStats = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const response = await dashboardService.getStats();
      if (!response?.success || !response.data) {
        throw new Error('Máy chủ không trả về số liệu tổng quan hợp lệ.');
      }
      setStats(response.data);
    } catch (loadError) {
      setError(loadError.message || 'Không thể tải số liệu tổng quan.');
      if (showToast) showToast(loadError.message || 'Không thể tải số liệu tổng quan.', 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadStats();
  }, [loadStats]);

  const weeklyActivity = stats?.weekly_activity || [];
  const maxActivity = Math.max(1, ...weeklyActivity.map((day) => day.study_count + day.quiz_count));
  const taskPercent = stats?.total_task_count
    ? Math.min(100, Math.round((stats.completed_task_count / stats.total_task_count) * 100))
    : 0;

  return (
    <section className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-indigo-600">TỔNG QUAN HỌC TẬP</p>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900">Dashboard tiến độ</h1>
          <p className="mt-1 text-sm text-slate-500">
            Số liệu được tổng hợp trực tiếp từ môn học, tài liệu, ghi chú, kế hoạch và lịch sử làm Quiz của bạn.
          </p>
        </div>
        <button
          type="button"
          onClick={loadStats}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          Làm mới
        </button>
      </div>

      {error && !stats && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">
          <p>{error}</p>
          <button type="button" onClick={loadStats} className="mt-3 font-bold underline">
            Thử lại
          </button>
        </div>
      )}

      {/* 5 Metric Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {metricCards.map(({ key, label, icon: Icon, tone }) => (
          <article key={key} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:p-5">
            <div className={`flex h-10 w-10 items-center justify-center rounded-xl ${toneClasses[tone]}`}>
              <Icon className="h-5 w-5" />
            </div>
            <p className="mt-4 text-2xl font-extrabold text-slate-900">
              {loading && !stats ? (
                <span className="inline-block h-7 w-12 animate-pulse rounded bg-slate-100" />
              ) : (
                stats?.[key] ?? 0
              )}
            </p>
            <p className="mt-1 text-xs font-medium text-slate-500 sm:text-sm">{label}</p>
          </article>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-3">
        {/* Weekly Activity */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-2">
          <div className="flex items-center gap-2">
            <Activity className="h-5 w-5 text-indigo-600" />
            <h2 className="font-bold text-slate-900">Hoạt động 7 ngày gần nhất</h2>
          </div>
          {weeklyActivity.length ? (
            <div className="mt-6 grid grid-cols-7 items-end gap-3 sm:gap-5 border-b border-slate-100 pb-3">
              {weeklyActivity.map((day) => {
                const count = day.study_count + day.quiz_count;
                const height = count > 0 ? Math.max(14, (count / maxActivity) * 100) : 0;
                const dayLabel = new Intl.DateTimeFormat('vi-VN', { weekday: 'short' }).format(
                  new Date(day.date)
                );
                const fullDate = new Intl.DateTimeFormat('vi-VN', {
                  day: '2-digit',
                  month: '2-digit',
                }).format(new Date(day.date));

                return (
                  <div key={day.date} className="group relative flex min-w-0 flex-col items-center gap-2">
                    {/* Hover Tooltip */}
                    <div className="pointer-events-none absolute -top-11 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-medium text-white opacity-0 shadow-md transition-opacity group-hover:opacity-100">
                      {fullDate}: {day.study_count} học · {day.quiz_count} Quiz
                    </div>

                    <span
                      className={`text-[11px] font-semibold ${
                        count > 0 ? 'text-indigo-600' : 'text-slate-300'
                      }`}
                    >
                      {count}
                    </span>

                    <div className="flex h-32 w-full max-w-[44px] items-end justify-center">
                      {count > 0 ? (
                        <div
                          className="w-full rounded-t-lg bg-indigo-600 group-hover:bg-indigo-700 transition-all duration-200"
                          style={{ height: `${height}%` }}
                        />
                      ) : (
                        <div className="h-[2px] w-full rounded-full bg-slate-200" />
                      )}
                    </div>

                    <span className="text-[11px] font-medium text-slate-500">{dayLabel}</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="mt-6 rounded-xl bg-slate-50 p-4 text-sm text-slate-500">
              Chưa có hoạt động để thống kê.
            </p>
          )}
          <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-indigo-500" />
              Hoạt động học, ghi chú, hỏi đáp AI & luyện tập
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5" />
              Kế hoạch học tập: {stats?.plan_count ?? 0}
            </span>
          </div>
        </section>

        {/* Study Plan Progress + Quiz Score History */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-bold text-slate-900">Tiến độ & Kết quả Quiz</h2>
          <div className="mt-5 space-y-4">
            <div>
              <div className="flex justify-between text-sm">
                <span className="text-slate-500">Nhiệm vụ kế hoạch hoàn thành</span>
                <strong className="text-slate-800">
                  {stats?.completed_task_count ?? 0}/{stats?.total_task_count ?? 0} ({taskPercent}%)
                </strong>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${taskPercent}%` }}
                />
              </div>
            </div>

            <div className="rounded-xl border border-indigo-100 bg-indigo-50/70 p-4 flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-indigo-700">Điểm Quiz trung bình</p>
                <p className="mt-1 text-3xl font-extrabold text-indigo-900">
                  {stats?.average_quiz_percentage ?? 0}%
                </p>
              </div>
              {onStartQuiz && (
                <button
                  type="button"
                  onClick={onStartQuiz}
                  className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-3 py-2 text-xs font-semibold text-white shadow-xs whitespace-nowrap transition-colors"
                >
                  <span>Luyện lại ngay</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Lịch sử điểm số các bài Quiz
              </p>
              {stats?.recent_quizzes?.length ? (
                <ul className="mt-2.5 space-y-2.5 max-h-56 overflow-y-auto pr-1">
                  {stats.recent_quizzes.map((quiz) => (
                    <li
                      key={quiz.id}
                      className="flex items-start justify-between gap-2 rounded-xl bg-slate-50 p-2.5 text-xs"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-slate-800">
                          {quiz.document_name}
                        </span>
                        <span className="block text-[11px] text-slate-500 truncate">
                          {quiz.subject_code ? `${quiz.subject_code} · ` : ''}
                          {quiz.subject_name}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {new Date(quiz.created_at).toLocaleDateString('vi-VN')}
                        </span>
                      </span>
                      <div className="shrink-0 text-right">
                        <strong className="block text-indigo-700">{quiz.percentage}%</strong>
                        <span className="text-[10px] font-semibold text-slate-500">
                          {quiz.score}/{quiz.total} câu
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-slate-400">Chưa có lượt làm Quiz nào.</p>
              )}
            </div>
          </div>
        </section>
      </div>
    </section>
  );
}
