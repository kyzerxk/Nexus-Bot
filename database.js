/**
 * ============================================================
 *  NEXUS BOT — Couche base de données (SQLite / better-sqlite3)
 * ============================================================
 *  Remplace les fichiers JSON (quotats.json, absences.json, etc.)
 *  par une vraie base relationnelle locale, sans serveur à gérer.
 *
 *  Pourquoi better-sqlite3 plutôt que MongoDB/Postgres ?
 *  - Synchrone : pas de "await" partout, code plus simple et sûr
 *    (pas de race condition sur des read-modify-write comme
 *    on en avait avec fs.readFileSync/writeFileSync).
 *  - Fichier unique, zéro dépendance externe à héberger.
 *  - Largement suffisant en perf pour un bot mono/multi-serveur
 *    de cette taille (dizaines de milliers de lignes, aucun souci).
 *
 *  Installation : npm install better-sqlite3
 * ============================================================
 */

const path = require('path');
const Database = require('better-sqlite3');

// Sur Railway : montez un volume sur /data et ajoutez DB_PATH=/data/nexus.db
// en variable d'environnement pour que les données persistent entre les déploiements.
// En local, la DB reste dans le dossier du bot.
const fs = require('fs');
const DATA_DIR = fs.existsSync('/data') ? '/data' : __dirname;
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'nexus.db');
const db = new Database(DB_PATH);

