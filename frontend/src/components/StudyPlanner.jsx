import React, { useCallback, useEffect, useState } from 'react';
import {
  CalendarDays,
  CheckCircle2,
  Circle,
  Clock,
  ListChecks,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import api from '../services/api';

const initialAiForm = {
  subject_id: '',
  goal: '',
  durationDays: 7,
  hoursPerDay: 2,
  currentLevel: 'Cơ bản',
  deadline: '',
};

const initialManualForm = {
  title: '',
  subject_id: '',
  goal: '',
  deadline: '',
};

const formatDateVi = (dateValue) => {
  if (!dateValue) return '';
  const str = String(dateValue).slice(0, 10);
  const [y, m, d] = str.split('-');
  if (!y || !m || !d) return str;
  return `${d}/${m}/${y}`;
};

const getDeadlineMeta = (dateValue, isDone) => {
  if (!dateValue) return null;
  const str = String(dateValue).slice(0, 10);
  if (isDone) {
    return {
      label: `Hạn: ${formatDateVi(str)}`,
      cls: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    };
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(`${str}T00:00:00`);
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86400000);

  if (diffDays < 0) {
    return {
      label: `Quá hạn (${formatDateVi(str)})`,
      cls: 'bg-rose-50 text-rose-700 border-rose-200',
    };
  }
  if (diffDays === 0) {
    return {
      label: `Hạn hôm nay (${formatDateVi(str)})`,
      cls: 'bg-amber-50 text-amber-700 border-amber-200',
    };
  }
  if (diffDays <= 3) {
    return {
      label: `Còn ${diffDays} ngày (${formatDateVi(str)})`,
      cls: 'bg-amber-50 text-amber-700 border-amber-200',
    };
  }
  return {
    label: `Hạn: ${formatDateVi(str)}`,
    cls: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  };
};

export default function StudyPlanner({ subjects = [], showToast }) {
  const [mode, setMode] = useState('manual'); // 'manual' | 'ai'
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [plans, setPlans] = useState([]);
  const [aiForm, setAiForm] = useState(initialAiForm);
  const [manualForm, setManualForm] = useState(initialManualForm);
  const [draftTasks, setDraftTasks] = useState([{ text: '', deadline: '' }]);

  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [updatingTask, setUpdatingTask] = useState('');
  const [deletingPlan, setDeletingPlan] = useState(null);
  const [newTaskInputs, setNewTaskInputs] = useState({}); // { [planId]: { text: '', deadline: '' } }
  const [addingTaskPlanId, setAddingTaskPlanId] = useState(null);
  const [error, setError] = useState('');

  const loadPlans = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const response = await api.get('/ai/study-plans');
      setPlans(response.data?.data || []);
    } catch (requestError) {
      setError(requestError.message || 'Không thể tải kế hoạch học tập.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPlans();
  }, [loadPlans]);

  const handleCreateAi = async (event) => {
    event.preventDefault();
    const subject = subjects.find((item) => String(item.id) === aiForm.subject_id);
    if (!subject) {
      setError('Hãy chọn một môn học trước khi tạo lộ trình bằng AI.');
      return;
    }
    try {
      setCreating(true);
      setError('');
      await api.post('/ai/study-plan', {
        subject_id: subject.id,
        subjectName: subject.name,
        goal: aiForm.goal,
        durationDays: Number(aiForm.durationDays),
        hoursPerDay: Number(aiForm.hoursPerDay),
        currentLevel: aiForm.currentLevel,
        deadline: aiForm.deadline || null,
      });
      setAiForm(initialAiForm);
      setIsCreateModalOpen(false);
      await loadPlans();
      showToast?.('Đã tạo lộ trình học tập bằng AI.');
    } catch (requestError) {
      setError(requestError.message || 'Không thể tạo kế hoạch học tập.');
    } finally {
      setCreating(false);
    }
  };

  const handleCreateManual = async (event) => {
    event.preventDefault();
    const validTasks = draftTasks
      .map((t) => ({ text: t.text.trim(), deadline: t.deadline || null }))
      .filter((t) => t.text.length > 0);

    if (!manualForm.title.trim()) {
      setError('Vui lòng nhập tên kế hoạch học tập.');
      return;
    }
    if (validTasks.length === 0) {
      setError('Vui lòng nhập ít nhất 1 nhiệm vụ học tập.');
      return;
    }

    try {
      setCreating(true);
      setError('');
      await api.post('/ai/study-plans/manual', {
        title: manualForm.title.trim(),
        subject_id: manualForm.subject_id || null,
        goal: manualForm.goal.trim(),
        deadline: manualForm.deadline || null,
        tasks: validTasks,
      });
      setManualForm(initialManualForm);
      setDraftTasks([{ text: '', deadline: '' }]);
      setIsCreateModalOpen(false);
      await loadPlans();
      showToast?.('Đã tạo danh sách nhiệm vụ học tập!');
    } catch (requestError) {
      setError(requestError.message || 'Không thể tạo kế hoạch học tập.');
    } finally {
      setCreating(false);
    }
  };

  const handleAddTaskToPlan = async (planId) => {
    const input = newTaskInputs[planId] || { text: '', deadline: '' };
    if (!input.text.trim()) return;

    try {
      setAddingTaskPlanId(planId);
      const res = await api.post(`/ai/study-plans/${planId}/tasks`, {
        text: input.text.trim(),
        deadline: input.deadline || null,
        dayIndex: 0,
      });
      if (res.data?.data) {
        setPlans((current) =>
          current.map((item) =>
            item.id === planId
              ? {
                  ...item,
                  plan_schedule: res.data.data.plan_schedule,
                  total_tasks: res.data.data.total_tasks,
                }
              : item
          )
        );
      }
      setNewTaskInputs((prev) => ({ ...prev, [planId]: { text: '', deadline: '' } }));
      showToast?.('Đã thêm nhiệm vụ mới.');
    } catch (requestError) {
      showToast?.(requestError.message || 'Không thể thêm nhiệm vụ.', 'error');
    } finally {
      setAddingTaskPlanId(null);
    }
  };

  const handleUpdateDeadline = async (planId, newDeadline) => {
    try {
      await api.patch(`/ai/study-plans/${planId}/deadline`, {
        deadline: newDeadline || null,
      });
      setPlans((current) =>
        current.map((item) =>
          item.id === planId ? { ...item, deadline: newDeadline || null } : item
        )
      );
      showToast?.('Đã cập nhật hạn hoàn thành.');
    } catch (requestError) {
      showToast?.(requestError.message || 'Không thể cập nhật deadline.', 'error');
    }
  };

  const toggleTask = async (plan, dayIndex, taskIndex, completed) => {
    const key = `${plan.id}:${dayIndex}:${taskIndex}`;
    try {
      setUpdatingTask(key);
      await api.patch(`/ai/study-plans/${plan.id}/tasks/${dayIndex}/${taskIndex}`, {
        completed: !completed,
      });
      setPlans((current) =>
        current.map((item) => {
          if (item.id !== plan.id) return item;
          const states = { ...(item.task_states || {}), [`${dayIndex}-${taskIndex}`]: !completed };
          return {
            ...item,
            task_states: states,
            completed_tasks: Object.values(states).filter(Boolean).length,
          };
        })
      );
    } catch (requestError) {
      showToast?.(requestError.message || 'Không thể cập nhật tiến độ.', 'error');
    } finally {
      setUpdatingTask('');
    }
  };

  const removePlan = async (plan) => {
    if (!window.confirm(`Xóa kế hoạch học tập "${plan.title}"?`)) return;
    try {
      setDeletingPlan(plan.id);
      await api.delete(`/ai/study-plans/${plan.id}`);
      setPlans((current) => current.filter((item) => item.id !== plan.id));
      showToast?.('Đã xóa kế hoạch học tập.');
    } catch (requestError) {
      showToast?.(requestError.message || 'Không thể xóa kế hoạch.', 'error');
    } finally {
      setDeletingPlan(null);
    }
  };

  return (
    <section className="mx-auto max-w-6xl space-y-6">
      {/* Compact Light Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200/80">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Lộ trình học tập
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Theo dõi nhiệm vụ học tập, hạn hoàn thành (deadline) và tick tiến độ mỗi ngày.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setError('');
            setIsCreateModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white shadow-xs whitespace-nowrap shrink-0 transition-colors"
        >
          <Plus className="h-4 w-4" />
          <span>Tạo kế hoạch</span>
        </button>
      </header>

      {/* Plans List (Displayed FIRST so tasks are immediately actionable) */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">
            Lộ trình & Nhiệm vụ của bạn ({plans.length})
          </h2>
        </div>

        {loading ? (
          <div className="flex justify-center p-10">
            <Loader2 className="h-6 w-6 animate-spin text-indigo-600" />
          </div>
        ) : plans.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center space-y-3">
            <CalendarDays className="mx-auto h-10 w-10 text-slate-300" />
            <p className="text-sm font-semibold text-slate-700">Chưa có kế hoạch học tập nào</p>
            <p className="text-xs text-slate-500">
              Bắt đầu bằng cách tạo danh sách nhiệm vụ thủ công hoặc nhờ AI thiết kế lộ trình ôn thi.
            </p>
            <button
              type="button"
              onClick={() => {
                setError('');
                setIsCreateModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-xs font-semibold text-white shadow-xs transition-colors"
            >
              <Plus className="h-4 w-4" />
              <span>Tạo kế hoạch đầu tiên</span>
            </button>
          </div>
        ) : (
          plans.map((plan) => {
            const schedule = plan.plan_schedule || {};
            const states = plan.task_states || {};
            const total = plan.total_tasks || 0;
            const completed = Object.values(states).filter(Boolean).length;
            const allDone = total > 0 && completed >= total;
            const deadlineMeta = getDeadlineMeta(plan.deadline, allDone);
            const quickAdd = newTaskInputs[plan.id] || { text: '', deadline: '' };

            return (
              <article
                key={plan.id}
                className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 p-5">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-slate-900 text-base">{plan.title}</h3>
                      {plan.subject_code && (
                        <span className="rounded-lg bg-indigo-50 px-2.5 py-0.5 text-xs font-bold text-indigo-700 border border-indigo-100">
                          {plan.subject_code}
                        </span>
                      )}
                      {deadlineMeta && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-0.5 text-xs font-semibold ${deadlineMeta.cls}`}
                        >
                          <Clock className="h-3 w-3" />
                          {deadlineMeta.label}
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-slate-500">
                      {plan.target_goal || 'Mục tiêu học tập'}
                      {!schedule.is_manual && plan.duration_days ? ` · ${plan.duration_days} ngày` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={plan.deadline ? String(plan.deadline).slice(0, 10) : ''}
                      onChange={(e) => handleUpdateDeadline(plan.id, e.target.value)}
                      title="Đặt hoặc sửa hạn hoàn thành (Deadline)"
                      className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-600 focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      aria-label="Xóa kế hoạch"
                      onClick={() => removePlan(plan)}
                      disabled={deletingPlan === plan.id}
                      className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                    >
                      {deletingPlan === plan.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Trash2 className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="px-5 pt-4">
                  <div className="mb-2 flex justify-between text-xs font-semibold text-slate-600">
                    <span>Tiến độ hoàn thành</span>
                    <span>
                      {completed}/{total} nhiệm vụ (
                      {total ? Math.round((completed / total) * 100) : 0}%)
                    </span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{ width: `${total ? Math.min(100, (completed / total) * 100) : 0}%` }}
                    />
                  </div>
                </div>

                {/* Days / Task Lists */}
                <div
                  className={`grid gap-4 p-5 ${
                    (schedule.days || []).length > 1 ? 'md:grid-cols-2' : 'grid-cols-1'
                  }`}
                >
                  {(schedule.days || []).map((day, dayIndex) => (
                    <section key={`${plan.id}-${dayIndex}`} className="rounded-xl bg-slate-50 p-4">
                      {!schedule.is_manual && (
                        <h4 className="mb-3 font-semibold text-slate-800">
                          Ngày {day.day || dayIndex + 1}: {day.theme}
                        </h4>
                      )}
                      <ul className="space-y-2.5">
                        {(day.tasks || []).map((task, taskIndex) => {
                          const done = Boolean(states[`${dayIndex}-${taskIndex}`]);
                          const key = `${plan.id}:${dayIndex}:${taskIndex}`;
                          const taskText = typeof task === 'string' ? task : task?.text || '';
                          const taskDeadline = typeof task === 'object' ? task?.deadline : null;
                          const itemDeadlineMeta = getDeadlineMeta(taskDeadline, done);

                          return (
                            <li key={key}>
                              <button
                                type="button"
                                onClick={() => toggleTask(plan, dayIndex, taskIndex, done)}
                                disabled={updatingTask === key}
                                className="flex w-full items-start justify-between gap-2 text-left text-sm text-slate-700 hover:bg-white/80 rounded-lg p-1.5 -m-1.5 transition-colors disabled:opacity-60"
                              >
                                <div className="flex items-start gap-2.5">
                                  {updatingTask === key ? (
                                    <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin text-indigo-600" />
                                  ) : done ? (
                                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                                  ) : (
                                    <Circle className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                                  )}
                                  <span className={done ? 'text-slate-400 line-through' : 'font-medium'}>
                                    {taskText}
                                  </span>
                                </div>

                                {itemDeadlineMeta && (
                                  <span
                                    className={`shrink-0 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${itemDeadlineMeta.cls}`}
                                  >
                                    {itemDeadlineMeta.label}
                                  </span>
                                )}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ))}
                </div>

                {/* Quick Add Task into existing Plan */}
                <div className="border-t border-slate-100 bg-slate-50/50 px-5 py-3 flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={quickAdd.text}
                    onChange={(e) =>
                      setNewTaskInputs((prev) => ({
                        ...prev,
                        [plan.id]: { ...quickAdd, text: e.target.value },
                      }))
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddTaskToPlan(plan.id);
                      }
                    }}
                    placeholder="Thêm nhiệm vụ mới vào kế hoạch này..."
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs focus:outline-none focus:border-indigo-500"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={quickAdd.deadline}
                      onChange={(e) =>
                        setNewTaskInputs((prev) => ({
                          ...prev,
                          [plan.id]: { ...quickAdd, deadline: e.target.value },
                        }))
                      }
                      title="Hạn hoàn thành (tùy chọn)"
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-600 focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      disabled={addingTaskPlanId === plan.id || !quickAdd.text.trim()}
                      onClick={() => handleAddTaskToPlan(plan.id)}
                      className="inline-flex items-center gap-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-40"
                    >
                      {addingTaskPlanId === plan.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Plus className="h-3.5 w-3.5" />
                      )}
                      <span>Thêm</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Modal: Tạo kế hoạch mới (Manual hoặc AI) */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            onClick={() => !creating && setIsCreateModalOpen(false)}
            className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs"
          />
          <div className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-white px-6 py-4">
              <div className="flex items-center gap-3">
                <h2 className="text-base font-bold text-slate-900">Tạo kế hoạch học tập mới</h2>
                <div className="inline-flex rounded-xl bg-slate-100 p-1 gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('manual');
                      setError('');
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                      mode === 'manual'
                        ? 'bg-white text-indigo-600 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <ListChecks className="h-3.5 w-3.5" />
                    <span>Thủ công</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('ai');
                      setError('');
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-all ${
                      mode === 'ai'
                        ? 'bg-white text-indigo-600 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Bằng AI</span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                disabled={creating}
                onClick={() => setIsCreateModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6">

        {mode === 'manual' ? (
          <form onSubmit={handleCreateManual} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="space-y-1 text-sm font-medium text-slate-700">
                Tên kế hoạch học tập <span className="text-rose-500">*</span>
                <input
                  required
                  maxLength={255}
                  value={manualForm.title}
                  onChange={(e) => setManualForm({ ...manualForm, title: e.target.value })}
                  placeholder="VD: Ôn tập Chương 1-3 Cấu trúc dữ liệu"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-indigo-500"
                />
              </label>

              <label className="space-y-1 text-sm font-medium text-slate-700">
                Môn học liên kết
                <select
                  value={manualForm.subject_id}
                  onChange={(e) => setManualForm({ ...manualForm, subject_id: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-indigo-500"
                >
                  <option value="">Không gắn môn học</option>
                  {subjects.map((subject) => (
                    <option key={subject.id} value={subject.id}>
                      {subject.code} - {subject.name}
                    </option>
                  ))}
                </select>
              </label>

              <label className="space-y-1 text-sm font-medium text-slate-700">
                Mục tiêu cần đạt
                <input
                  maxLength={500}
                  value={manualForm.goal}
                  onChange={(e) => setManualForm({ ...manualForm, goal: e.target.value })}
                  placeholder="VD: Hoàn thành bài tập lớn & đạt 8.5+"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-indigo-500"
                />
              </label>

              <label className="space-y-1 text-sm font-medium text-slate-700">
                Hạn hoàn thành (Deadline tổng)
                <input
                  type="date"
                  value={manualForm.deadline}
                  onChange={(e) => setManualForm({ ...manualForm, deadline: e.target.value })}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-indigo-500"
                />
              </label>
            </div>

            {/* Task items builder */}
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-700">
                  Danh sách nhiệm vụ <span className="text-rose-500">*</span>
                </span>
                <button
                  type="button"
                  onClick={() => setDraftTasks((prev) => [...prev, { text: '', deadline: '' }])}
                  className="inline-flex items-center gap-1 text-xs font-bold text-indigo-600 hover:text-indigo-800"
                >
                  <Plus className="h-3.5 w-3.5" /> Thêm dòng nhiệm vụ
                </button>
              </div>

              {draftTasks.map((taskItem, idx) => (
                <div key={idx} className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={taskItem.text}
                    onChange={(e) => {
                      const next = [...draftTasks];
                      next[idx] = { ...next[idx], text: e.target.value };
                      setDraftTasks(next);
                    }}
                    placeholder={`Nhiệm vụ #${idx + 1} (VD: Đọc slide bài giảng chương 1)`}
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:border-indigo-500"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="date"
                      value={taskItem.deadline}
                      onChange={(e) => {
                        const next = [...draftTasks];
                        next[idx] = { ...next[idx], deadline: e.target.value };
                        setDraftTasks(next);
                      }}
                      title="Hạn hoàn thành cho nhiệm vụ này"
                      className="rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-700 focus:outline-none focus:border-indigo-500"
                    />
                    {draftTasks.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setDraftTasks((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        title="Xóa dòng"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {error && (
              <p role="alert" className="text-sm text-rose-700">
                {error}
              </p>
            )}

            <div>
              <button
                type="submit"
                disabled={creating}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                Lưu kế hoạch học tập
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleCreateAi} className="grid gap-4 sm:grid-cols-2">
            <label className="space-y-1 text-sm font-medium text-slate-700">
              Môn học <span className="text-rose-500">*</span>
              <select
                required
                value={aiForm.subject_id}
                onChange={(event) => setAiForm({ ...aiForm, subject_id: event.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              >
                <option value="">Chọn môn học</option>
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.code} - {subject.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-sm font-medium text-slate-700">
              Mục tiêu
              <input
                value={aiForm.goal}
                onChange={(event) => setAiForm({ ...aiForm, goal: event.target.value })}
                maxLength={500}
                placeholder="Ví dụ: Ôn thi cuối kỳ"
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
            </label>

            <label className="space-y-1 text-sm font-medium text-slate-700">
              Thời gian (ngày)
              <input
                type="number"
                min="1"
                max="30"
                value={aiForm.durationDays}
                onChange={(event) => setAiForm({ ...aiForm, durationDays: event.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
            </label>

            <label className="space-y-1 text-sm font-medium text-slate-700">
              Giờ học mỗi ngày
              <input
                type="number"
                min="0.5"
                max="12"
                step="0.5"
                value={aiForm.hoursPerDay}
                onChange={(event) => setAiForm({ ...aiForm, hoursPerDay: event.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
            </label>

            <label className="space-y-1 text-sm font-medium text-slate-700">
              Trình độ hiện tại
              <select
                value={aiForm.currentLevel}
                onChange={(event) => setAiForm({ ...aiForm, currentLevel: event.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              >
                {['Cơ bản', 'Trung bình', 'Khá', 'Nâng cao'].map((level) => (
                  <option key={level}>{level}</option>
                ))}
              </select>
            </label>

            <label className="space-y-1 text-sm font-medium text-slate-700">
              Hạn hoàn thành (Deadline)
              <input
                type="date"
                value={aiForm.deadline}
                onChange={(event) => setAiForm({ ...aiForm, deadline: event.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm"
              />
            </label>

            {error && (
              <p role="alert" className="text-sm text-rose-700 sm:col-span-2">
                {error}
              </p>
            )}

            <div className="sm:col-span-2">
              <button
                disabled={creating || subjects.length === 0}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {creating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Sparkles className="h-4 w-4" />
                )}
                Tạo lộ trình bằng AI
              </button>
              {subjects.length === 0 && (
                <span className="ml-3 text-xs text-slate-500">
                  (Hãy thêm ít nhất 1 môn học để tạo lộ trình bằng AI, hoặc dùng tab Thủ công)
                </span>
              )}
            </div>
          </form>
        )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
