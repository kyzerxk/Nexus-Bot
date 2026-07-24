/**
 * ============================================================
 *  paladium-sync.js — Synchronisation & Génération d'événements Paladium
 * ============================================================
 *  Génère automatiquement les événements réguliers selon le planning officiel Paladium :
 *  - 👹 Boss : Tous les jours à 01:00 et 18:00
 *  - 🥚 Egg Hunt : Mardi à 19:00 & Dimanche à 19:00
 *  - 🗿 Totem : Mercredi à 21:00
 *  - 🌌 End : Vendredi à 19:00
 *  - ⚔️ KOTH : Samedi à 21:30
 *
 *  Tente d'abord de récupérer l'API Paladium si disponible,
 *  sinon bascule automatiquement sur le planning officiel.
 * ============================================================
 */

const quotatApi = require('./quotat-api');

const PALADIUM_API_BASE = 'https://api.paladium.games';

const SCHEDULED_EVENTS = [
  // Boss : tous les jours (0..6)
  { type: 'Boss', title: 'Boss', days: [0,1,2,3,4,5,6], time: '01:00', desc: 'Boss en Warzone (01h00)' },
  { type: 'Boss', title: 'Boss', days: [0,1,2,3,4,5,6], time: '18:00', desc: 'Boss en Warzone (18h00)' },

  // Egg Hunt : Mardi (2) & Dimanche (0) à 19h00
  { type: 'Egg Hunt', title: 'Egg Hunt', days: [2, 0], time: '19:00', desc: 'Egg Hunt en serveur Faction (19h00)' },

  // Totem : Mercredi (3) à 21h00
  { type: 'Totem', title: 'Totem', days: [3], time: '21:00', desc: 'Totem via le portail Warzone (21h00)' },

  // End : Vendredi (5) à 19h00
  { type: 'End', title: 'End', days: [5], time: '19:00', desc: 'Événement End dans le monde de l\'End (19h00)' },

  // KOTH : Samedi (6) à 21h30
  { type: 'KOTH', title: 'KOTH', days: [6], time: '21:30', desc: 'KOTH à points via le portail Warzone (21h30)' },
];

/**
 * Tente d'appeler l'API Paladium.
 */
async function callPaladiumApi(path, params = {}) {
  const apiKey = process.env.PALADIUM_API_KEY;
  if (!apiKey) {
    throw new Error('PALADIUM_API_KEY non configurée.');
  }

  const url = new URL(`${PALADIUM_API_BASE}${path}`);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }

  const res = await fetch(url.toString(), {
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`API Paladium ${res.status}: ${body}`);
  }

  return res.json();
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function formatDateISO(dateObj) {
  return `${dateObj.getFullYear()}-${pad(dateObj.getMonth() + 1)}-${pad(dateObj.getDate())}`;
}

/**
 * Synchronise les événements :
 * 1) Essaie d'importer depuis l'API Paladium si PALADIUM_API_KEY est présente.
 * 2) Génère/complète automatiquement les événements pour les N prochains jours selon le planning officiel.
 */
async function syncPaladiumEvents(daysAhead = 14) {
  const result = { imported: 0, skipped: 0, errors: [] };

  // Récupérer les événements déjà enregistrés sur le serveur Nexus
  let existingActivities = [];
  try {
    existingActivities = await quotatApi.getAgenda();
    if (!Array.isArray(existingActivities)) existingActivities = [];
  } catch (err) {
    result.errors.push(`Erreur récupération agenda : ${err.message}`);
  }

  const existingKeys = new Set(
    existingActivities.map(a => `${a.type}|${a.event_date}|${a.event_time}`)
  );

  // 1. Tentative via API Paladium si la clé est présente
  let apiSuccess = false;
  if (process.env.PALADIUM_API_KEY) {
    try {
      const upcomingData = await callPaladiumApi('/v1/paladium/events/upcoming', { limit: 50 });
      const events = upcomingData?.data ?? [];

      for (const ev of events) {
        if (!ev.start) continue;
        const d = new Date(ev.start);
        const event_date = formatDateISO(d);
        const event_time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
        const nexusType = (ev.name || '').trim();

        const dedupKey = `${nexusType}|${event_date}|${event_time}`;
        if (existingKeys.has(dedupKey)) {
          result.skipped++;
          continue;
        }

        await quotatApi.createActivity(event_date, event_time, nexusType, nexusType, 'Importé via API Paladium', 0);
        existingKeys.add(dedupKey);
        result.imported++;
      }
      apiSuccess = true;
    } catch (err) {
      result.errors.push(`API Paladium indisponible (${err.message}). Utilisation du planning officiel.`);
    }
  }

  // 2. Génération automatique basée sur les horaires officiels (Fallback / Planning récurrent)
  const now = new Date();
  for (let i = 0; i < daysAhead; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i);
    const dayOfWeek = d.getDay(); // 0 = Dimanche, 1 = Lundi, ..., 6 = Samedi
    const dateStr = formatDateISO(d);

    for (const item of SCHEDULED_EVENTS) {
      if (item.days.includes(dayOfWeek)) {
        const dedupKey = `${item.type}|${dateStr}|${item.time}`;

        // Ne pas récréer si déjà présent
        if (existingKeys.has(dedupKey)) {
          result.skipped++;
          continue;
        }

        // Si l'événement est aujourd'hui mais son heure est déjà passée de plus de 2 heures, on saute
        const [h, m] = item.time.split(':').map(Number);
        const eventDateObj = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m);
        if (eventDateObj.getTime() < now.getTime() - 2 * 3600 * 1000) {
          continue;
        }

        try {
          await quotatApi.createActivity(dateStr, item.time, item.type, item.title, item.desc, 0);
          existingKeys.add(dedupKey);
          result.imported++;
        } catch (err) {
          result.errors.push(`Erreur création ${item.type} ${dateStr} ${item.time}: ${err.message}`);
        }
      }
    }
  }

  return result;
}

module.exports = { syncPaladiumEvents, SCHEDULED_EVENTS };
