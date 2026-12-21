import api from './api';

const BACKEND_ORIGIN = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api').replace(
  /\/api\/?$/,
  ''
);

export const resolveAvatarUrl = (avatar) => {
  if (!avatar || typeof avatar !== 'string') return '';
  const trimmed = avatar.trim();
  if (!trimmed) return '';
  if (/^(https?:\/\/|data:|blob:)/i.test(trimmed)) return trimmed;
  return `${BACKEND_ORIGIN}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
};

export const authService = {
  resolveAvatarUrl,

  /**
   * Đăng ký tài khoản
   */
  async register(data) {
    const response = await api.post('/auth/register', data);
    if (response.data?.data?.token) {
      localStorage.setItem('studyai_token', response.data.data.token);
      localStorage.setItem('studyai_user', JSON.stringify(response.data.data.user));
    }
    return response.data;
  },

  /**
   * Đăng nhập
   */
  async login(data) {
    const response = await api.post('/auth/login', data);
    if (response.data?.data?.token) {
      localStorage.setItem('studyai_token', response.data.data.token);
      localStorage.setItem('studyai_user', JSON.stringify(response.data.data.user));
    }
    return response.data;
  },

  /**
   * Lấy thông tin cá nhân & thống kê
   */
  async getProfile() {
    const response = await api.get('/auth/profile');
    if (response.data?.data) {
      const { stats, ...userFields } = response.data.data;
      if (userFields.id) {
        localStorage.setItem('studyai_user', JSON.stringify(userFields));
      }
    }
    return response.data;
  },

  /**
   * Cập nhật thông tin cá nhân
   */
  async updateProfile(data) {
    const response = await api.put('/auth/profile', data);
    if (response.data?.data) {
      localStorage.setItem('studyai_user', JSON.stringify(response.data.data));
    }
    return response.data;
  },

  /**
   * Tải lên ảnh đại diện (Avatar)
   */
  async uploadAvatar(file) {
    const formData = new FormData();
    formData.append('avatar', file);
    const response = await api.post('/auth/avatar', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
    });
    if (response.data?.data) {
      localStorage.setItem('studyai_user', JSON.stringify(response.data.data));
    }
    return response.data;
  },

  /**
   * Đổi mật khẩu
   */
  async changePassword(data) {
    const response = await api.put('/auth/password', data);
    return response.data;
  },

  /**
   * Quên mật khẩu: yêu cầu tạo mã đặt lại mật khẩu (hiệu lực 15 phút)
   */
  async forgotPassword(email) {
    const response = await api.post('/auth/forgot-password', { email });
    return response.data;
  },

  /**
   * Đặt lại mật khẩu bằng mã xác nhận
   */
  async resetPassword({ email, token, newPassword }) {
    const response = await api.post('/auth/reset-password', { email, token, newPassword });
    return response.data;
  },

  /**
   * Đăng xuất
   */
  logout() {
    localStorage.removeItem('studyai_token');
    localStorage.removeItem('studyai_user');
  },

  /**
   * Lấy user đang lưu trong máy
   */
  getCurrentUser() {
    try {
      const userStr = localStorage.getItem('studyai_user');
      return userStr ? JSON.parse(userStr) : null;
    } catch {
      return null;
    }
  },
};

export default authService;
