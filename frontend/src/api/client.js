const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api';

function getToken() {
  return localStorage.getItem('ort_token');
}

export function setToken(token) {
  if (token) localStorage.setItem('ort_token', token);
  else localStorage.removeItem('ort_token');
}

export function getStoredUser() {
  const raw = localStorage.getItem('ort_user');
  return raw ? JSON.parse(raw) : null;
}

export function setStoredUser(user) {
  if (user) localStorage.setItem('ort_user', JSON.stringify(user));
  else localStorage.removeItem('ort_user');
}

/**
 * Thin fetch wrapper: attaches the JWT, parses JSON, and normalizes
 * errors into a single shape { status, code, message, fields, currentStatus }
 * so components can render backend error messages directly.
 */
async function request(path, { method = 'GET', body, params } = {}) {
  const url = new URL(`${API_BASE_URL}${path}`);
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, value);
      }
    });
  }

  const token = getToken();
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(url.toString(), {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (networkErr) {
    throw { status: 0, code: 'NETWORK_ERROR', message: 'Could not reach the server. Check your connection.' };
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    // No JSON body (e.g. 204) — fine.
  }

  if (!response.ok) {
    const err = payload?.error || {};
    throw {
      status: response.status,
      code: err.code || 'UNKNOWN_ERROR',
      message: err.message || 'Something went wrong.',
      fields: err.fields,
      currentStatus: err.currentStatus,
    };
  }

  return payload;
}

export const api = {
  register: (data) => request('/auth/register', { method: 'POST', body: data }),
  login: (data) => request('/auth/login', { method: 'POST', body: data }),
  listOrders: (params) => request('/orders', { params }),
  createOrder: (data) => request('/orders', { method: 'POST', body: data }),
  updateOrderStatus: (id, status) =>
    request(`/orders/${id}/status`, { method: 'PATCH', body: { status } }),
};
