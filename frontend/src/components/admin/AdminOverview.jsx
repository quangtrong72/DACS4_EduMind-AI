import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Award,
  BookOpen,
  Bot,
  Brain,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  FileText,
  HardDrive,
  Layers,
  MessageSquare,
  RefreshCw,
  Server,
  TrendingUp,
  Users,
  XCircle,
} from 'lucide-react';
import adminService from '../../services/adminService';

const formatDuration = (seconds) => {
  const num = Number(seconds);
  if (!Number.isFinite(num) || num <= 0) return '—';
  const mins = Math.floor(num / 60);
  const secs = Math.round(num % 60);
  return mins > 0 ? `${mins}m ${secs}s (${num.toFixed(1)}s)` : `${num.toFixed(1)}s`;
};

const formatPct = (val) => `${((Number(val) || 0) * 100).toFixed(2)}%`;

const formatDelta = (after, before) => {
  const diff = ((Number(after) || 0) - (Number(before) || 0)) * 100;
  const sign = diff > 0 ? '+' : '';
  return {
    text: `${sign}${diff.toFixed(2)}%`,
    positive: diff > 0,
    neutral: Math.abs(diff) < 0.005,
  };
};

const EVAL_SET_LABELS = {
  project_held_out_test: 'Tập Test Đồ án (Held-out Tiếng Việt)',
  xquad_vi_external_test: 'Tập Đánh giá Ngoài (XQuAD Tiếng Việt)',
};

const formatBytes = (bytes) => {
  const num = Number(bytes) || 0;
  if (num === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(num) / Math.log(k));
  return `${parseFloat((num / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`;
};

