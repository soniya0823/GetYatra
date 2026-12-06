import axios from 'axios';

const API = axios.create({
  baseURL: 'http://localhost:5000/api',
  withCredentials: true
});

function getStoredUser() {
  const raw = localStorage.getItem('user') || sessionStorage.getItem('user');
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function getToken() {
  const direct =
    localStorage.getItem('token') ||
    localStorage.getItem('accessToken') ||
    sessionStorage.getItem('token');
  if (direct) {
    return String(direct).replace(/^Bearer\s+/i, '').trim();
  }
  const user = getStoredUser();
  const nested = user?.token || user?.accessToken || '';
  return nested ? String(nested).replace(/^Bearer\s+/i, '').trim() : '';
}

function getUserId() {
  const direct =
    localStorage.getItem('userId') ||
    localStorage.getItem('user-id') ||
    sessionStorage.getItem('userId');
  if (direct) return String(direct).trim();
  const user = getStoredUser();
  const uid = user?.id || user?._id || '';
  return uid ? String(uid).trim() : '';
}

API.interceptors.request.use(
  (config) => {
    config.headers = config.headers || {};
    const token = getToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    const userId = getUserId();
    if (userId) {
      config.headers['user-id'] = userId;
    }
    if (config.data instanceof FormData) {
      delete config.headers['Content-Type'];
    }
    return config;
  },
  (error) => Promise.reject(error)
);

API.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.config?.url?.includes('availability')) {
      console.error('[AVAILABILITY ERROR]', {
        url: error.config?.url,
        status: error.response?.status,
        data: error.response?.data,
        message: error.message
      });
    }
    if (error.response?.status === 401) {
      console.warn(
        '[API 401]',
        error.config?.url,
        '-',
        error.response?.data?.message || 'Invalid session credentials.'
      );
    }
    return Promise.reject(error);
  }
);

export default API;