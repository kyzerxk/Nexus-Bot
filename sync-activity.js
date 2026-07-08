// sync-activity.js — Pousse le temps vocal + le nombre de messages (table
// `levels`) vers le site Nexus, pour alimenter le classement Vocal / Messages.
//
// Le site relie les joueurs par leur discord_id (colonne `users.discord_id`),
// donc on envoie directement le user_id Discord tel qu'utilisé dans `levels`.
// On envoie toujours les valeurs CUMULÉES (pas un delta) : le site fait un
// simple UPDATE, pas un incrément, donc pas de risque de double comptage
// même si un sync échoue et est retenté.

const { db } = require('./database');

const API_BASE = process.env.NEXUS_API_URL || 'http://localhost:8080';
const BOT_API_KEY = process.env.BOT_API_KEY;
const CHUNK_SIZE = 200; // évite un body JSON trop gros en une seule requête

async function pushChunk(users) {
  const res = await fetch(`${API_BASE}/api/bot/sync-activity`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-bot-key': BOT_API_KEY },
    body: JSON.stringify({ users }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Erreur API (${res.status})`);
  return data;
}

/**
 * Récupère toutes les lignes de `levels` (tous serveurs confondus, agrégées
 * par user_id au cas où le bot serait présent sur plusieurs serveurs) et les
 * envoie au site par lots.
 */
async function syncActivity() {
  if (!BOT_API_KEY) {
    console.warn('[sync-activity] BOT_API_KEY absente, synchronisation ignorée.');
    return;
  }

  const rows = db.prepare(`
    SELECT user_id AS discord_id, SUM(voice_ms) AS voice_ms, SUM(messages) AS messages
    FROM levels
    GROUP BY user_id
  `).all();

  if (rows.length === 0) return;

  for (let i = 0; i < rows.length; i += CHUNK_SIZE) {
    const chunk = rows.slice(i, i + CHUNK_SIZE);
    try {
      await pushChunk(chunk);
    } catch (err) {
      console.error('[sync-activity] Erreur envoi vers le site :', err.message);
    }
  }
}

module.exports = { syncActivity };