export default function AdminOverview({ showToast }) {
  const [data, setData] = useState(null);
  const [aiEval, setAiEval] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadOverview = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [overviewRes, evalRes] = await Promise.all([
        adminService.getOverview(),
        adminService.getAiEvaluation().catch(() => null),
      ]);
      if (!overviewRes?.success || !overviewRes.data) {
        throw new Error('Không thể tải dữ liệu thống kê.');
      }
      setData(overviewRes.data);
      if (evalRes?.success && evalRes.data) {
        setAiEval(evalRes.data);
      }
    } catch (err) {
      const msg = err.message || 'Không thể tải dữ liệu tổng quan.';
      setError(msg);
      if (showToast) showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const summary = data?.summary || {};
  const aiStatus = data?.ai_status || {};
  const pgStatus = data?.postgres_status || data?.system_health?.postgresql || {};
  const weeklyTrend = data?.weekly_trend || [];
  const maxTrend = Math.max(
    1,
    ...weeklyTrend.map(
      (d) => (d.new_users || 0) + (d.new_docs || 0) + (d.quiz_attempts || 0) + (d.chat_count || 0)
    )
  );

  const statCards = [
    {
      label: 'Tổng Người dùng',
      value: (summary.total_users ?? 0).toLocaleString('vi-VN'),
      sub: `${summary.active_users ?? 0} hoạt động • ${summary.blocked_users ?? 0} đã khóa`,
      icon: Users,
      tone: 'bg-indigo-50 text-indigo-600',
    },
    {
      label: 'Tổng dung lượng tài liệu',
      value: `${summary.total_storage_mb ?? 0} MB`,
      sub: `${summary.total_documents ?? 0} tệp • ${summary.total_subjects ?? 0} môn học`,
      icon: HardDrive,
      tone: 'bg-sky-50 text-sky-600',
    },
    {
      label: 'Lượt truy vấn AI',
      value: (summary.total_chats ?? 0).toLocaleString('vi-VN'),
      sub: `${summary.total_notes ?? 0} ghi chú • ${summary.total_study_plans ?? 0} kế hoạch`,
      icon: MessageSquare,
      tone: 'bg-violet-50 text-violet-600',
    },
    {
      label: 'Bài Quiz đã tạo',
      value: (summary.total_quizzes ?? 0).toLocaleString('vi-VN'),
      sub: `${summary.total_quiz_attempts ?? 0} lượt làm trắc nghiệm`,
      icon: Award,
      tone: 'bg-emerald-50 text-emerald-600',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-indigo-600">
            Hệ thống Quản trị
          </p>
          <h1 className="mt-1 text-2xl font-extrabold text-slate-900">
            Tổng quan & Trạng thái AI
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Giám sát số liệu toàn hệ thống EduMind AI và tình trạng kết nối các dịch vụ AI cục bộ.
          </p>
        </div>

        <button
          type="button"
          onClick={loadOverview}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-all disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin text-indigo-600' : ''}`} />
          <span>Làm mới</span>
        </button>
      </div>

      {error && !data && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-700">
          <p className="font-semibold">{error}</p>
          <button
            type="button"
            onClick={loadOverview}
            className="mt-2 text-xs font-bold underline"
          >
            Thử lại
          </button>
        </div>
      )}

      {/* Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map(({ label, value, sub, icon: Icon, tone }) => (
          <article
            key={label}
            className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs hover:shadow-md transition-shadow"
          >
            <div className="flex items-center justify-between">
              <div className={`flex h-11 w-11 items-center justify-center rounded-xl ${tone}`}>
                <Icon className="h-5 w-5" />
              </div>
              {loading && !data && (
                <span className="h-4 w-12 animate-pulse rounded bg-slate-100" />
              )}
            </div>
            <p className="mt-4 text-2xl font-extrabold text-slate-900">
              {loading && !data ? (
                <span className="inline-block h-7 w-16 animate-pulse rounded bg-slate-100" />
              ) : (
                value
              )}
            </p>
            <p className="mt-1 text-sm font-bold text-slate-700">{label}</p>
            <p className="mt-1 text-xs text-slate-500">{sub}</p>
          </article>
        ))}
      </div>

      {/* AI Status + Role Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* AI Service & Ollama Status */}
        <section className="lg:col-span-2 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
                <Bot className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-bold text-slate-900">Trạng thái Dịch vụ AI Cục bộ</h2>
                <p className="text-xs text-slate-500">Ollama LLM & Python AI Service (QA/Embedding/OCR)</p>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                aiStatus.ollama_running || aiStatus.ai_service_ready
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border border-rose-200'
              }`}
            >
              {aiStatus.ollama_running || aiStatus.ai_service_ready ? (
                <>
                  <CheckCircle2 className="h-3.5 w-3.5" /> Đang hoạt động
                </>
              ) : (
                <>
                  <XCircle className="h-3.5 w-3.5" /> Chưa kết nối
                </>
              )}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            {/* PostgreSQL Card */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                  <Database className="h-4 w-4 text-sky-600" />
                  <span>PostgreSQL</span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                    pgStatus.connected
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  {pgStatus.connected ? 'CONNECTED' : 'OFFLINE'}
                </span>
              </div>
              <ul className="text-xs text-slate-600 space-y-1 pt-1">
                <li className="flex items-center justify-between">
                  <span>CSDL:</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {pgStatus.database || 'studyai_db'}
                  </span>
                </li>
                <li className="flex items-center justify-between">
                  <span>Độ trễ:</span>
                  <span className="font-mono font-semibold text-emerald-700">
                    {pgStatus.latency_ms !== undefined ? `${pgStatus.latency_ms} ms` : '—'}
                  </span>
                </li>
              </ul>
            </div>

            {/* Ollama Card */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                  <Server className="h-4 w-4 text-indigo-600" />
                  <span>Ollama Local LLM</span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                    aiStatus.ollama_running
                      ? 'bg-emerald-100 text-emerald-700'
                      : 'bg-rose-100 text-rose-700'
                  }`}
                >
                  {aiStatus.ollama_running ? 'ONLINE' : 'OFFLINE'}
                </span>
              </div>
              <div className="text-xs text-slate-600">
                <span className="font-semibold">Models khả dụng: </span>
                {aiStatus.available_models?.length > 0 ? (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {aiStatus.available_models.map((m) => (
                      <span
                        key={m}
                        className="px-2 py-0.5 rounded-lg bg-white border border-slate-200 font-mono text-[11px] text-indigo-700"
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="text-slate-400 italic">Không có model hoặc Ollama chưa chạy</span>
                )}
              </div>
            </div>

            {/* Python AI Service Card */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
                  <Cpu className="h-4 w-4 text-violet-600" />
                  <span>Python AI Service</span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md text-[11px] font-bold ${
                    aiStatus.ai_service_ready
                      ? 'bg-emerald-100 text-emerald-700'
                      : aiStatus.ai_service_enabled
                      ? 'bg-amber-100 text-amber-700'
                      : 'bg-slate-200 text-slate-600'
                  }`}
                >
                  {aiStatus.ai_service_ready
                    ? 'READY'
                    : aiStatus.ai_service_enabled
                    ? aiStatus.ai_service_status?.toUpperCase() || 'OFFLINE'
                    : 'DISABLED'}
                </span>
              </div>
              <ul className="text-xs text-slate-600 space-y-1 pt-1">
                <li className="flex items-center justify-between">
                  <span>Chế độ trả lời:</span>
                  <span className="font-mono font-semibold text-slate-800">
                    {aiStatus.answer_mode || 'ollama'}
                  </span>
                </li>
                <li className="flex items-center justify-between">
                  <span>QA Checkpoint:</span>
                  <span className={aiStatus.qa_checkpoint_available ? 'text-emerald-600 font-bold' : 'text-slate-400'}>
                    {aiStatus.qa_checkpoint_available ? 'Đã sẵn sàng' : 'Chưa có'}
                  </span>
                </li>
                <li className="flex items-center justify-between">
                  <span>Embedding Model:</span>
                  <span className={aiStatus.embedding_model_loaded ? 'text-emerald-600 font-bold' : 'text-slate-400'}>
                    {aiStatus.embedding_model_loaded ? 'Đã nạp' : 'Chưa nạp'}
                  </span>
                </li>
              </ul>
            </div>
          </div>
        </section>

        {/* User Roles Breakdown */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center gap-2.5 mb-4">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-bold text-slate-900">Phân bố Vai trò</h2>
              <p className="text-xs text-slate-500">Tài khoản theo quyền hạn</p>
            </div>
          </div>

          <div className="space-y-3 mt-4">
            {[
              { key: 'student', label: 'Sinh viên (Student)', color: 'bg-indigo-600', bg: 'bg-indigo-50 text-indigo-700' },
              { key: 'admin', label: 'Quản trị viên (Admin)', color: 'bg-violet-600', bg: 'bg-violet-50 text-violet-700' },
            ].map((item) => {
              const count = summary.roles?.[item.key] ?? 0;
              const pct = summary.total_users ? Math.round((count / summary.total_users) * 100) : 0;
              return (
                <div key={item.key} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-slate-700">{item.label}</span>
                    <span className={`px-2 py-0.5 rounded-md ${item.bg}`}>
                      {count} ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className={`h-full rounded-full ${item.color} transition-all duration-500`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
            <span>Người dùng mới (7 ngày):</span>
            <span className="font-bold text-indigo-600">
              +{summary.new_users_last_7_days ?? 0} tài khoản
            </span>
          </div>
        </section>
      </div>

      {/* 7-Day Activity Chart */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
          <div className="flex items-center gap-2.5">
            <Activity className="h-5 w-5 text-indigo-600" />
            <div>
              <h2 className="font-bold text-slate-900">Hoạt động Hệ thống 7 ngày qua</h2>
              <p className="text-xs text-slate-500">
                Tổng hợp người dùng mới, tài liệu tải lên, lượt hỏi AI và làm bài kiểm tra
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] font-semibold text-slate-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-indigo-500" /> Người dùng mới
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-sky-500" /> Tài liệu
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-xs bg-violet-500" /> Chat AI & Quiz
            </span>
          </div>
        </div>

        {weeklyTrend.length > 0 ? (
          <div className="grid grid-cols-7 items-end gap-2 sm:gap-4 h-44 pt-4">
            {weeklyTrend.map((day) => {
              const total =
                (day.new_users || 0) +
                (day.new_docs || 0) +
                (day.quiz_attempts || 0) +
                (day.chat_count || 0);
              const height = total ? Math.max(12, Math.round((total / maxTrend) * 100)) : 4;
              const dateLabel = new Date(day.date).toLocaleDateString('vi-VN', {
                day: '2-digit',
                month: '2-digit',
              });

              return (
                <div key={day.date} className="flex flex-col items-center gap-2 h-full justify-end group">
                  <div className="text-[11px] font-bold text-slate-600 opacity-80 group-hover:opacity-100">
                    {total}
                  </div>
                  <div className="w-full max-w-[44px] h-28 flex items-end justify-center bg-slate-100/80 rounded-xl p-1">
                    <div
                      className="w-full rounded-lg bg-gradient-to-t from-indigo-600 to-violet-500 transition-all duration-300 group-hover:from-indigo-500 group-hover:to-violet-400"
                      style={{ height: `${height}%` }}
                      title={`Ngày ${dateLabel}: ${day.new_users} user mới, ${day.new_docs} tài liệu, ${day.chat_count} chat, ${day.quiz_attempts} quiz`}
                    />
                  </div>
                  <div className="text-[11px] font-medium text-slate-500">{dateLabel}</div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="py-10 text-center text-sm text-slate-400">
            Chưa có dữ liệu hoạt động trong 7 ngày gần nhất.
          </div>
        )}
      </section>

      {/* Extractive QA Fine-tune Evaluation Section */}
      <section className="rounded-2xl border border-slate-200/90 bg-white p-5 sm:p-6 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-xs">
              <Brain className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-extrabold text-slate-900 text-base">
                Đánh giá mô hình Extractive QA (Fine-tune)
              </h2>
              <p className="text-xs text-slate-500">
                Số liệu đo đạc thực tế từ <span className="font-mono">training_metadata.json</span> và{' '}
                <span className="font-mono">evaluation.json</span>
              </p>
            </div>
          </div>

          <span
            className={`inline-flex items-center gap-1.5 self-start sm:self-auto rounded-full px-3 py-1 text-xs font-bold border ${
              aiEval?.status === 'ready'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : aiEval?.status === 'partial'
                ? 'bg-amber-50 text-amber-700 border-amber-200'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
          >
            {aiEval?.status === 'ready' ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5" /> Đã có kết quả đánh giá
              </>
            ) : aiEval?.status === 'partial' ? (
              <>
                <Clock className="h-3.5 w-3.5" /> Đang thiếu 1 file báo cáo
              </>
            ) : (
              <>
                <XCircle className="h-3.5 w-3.5" /> Chưa huấn luyện checkpoint
              </>
            )}
          </span>
        </div>

        {!aiEval || aiEval.status === 'not_trained' ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-800 space-y-1.5">
            <p className="font-bold">Chưa tìm thấy dữ liệu huấn luyện & đánh giá trong ai_service/checkpoints.</p>
            <p>
              Hãy chạy <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-amber-200">train_qa</code> và{' '}
              <code className="font-mono bg-white px-1.5 py-0.5 rounded border border-amber-200">evaluate_qa --include-xquad --xquad-limit 50</code>{' '}
              trong thư mục <code className="font-mono">StudyAI/ai_service</code> rồi bấm Làm mới.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Training Summary Strip */}
            {aiEval.training_metadata && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Base Model
                  </p>
                  <p className="mt-1 text-xs font-mono font-bold text-indigo-700 break-all">
                    {aiEval.training_metadata.base_model}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-500">
                    {aiEval.training_metadata.training?.device?.toUpperCase() || 'CPU'} • PyTorch{' '}
                    {aiEval.training_metadata.training?.torch_version || '—'}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                    <Layers className="h-3.5 w-3.5 text-sky-600" /> Dữ liệu Train / Eval
                  </p>
                  <p className="mt-1 text-base font-extrabold text-slate-900">
                    {aiEval.training_metadata.dataset_manifest?.total_records ?? 0} mẫu
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Train: <strong>{aiEval.training_metadata.training?.train_examples ?? 0}</strong> · Val:{' '}
                    <strong>{aiEval.training_metadata.training?.validation_examples ?? 0}</strong> · Test:{' '}
                    <strong>{aiEval.training_metadata.training?.test_examples ?? 0}</strong>
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-violet-600" /> Thời gian Train
                  </p>
                  <p className="mt-1 text-base font-extrabold text-slate-900">
                    {formatDuration(aiEval.training_metadata.training?.duration_seconds)}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    {aiEval.training_metadata.training?.epochs ?? 0} epochs • lr{' '}
                    {aiEval.training_metadata.training?.learning_rate}
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                    <TrendingUp className="h-3.5 w-3.5 text-emerald-600" /> Best Checkpoint
                  </p>
                  <p className="mt-1 text-base font-extrabold text-emerald-700">
                    Epoch {aiEval.training_metadata.training?.best_epoch ?? '—'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    Val Loss:{' '}
                    <strong className="font-mono">
                      {Number(aiEval.training_metadata.training?.best_validation_loss || 0).toFixed(4)}
                    </strong>
                  </p>
                </div>
              </div>
            )}

            {/* Base vs Fine-tuned Comparison Cards + Table */}
            {aiEval.evaluation?.results && (
              <div className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  So sánh Trước vs. Sau Fine-tune (Exact Match & Token F1)
                </h3>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {Object.entries(aiEval.evaluation.results).map(([setKey, metrics]) => {
                    const baseEm = metrics?.base?.exact_match ?? 0;
                    const tunedEm = metrics?.fine_tuned?.exact_match ?? 0;
                    const baseF1 = metrics?.base?.token_f1 ?? 0;
                    const tunedF1 = metrics?.fine_tuned?.token_f1 ?? 0;
                    const emDelta = formatDelta(tunedEm, baseEm);
                    const f1Delta = formatDelta(tunedF1, baseF1);
                    const sampleCount = metrics?.fine_tuned?.count ?? metrics?.base?.count ?? 0;

                    return (
                      <div
                        key={setKey}
                        className="rounded-2xl border border-slate-200 bg-slate-50/50 p-4 space-y-4"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="text-sm font-bold text-slate-900">
                            {EVAL_SET_LABELS[setKey] || setKey}
                          </h4>
                          <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-[11px] font-bold text-slate-600">
                            {sampleCount} mẫu
                          </span>
                        </div>

                        {/* Token F1 Comparison */}
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-700">Token F1</span>
                            <span
                              className={`px-2 py-0.5 rounded-md font-bold text-[11px] ${
                                f1Delta.positive
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : f1Delta.neutral
                                  ? 'bg-slate-200 text-slate-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {f1Delta.text}
                            </span>
                          </div>
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 text-[11px]">
                              <span className="w-20 text-slate-500">Base:</span>
                              <div className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-slate-400"
                                  style={{ width: `${Math.round(baseF1 * 100)}%` }}
                                />
                              </div>
                              <span className="w-14 text-right font-mono font-semibold text-slate-600">
                                {formatPct(baseF1)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-[11px]">
                              <span className="w-20 font-semibold text-indigo-700">Fine-tuned:</span>
                              <div className="flex-1 h-2 rounded-full bg-indigo-100 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-violet-600"
                                  style={{ width: `${Math.round(tunedF1 * 100)}%` }}
                                />
                              </div>
                              <span className="w-14 text-right font-mono font-bold text-indigo-700">
                                {formatPct(tunedF1)}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Exact Match Comparison */}
                        <div className="space-y-1.5 pt-2 border-t border-slate-200/70">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-slate-700">Exact Match (EM)</span>
                            <span
                              className={`px-2 py-0.5 rounded-md font-bold text-[11px] ${
                                emDelta.positive
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : emDelta.neutral
                                  ? 'bg-slate-200 text-slate-700'
                                  : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {emDelta.text}
                            </span>
                          </div>
                          <div className="space-y-1">
                            <div className="flex items-center gap-2 text-[11px]">
                              <span className="w-20 text-slate-500">Base:</span>
                              <div className="flex-1 h-2 rounded-full bg-slate-200 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-slate-400"
                                  style={{ width: `${Math.round(baseEm * 100)}%` }}
                                />
                              </div>
                              <span className="w-14 text-right font-mono font-semibold text-slate-600">
                                {formatPct(baseEm)}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 text-[11px]">
                              <span className="w-20 font-semibold text-sky-700">Fine-tuned:</span>
                              <div className="flex-1 h-2 rounded-full bg-sky-100 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-sky-500"
                                  style={{ width: `${Math.round(tunedEm * 100)}%` }}
                                />
                              </div>
                              <span className="w-14 text-right font-mono font-bold text-sky-700">
                                {formatPct(tunedEm)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Epoch Loss History Table */}
            {Array.isArray(aiEval.training_metadata?.epoch_history) &&
              aiEval.training_metadata.epoch_history.length > 0 && (
                <div className="space-y-2.5">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Lịch sử Loss & Validation theo từng Epoch
                  </h3>
                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                          <th className="py-2.5 px-4">Epoch</th>
                          <th className="py-2.5 px-4">Train Loss</th>
                          <th className="py-2.5 px-4">Validation Loss</th>
                          <th className="py-2.5 px-4">Val Exact Match</th>
                          <th className="py-2.5 px-4">Val Token F1</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {aiEval.training_metadata.epoch_history.map((ep) => {
                          const isBest =
                            ep.epoch === aiEval.training_metadata?.training?.best_epoch;
                          return (
                            <tr
                              key={ep.epoch}
                              className={isBest ? 'bg-indigo-50/50 font-semibold' : 'bg-white'}
                            >
                              <td className="py-2.5 px-4 text-slate-900">
                                Epoch {ep.epoch}
                                {isBest && (
                                  <span className="ml-2 px-2 py-0.5 rounded-md bg-indigo-600 text-white text-[10px] font-bold">
                                    Best
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-4 font-mono text-indigo-700">
                                {Number(ep.train_loss).toFixed(4)}
                              </td>
                              <td className="py-2.5 px-4 font-mono text-slate-700">
                                {Number(ep.validation_loss).toFixed(4)}
                              </td>
                              <td className="py-2.5 px-4 font-mono text-slate-700">
                                {formatPct(ep.validation?.exact_match)}
                              </td>
                              <td className="py-2.5 px-4 font-mono font-bold text-emerald-700">
                                {formatPct(ep.validation?.token_f1)}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
          </div>
        )}
      </section>
    </div>
  );
}
