const API_BASE_URL = ['localhost', '127.0.0.1'].includes(window.location.hostname)
  ? 'http://localhost:5018' 
  : ''; // Use relative paths in production to leverage Nginx proxy

export const getAuthToken = () => {
  try {
    const raw = localStorage.getItem('adminUser');
    if (raw) {
      const user = JSON.parse(raw);
      if (user && user.token) return user.token;
    }
  } catch (e) {}
  return '';
};

export const getMediaUrl = (path, extraToken = '') => {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:')) {
    return path;
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  let url = `${API_BASE_URL || ''}${normalizedPath}`;
  const params = [];
  const token = extraToken || getAuthToken();
  if (token) {
    params.push(`token=${encodeURIComponent(token)}`);
  }
  const lower = normalizedPath.toLowerCase();
  if (lower.endsWith('.heic') || lower.endsWith('.heif')) {
    params.push('format=jpeg');
  }
  if (params.length === 0) return url;
  const separator = url.includes('?') ? '&' : '?';
  return `${url}${separator}${params.join('&')}`;
};

export default API_BASE_URL;
