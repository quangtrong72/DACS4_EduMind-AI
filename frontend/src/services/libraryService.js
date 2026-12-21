import api from './api';

const API_BASE = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api').replace(/\/+$/, '');

const libraryService = {
  getPublicResources: async (params = {}) => {
    const res = await api.get('/library', { params });
    return res.data;
  },

  getMyResources: async () => {
    const res = await api.get('/library/mine');
    return res.data;
  },

  uploadResource: async ({ title, description, category, subject_name, academic_year, semester, file }) => {
    const formData = new FormData();
    formData.append('title', title);
    formData.append('description', description || '');
    formData.append('category', category || 'study_material');
    formData.append('subject_name', subject_name);
    if (academic_year) formData.append('academic_year', academic_year);
    if (semester) formData.append('semester', semester);
    formData.append('file', file);

    const res = await api.post('/library', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 180000,
    });
    return res.data;
  },

  downloadFile: async (id, fileName) => {
    const token = localStorage.getItem('studyai_token');
    const headers = token ? { Authorization: `Bearer ${token}` } : {};
    const response = await fetch(`${API_BASE}/library/${id}/download`, { headers });
    if (!response.ok) {
      let msg = 'Không thể tải tệp xuống.';
      try {
        const errJson = await response.json();
        if (errJson?.message) msg = errJson.message;
      } catch {}
      throw new Error(msg);
    }
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName || `tai-lieu-${id}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  },

  saveToSubject: async (id, subjectId) => {
    const res = await api.post(`/library/${id}/save-to-subject`, { subject_id: subjectId });
    return res.data;
  },

  summarize: async (id) => {
    const res = await api.post(`/library/${id}/summarize`, {}, { timeout: 300000 });
    return res.data;
  },

  deleteResource: async (id) => {
    const res = await api.delete(`/library/${id}`);
    return res.data;
  },
};

export default libraryService;
