/**
 * ============================================================
 *  paladium-sync.js — Synchronisation automatique Paladium API
 * ============================================================
 *  Récupère les événements à venir depuis l'API officielle
 *  Paladium (https://api.paladium.games/v1/paladium/events/upcoming)
 *  et les insère automatiquement dans la base Nexus.
 *
 *  Variable d'environnement requise :
 *    PALADIUM_API_KEY — Clé API obtenue sur :
 *    https://account.paladium.games/settings/developer/apps
 * ============================================================
 */

const quotatApi = require('./quotat-api');

// Les 5 types que l'on surveille (correspondance Paladium → Nexus)
const WATCHED_TYPES = {
  'KOTH':     'KOTH',
  'BOSS':     'Boss',
  'TOTEM':    'Totem',
  'EGG_HUNT': 'Egg Hunt',
  'EGGHUNT':  'Egg Hunt',
  'END':      'End',
  // Certains noms peuvent légèrement varier selon les saisons
  'koth':     'KOTH',
  'boss':     'Boss',
  'totem':    'Totem',
  'egg_hunt': 'Egg Hunt',
  'egghunt':  'Egg Hunt',
  'end':      'End',
};

const PALADIUM_API_BASE = 'https://api.paladium.games';

/**
 * Appelle l'API Paladium avec la clé API en variable d'env.
 */
async function callPaladiumApi(path, params = {}) {
  const apiKey = process.env.PALADIUM_API_KEY;
  if (!apiKey) {
    throw new Error('Variable d\'environnement PALADIUM_API_KEY manquante.');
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

/**
 * Convertit un timestamp Unix (ms) en { event_date: 'YYYY-MM-DD', event_time: 'HH:MM' }
 * en heure locale (Europe/Paris, UTC+2 en été).
 */
function timestampToLocal(tsMs) {
  const d = new Date(tsMs);
  // Formatage en heure locale (TZ serveur ou Europe/Paris)
  const pad = n => String(n).padStart(2, '0');
  const year  = d.getFullYear();
  const month = pad(d.getMonth() + 1);
  const day   = pad(d.getDate());
  const hours = pad(d.getHours());
  const mins  = pad(d.getMinutes());
  return {
    event_date: `${year}-${month}-${day}`,
    event_time: `${hours}:${mins}`,
  };
}

/**
 * Normalise le nom d'un événement Paladium pour matcher avec WATCHED_TYPES.
 * Exemples : "KOTH", "Boss", "Egg Hunt", "EGG_HUNT"
 */
function normalizeEventName(name) {
  if (!name) return null;
  const upper = name.toUpperCase().replace(/[\s-]/g, '_');
  // Essayons directement
  if (WATCHED_TYPES[name]) return WATCHED_TYPES[name];
  // Essayons la version uppercase/underscored
  if (WATCHED_TYPES[upper]) return WATCHED_TYPES[upper];
  // Essayons avec les espaces remplacés par underscore
  const noSpace = name.replace(/\s/g, '_').toUpperCase();
  if (WATCHED_TYPES[noSpace]) return WATCHED_TYPES[noSpace];
  return null; // Non supporté, on ignore
}

/**
 * Récupère les événements à venir depuis l'API Paladium et
 * les insère dans la base Nexus en évitant les doublons.
 *
 * @returns {{ imported: number, skipped: number, errors: string[] }}
 */
async function syncPaladiumEvents() {
  const result = { imported: 0, skipped: 0, errors: [] };

  let upcomingData;
  try {
    // On récupère les 50 prochains événements (max 100 par page)
    upcomingData = await callPaladiumApi('/v1/paladium/events/upcoming', { limit: 50, offset: 0 });
  } catch (err) {
    result.errors.push(`Erreur API Paladium : ${err.message}`);
    return result;
  }

  const events = upcomingData?.data ?? [];
  if (!Array.isArray(events) || events.length === 0) {
    return result;
  }

  // On récupère les activités déjà en DB pour éviter les doublons
  let existingActivities = [];
  try {
    existingActivities = await quotatApi.getAgenda();
    if (!Array.isArray(existingActivities)) existingActivities = [];
  } catch (err) {
    result.errors.push(`Impossible de récupérer l'agenda existant : ${err.message}`);
    // On continue quand même (risque de doublons réduit si même date+heure+type)
  }

  // Index des activités existantes par clé de déduplication
  const existingKeys = new Set(
    existingActivities.map(a => `${a.type}|${a.event_date}|${a.event_time}`)
  );

  for (const event of events) {
    const nexusType = normalizeEventName(event.name);
    if (!nexusType) {
      // Type non surveillé, on passe
      continue;
    }

    const startTs = event.start; // Unix ms
    if (!startTs) continue;

    const { event_date, event_time } = timestampToLocal(startTs);

    // Déduplication : même type, même date, même heure
    const dedupKey = `${nexusType}|${event_date}|${event_time}`;
    if (existingKeys.has(dedupKey)) {
      result.skipped++;
      continue;
    }

    // Calcul de la durée de l'événement
    let description = '';
    if (event.end && event.start) {
      const durationMin = Math.round((event.end - event.start) / 60000);
      description = durationMin > 0 ? `Durée : ${durationMin} min` : '';
    }
    if (event.servers && event.servers.length > 0) {
      const serverList = event.servers.join(', ');
      description += (description ? ' · ' : '') + `Serveur : ${serverList}`;
    }

    // Titre auto-généré
    const title = nexusType; // ex: "KOTH", "Boss", "End"

    try {
      await quotatApi.createActivity(event_date, event_time, nexusType, title, description, 0);
      existingKeys.add(dedupKey); // on l'ajoute au set pour éviter les doublons dans la boucle
      result.imported++;
    } catch (err) {
      result.errors.push(`${nexusType} ${event_date} ${event_time}: ${err.message}`);
    }
  }

  return result;
}

module.exports = { syncPaladiumEvents };
