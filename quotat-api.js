// quotat-api.js — Pont entre les commandes /quotat du bot et l'API du site

const API_BASE = process.env.NEXUS_API_URL || 'http://localhost:8080';
const BOT_API_KEY = process.env.BOT_API_KEY;

async function callApi(method, path, body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', 'x-bot-key': BOT_API_KEY },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.error || `Erreur API (${res.status})`;
    const err = new Error(msg);
    err.apiError = msg; // message lisible
    throw err;
  }
  return data;
}

module.exports = {
  createQuota: (week_number, week_start, week_end, items) =>
    callApi('POST', '/api/bot/quota/create', { week_number, week_start, week_end, items }),
  addItem: (resource_name, quantity) =>
    callApi('POST', '/api/bot/quota/add-item', { resource_name, quantity }),
  removeItem: (resource_name) =>
    callApi('DELETE', '/api/bot/quota/remove-item', { resource_name }),
  deleteActive: () =>
    callApi('DELETE', '/api/bot/quota/active'),
  claim: (discord_id) =>
    callApi('POST', '/api/bot/quota/claim', { discord_id }),
  listClaims: () =>
    callApi('GET', '/api/bot/quota/claims'),
  validate: (discord_id) =>
    callApi('POST', '/api/bot/quota/validate', { discord_id }),
  getActive: () =>
    callApi('GET', '/api/bot/quota/active'),
  getProfile: (discord_id) =>
    callApi('GET', `/api/bot/profile/${discord_id}`),
  getLeaderboard: () =>
    callApi('GET', '/api/bot/leaderboard'),
  signupActivity: (activityId, discordId) =>
    callApi('POST', `/api/bot/activities/${activityId}/signup`, { discord_id: discordId }),
  toggleSignupActivity: (activityId, discordId) =>
    callApi('POST', `/api/bot/activities/${activityId}/toggle-signup`, { discord_id: discordId }),
  getAgenda: () =>
    callApi('GET', '/api/bot/agenda'),
  getAnnouncePendingActivities: () =>
    callApi('GET', '/api/bot/activities/announce-pending'),
  createActivity: (event_date, event_time, type, title, description, reward_pp) =>
    callApi('POST', '/api/bot/activities', { event_date, event_time, type, title, description, reward_pp }),
  updateActivity: (id, event_date, event_time, type, title, description, reward_pp) =>
    callApi('PUT', `/api/bot/activities/${id}`, { event_date, event_time, type, title, description, reward_pp }),
  deleteActivity: (id) =>
    callApi('DELETE', `/api/bot/activities/${id}`),
  markNotified: (id, discord_message_id, discord_channel_id) =>
    callApi('POST', '/api/bot/activities/mark-notified', { id, discord_message_id, discord_channel_id }),
  markAgendaAnnounced: (id) =>
    callApi('POST', '/api/bot/agenda/mark-announced', { id }),
  markAgendaReminded: (id) =>
    callApi('POST', '/api/bot/agenda/mark-reminded', { id }),
  resetAgendaFlags: () =>
    callApi('POST', '/api/bot/agenda/reset-flags', {}),
};