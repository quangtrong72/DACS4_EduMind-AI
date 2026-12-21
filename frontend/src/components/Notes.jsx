import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, FileText, Loader2, Plus, Printer, Save, Search, Trash2, X } from 'lucide-react';
import api from '../services/api';
import { downloadMarkdown, exportMarkdownToPdf } from '../utils/exportUtils';

const emptyNote = { id: null, title: '', content: '', subject_id: '' };

export default function Notes({ subjects = [], showToast }) {
  const [notes, setNotes] = useState([]);
  const [note, setNote] = useState(emptyNote);
  const [searchQuery, setSearchQuery] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const loadNotes = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const response = await api.get('/notes');
      const loadedNotes = response.data?.data || [];
      setNotes(loadedNotes);
      setNote((current) =>
        current.id
          ? loadedNotes.find((item) => item.id === current.id) || emptyNote
          : current
      );
    } catch (requestError) {
      setError(requestError.message || 'Không thể tải ghi chú.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotes();
  }, [loadNotes]);

  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return notes.filter((item) => {
      if (subjectFilter === 'none' && item.subject_id !== null) return false;
      if (subjectFilter && subjectFilter !== 'none' && String(item.subject_id) !== subjectFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (item.title || '').toLowerCase().includes(q) ||
        (item.content || '').toLowerCase().includes(q) ||
        (item.subject_name || '').toLowerCase().includes(q) ||
        (item.subject_code || '').toLowerCase().includes(q)
      );
    });
  }, [notes, searchQuery, subjectFilter]);

  const saveNote = async (event) => {
    event.preventDefault();
    if (!note.title.trim()) {
      setError('Hãy nhập tiêu đề ghi chú.');
      return;
    }
    try {
      setSaving(true);
      setError('');
      const payload = {
        title: note.title.trim(),
        content: note.content,
        subject_id: note.subject_id || null,
      };
      const response = note.id
        ? await api.put(`/notes/${note.id}`, payload)
        : await api.post('/notes', payload);
      const saved = response.data?.data;
      setNotes((current) => [saved, ...current.filter((item) => item.id !== saved.id)]);
      setNote(saved);
      showToast?.(note.id ? 'Đã cập nhật ghi chú.' : 'Đã tạo ghi chú.');
    } catch (requestError) {
      setError(requestError.message || 'Không thể lưu ghi chú.');
    } finally {
      setSaving(false);
    }
  };

  const deleteNote = async () => {
    if (!note.id || !window.confirm(`Xóa ghi chú "${note.title}"?`)) return;
    try {
      setSaving(true);
      await api.delete(`/notes/${note.id}`);
      setNotes((current) => current.filter((item) => item.id !== note.id));
      setNote(emptyNote);
      showToast?.('Đã xóa ghi chú.');
    } catch (requestError) {
      setError(requestError.message || 'Không thể xóa ghi chú.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mx-auto max-w-6xl space-y-6">
      {/* Compact Light Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200/80">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-slate-900">
            Ghi chú cá nhân
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Lưu trữ, tìm kiếm và xuất bản ghi chú kiến thức gắn với từng môn học.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setNote(emptyNote);
            setError('');
          }}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 px-4 py-2 text-sm font-semibold text-white shadow-xs whitespace-nowrap shrink-0 transition-colors"
        >
          <Plus className="h-4 w-4" />
          <span>Ghi chú mới</span>
        </button>
      </header>

      <div className="grid gap-6 lg:grid-cols-[320px_minmax(0,1fr)] items-start">
        <aside className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          {/* Search & Subject Filter */}
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm tiêu đề, nội dung ghi chú..."
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:border-indigo-500"
            >
              <option value="">Tất cả môn học ({notes.length})</option>
              <option value="none">Chưa gắn môn học</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={String(subject.id)}>
                  {subject.code} - {subject.name}
                </option>
              ))}
            </select>
          </div>

          <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500">
            Danh sách ghi chú ({filteredNotes.length} / {notes.length})
          </h2>

          {loading && (
            <div className="flex justify-center p-8">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
            </div>
          )}

          {!loading && filteredNotes.length === 0 && (
            <p className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-xs text-slate-500 text-center">
              {notes.length === 0
                ? 'Chưa có ghi chú nào. Hãy tạo ghi chú đầu tiên!'
                : 'Không tìm thấy ghi chú phù hợp với bộ lọc.'}
            </p>
          )}

          <div className="space-y-2 max-h-[540px] overflow-y-auto pr-0.5">
            {filteredNotes.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setNote(item);
                  setError('');
                }}
                className={`w-full rounded-xl border p-3 text-left transition-colors ${
                  note.id === item.id
                    ? 'border-indigo-300 bg-indigo-50 shadow-xs'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <span className="block truncate text-sm font-semibold text-slate-800">
                  {item.title}
                </span>
                <span className="mt-1 inline-block rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                  {item.subject_code
                    ? `${item.subject_code} · ${item.subject_name}`
                    : item.subject_name || 'Chưa gắn môn học'}
                </span>
                <span className="mt-1.5 block text-[11px] text-slate-400">
                  Cập nhật: {new Date(item.updated_at || item.created_at).toLocaleDateString('vi-VN')}
                </span>
              </button>
            ))}
          </div>
        </aside>

        <form
          onSubmit={saveNote}
          className="space-y-5 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-xs"
        >
          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_240px]">
            <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
              Tiêu đề
              <input
                required
                maxLength={200}
                value={note.title}
                onChange={(event) => setNote({ ...note, title: event.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3.5 py-2.5 text-sm font-medium text-slate-900 normal-case tracking-normal focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                placeholder="Nhập tiêu đề ghi chú..."
              />
            </label>

            <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
              Môn học
              <select
                value={note.subject_id || ''}
                onChange={(event) => setNote({ ...note, subject_id: event.target.value })}
                className="w-full rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2.5 text-sm font-normal text-slate-800 normal-case tracking-normal focus:bg-white focus:outline-none focus:border-indigo-500"
              >
                <option value="">Không gắn môn học</option>
                {subjects.map((subject) => (
                  <option key={subject.id} value={subject.id}>
                    {subject.code} - {subject.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="block space-y-1.5 text-xs font-bold uppercase tracking-wider text-slate-600">
            Nội dung ghi chú
            <textarea
              maxLength={50000}
              rows={15}
              value={note.content || ''}
              onChange={(event) => setNote({ ...note, content: event.target.value })}
              className="w-full resize-y rounded-xl border border-slate-200 bg-slate-50/40 px-4 py-3 text-sm leading-relaxed font-normal text-slate-800 normal-case tracking-normal focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
              placeholder="Ghi lại định nghĩa, công thức hoặc nội dung cần nhớ..."
            />
          </label>

          {error && (
            <p role="alert" className="text-sm text-rose-700">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {note.id && (
                <button
                  type="button"
                  onClick={deleteNote}
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-xl border border-rose-200 px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" /> Xóa
                </button>
              )}
              {(note.title.trim() || (note.content || '').trim()) && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      downloadMarkdown(
                        `GhiChu_${note.title || 'note'}`,
                        `# ${note.title || 'Ghi chú'}\n\n${note.content || ''}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Download className="h-3.5 w-3.5" /> Xuất Markdown
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportMarkdownToPdf(
                        note.title || 'Ghi chú cá nhân',
                        note.content || '',
                        note.subject_name ? `Môn học: ${note.subject_name}` : ''
                      )
                    }
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <Printer className="h-3.5 w-3.5" /> Xuất PDF
                  </button>
                </>
              )}
            </div>
            <button
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {note.id ? 'Lưu thay đổi' : 'Tạo ghi chú'}
            </button>
          </div>
        </form>
      </div>
    </section>
  );
}
