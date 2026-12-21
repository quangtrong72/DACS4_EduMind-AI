import api from './api';

const adminService = {
  // 1. Thống kê tổng quan & Trạng thái hệ thống
  getOverview: async () => {
    const response = await api.get('/admin/stats');
    return response.data;
  },

  getAiHealth: async () => {
    const response = await api.get('/admin/ai-health');
    return response.data;
  },

  getAiEvaluation: async () => {
    const response = await api.get('/admin/ai-evaluation');
    return response.data;
  },

  // 2. Quản lý Người dùng
  getUsers: async (params = {}) => {
    const response = await api.get('/admin/users', { params });
    return response.data;
  },

  getUserDetail: async (id) => {
    const response = await api.get(`/admin/users/${id}`);
    return response.data;
  },

  updateUserRole: async (id, role) => {
    const response = await api.put(`/admin/users/${id}/role`, { role });
    return response.data;
  },

  updateUserStatus: async (id, status) => {
    const response = await api.put(`/admin/users/${id}/status`, { status });
    return response.data;
  },

  deleteUser: async (id) => {
    const response = await api.delete(`/admin/users/${id}`);
    return response.data;
  },

  issueResetCode: async (id) => {
    const response = await api.post(`/admin/users/${id}/reset-code`);
    return response.data;
  },

  // 3. Quản lý Môn học & Tài liệu toàn hệ thống (/content, /subjects, /documents)
  getContent: async (params = {}) => {
    const response = await api.get('/admin/content', { params });
    return response.data;
  },

  getSubjects: async (params = {}) => {
    const response = await api.get('/admin/subjects', { params });
    return response.data;
  },

  deleteSubject: async (id) => {
    const response = await api.delete(`/admin/subjects/${id}`);
    return response.data;
  },

  getDocuments: async (params = {}) => {
    const response = await api.get('/admin/documents', { params });
    return response.data;
  },

  deleteDocument: async (id) => {
    const response = await api.delete(`/admin/documents/${id}`);
    return response.data;
  },

  // 4. CRUD Thông báo
  getNotifications: async (params = {}) => {
    const response = await api.get('/admin/notifications', { params });
    return response.data;
  },

  createNotification: async (payload) => {
    const response = await api.post('/admin/notifications', payload);
    return response.data;
  },

  updateNotification: async (id, payload) => {
    const response = await api.put(`/admin/notifications/${id}`, payload);
    return response.data;
  },

  deleteNotification: async (id) => {
    const response = await api.delete(`/admin/notifications/${id}`);
    return response.data;
  },

  // 5. Nhật ký quản trị (Audit Logs)
  getAuditLogs: async (params = {}) => {
    const response = await api.get('/admin/audit-logs', { params });
    return response.data;
  },

  // 6. Kiểm duyệt Tài liệu Cộng đồng
  getLibraryResources: async (params = {}) => {
    const response = await api.get('/admin/library', { params });
    return response.data;
  },

  getLibraryResourceDetail: async (id) => {
    const response = await api.get(`/admin/library/${id}`);
    return response.data;
  },

  reviewLibraryResource: async (id, payload) => {
    const response = await api.patch(`/admin/library/${id}/review`, payload);
    return response.data;
  },

  deleteLibraryResource: async (id) => {
    const response = await api.delete(`/admin/library/${id}`);
    return response.data;
  },
};

export default adminService;