// WAL = meilleure tolérance aux écritures concurrentes (plusieurs
// commandes qui touchent la DB en même temps sans se bloquer).
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  -- Configuration par serveur : remplace tous les *-config.json
  -- et les IDs codés en dur dans le code (CHANNEL_ALERTES_ID, etc.)
  CREATE TABLE IF NOT EXISTS guild_config (
    guild_id            TEXT PRIMARY KEY,
    mod_log_channel_id  TEXT,
    welcome_channel_id  TEXT,
    leave_channel_id    TEXT,
    mute_role_id        TEXT,
    level_up_channel_id TEXT,
    autorole_channel_id TEXT,
    raid_alert_channel_id TEXT,
    currency_name       TEXT DEFAULT 'Paladiums',
    currency_emoji      TEXT DEFAULT '💰',
    activity_channel_id TEXT
  );

  -- Avertissements de modération (remplace insulte-warnings.json
  -- et le /admin warn qui n'enregistrait rien nulle part)
  CREATE TABLE IF NOT EXISTS warnings (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id      TEXT NOT NULL,
    user_id       TEXT NOT NULL,
    moderator_id  TEXT NOT NULL,
    reason        TEXT NOT NULL,
    created_at    INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_warnings_guild_user ON warnings(guild_id, user_id);

  -- Logs de modération centralisés (kick, ban, mute, warn, clear...)
  CREATE TABLE IF NOT EXISTS mod_logs (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id      TEXT NOT NULL,
    action        TEXT NOT NULL,
    user_id       TEXT,
    moderator_id  TEXT NOT NULL,
    reason        TEXT,
    created_at    INTEGER NOT NULL
  );

  -- XP / niveaux (texte + vocal fusionnés)
  CREATE TABLE IF NOT EXISTS levels (
    guild_id        TEXT NOT NULL,
    user_id         TEXT NOT NULL,
    xp              INTEGER NOT NULL DEFAULT 0,
    level           INTEGER NOT NULL DEFAULT 0,
    messages        INTEGER NOT NULL DEFAULT 0,
    voice_ms        INTEGER NOT NULL DEFAULT 0,
    last_message_at INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );

  -- Rôles débloqués à certains niveaux (configurable via /niveau role)
  CREATE TABLE IF NOT EXISTS level_roles (
    guild_id TEXT NOT NULL,
    level    INTEGER NOT NULL,
    role_id  TEXT NOT NULL,
    PRIMARY KEY (guild_id, level)
  );

  -- Lien grade du site (Apprenti, Membre, ..., Staff) ↔ rôle Discord.
  -- Configurable via /grade-role set. Sert dans les deux sens :
  --  - site → Discord : le bot applique le bon rôle selon le grade du site
  --  - Discord → site : si un staff change ce rôle à la main sur Discord,
  --    le grade est remonté sur le site
  CREATE TABLE IF NOT EXISTS grade_roles (
    guild_id TEXT NOT NULL,
    grade    TEXT NOT NULL,
    role_id  TEXT NOT NULL,
    PRIMARY KEY (guild_id, grade)
  );

  -- Économie serveur
  CREATE TABLE IF NOT EXISTS economy (
    guild_id    TEXT NOT NULL,
    user_id     TEXT NOT NULL,
    balance     INTEGER NOT NULL DEFAULT 0,
    last_daily  INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (guild_id, user_id)
  );

  -- Panneaux d'auto-rôles
  CREATE TABLE IF NOT EXISTS autoroles (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    guild_id          TEXT NOT NULL,
    panel_message_id  TEXT NOT NULL,
    role_id           TEXT NOT NULL,
    label             TEXT NOT NULL,
    emoji             TEXT
  );

  -- Historique des arrivées (pour la détection anti-raid)
  CREATE TABLE IF NOT EXISTS join_events (
    guild_id  TEXT NOT NULL,
    user_id   TEXT NOT NULL,
    joined_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_join_events_guild_time ON join_events(guild_id, joined_at);
`);

try {
  db.exec('ALTER TABLE guild_config ADD COLUMN activity_channel_id TEXT;');
} catch (e) {
  // Ignorer si la colonne existe déjà
}

try {
  db.exec('ALTER TABLE guild_config ADD COLUMN agenda_announce_channel_id TEXT;');
} catch (e) {
  // Ignorer si la colonne existe déjà
}

/**
 * Récupère la config d'un serveur, en la créant si elle n'existe pas.
 * Évite le pattern "if (!config[guildId]) config[guildId] = {}" qu'on
 * retrouve dans chaque fichier *.json actuel.
 */
function getGuildConfig(guildId) {
  let row = db.prepare('SELECT * FROM guild_config WHERE guild_id = ?').get(guildId);
  if (!row) {
    db.prepare('INSERT INTO guild_config (guild_id) VALUES (?)').run(guildId);
    row = db.prepare('SELECT * FROM guild_config WHERE guild_id = ?').get(guildId);
  }
  return row;
}

/**
 * Met à jour un ou plusieurs champs de config pour un serveur.
 * Usage : setGuildConfig(guildId, { mod_log_channel_id: '123' });
 */
function setGuildConfig(guildId, fields) {
  getGuildConfig(guildId); // garantit que la ligne existe
  const keys = Object.keys(fields);
  if (keys.length === 0) return;

  const setClause = keys.map(k => `${k} = ?`).join(', ');
  const values = keys.map(k => fields[k]);
  db.prepare(`UPDATE guild_config SET ${setClause} WHERE guild_id = ?`).run(...values, guildId);
}

/**
 * Seed des grade_roles depuis la variable d'environnement GRADE_ROLES_SEED.
 *
 * Format JSON attendu :
 * [
 *   { "guild_id": "123", "grade": "Apprenti", "role_id": "456" },
 *   { "guild_id": "123", "grade": "Membre",   "role_id": "789" }
 * ]
 *
 * Sur Railway : ajoutez GRADE_ROLES_SEED=<JSON> dans les variables d'env.
 * Ces valeurs sont insérées au démarrage avec ON CONFLICT DO UPDATE,
 * donc elles ne rasent pas les associations déjà présentes en base
 * (configurées via /grade-role set) — elles servent juste de filet de sécurité.
 */
if (process.env.GRADE_ROLES_SEED) {
  try {
    const entries = JSON.parse(process.env.GRADE_ROLES_SEED);
    const stmt = db.prepare(`
      INSERT INTO grade_roles (guild_id, grade, role_id) VALUES (?, ?, ?)
      ON CONFLICT(guild_id, grade) DO UPDATE SET role_id = excluded.role_id
    `);
    const insertMany = db.transaction((rows) => {
      for (const r of rows) {
        if (r.guild_id && r.grade && r.role_id) {
          stmt.run(r.guild_id, r.grade, r.role_id);
        }
      }
    });
    insertMany(entries);
    console.log(`[DB] Seed grade_roles : ${entries.length} entrée(s) chargée(s) depuis GRADE_ROLES_SEED.`);
  } catch (e) {
    console.error('[DB] Erreur parsing GRADE_ROLES_SEED :', e.message);
  }
}

module.exports = { db, getGuildConfig, setGuildConfig };
