import { api, data } from './client.js';

/** One function per API endpoint. Components never build URLs themselves. */

export const authApi = {
  getMe: () => api.get('/auth/me').then(data),
  register: (body) => api.post('/auth/register', body).then(data),
  login: (body) => api.post('/auth/login', body).then(data),
  logout: () => api.post('/auth/logout'),
  updateProfile: (body) => api.patch('/auth/me', body).then(data),
};

export const groupsApi = {
  list: () => api.get('/groups').then(data),
  get: (groupId) => api.get(`/groups/${groupId}`).then(data),
  create: (body) => api.post('/groups', body).then(data),
  update: (groupId, body) => api.patch(`/groups/${groupId}`, body).then(data),
  remove: (groupId) => api.delete(`/groups/${groupId}`),
  addMember: (groupId, email) => api.post(`/groups/${groupId}/members`, { email }).then(data),
  removeMember: (groupId, userId) => api.delete(`/groups/${groupId}/members/${userId}`),
  balances: (groupId) => api.get(`/groups/${groupId}/balances`).then(data),
};

export const expensesApi = {
  list: (groupId, params) =>
    api
      .get(`/groups/${groupId}/expenses`, { params })
      .then((res) => ({ ...res.data.data, meta: res.data.meta })),
  create: (groupId, body) => api.post(`/groups/${groupId}/expenses`, body).then(data),
  replace: (groupId, expenseId, body) =>
    api.put(`/groups/${groupId}/expenses/${expenseId}`, body).then(data),
  remove: (groupId, expenseId) => api.delete(`/groups/${groupId}/expenses/${expenseId}`),
};

export const settlementsApi = {
  list: (groupId, params) =>
    api
      .get(`/groups/${groupId}/settlements`, { params })
      .then((res) => ({ ...res.data.data, meta: res.data.meta })),
  create: (groupId, body) => api.post(`/groups/${groupId}/settlements`, body).then(data),
  respond: (groupId, settlementId, status) =>
    api.patch(`/groups/${groupId}/settlements/${settlementId}`, { status }).then(data),
  remove: (groupId, settlementId) => api.delete(`/groups/${groupId}/settlements/${settlementId}`),
};

export const dashboardApi = {
  summary: () => api.get('/dashboard/summary').then(data),
};
