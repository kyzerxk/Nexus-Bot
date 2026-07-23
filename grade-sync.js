// grade-sync.js — Relie les grades du site Nexus aux rôles Discord.
//
// Deux sens de synchronisation :
//  1. Site → Discord (périodique, toutes les 5 min) : lit le grade de chaque
//     joueur lié sur le site, et applique le rôle Discord correspondant
//     (retire les autres rôles de grade si besoin pour n'en garder qu'un).
//  2. Discord → Site (réactif, sur changement de rôle) : si un staff
//     ajoute/retire à la main un rôle relié à un grade, le grade est
//     remonté sur le site pour rester cohérent.
//
// Les deux sens utilisent la même table `grade_roles` (guild_id, grade,
// role_id), configurable via /grade-role set.

const { db } = require('./database');
const { GRADES } = require('./grade-role');

const API_BASE = process.env.NEXUS_API_URL || 'http://localhost:8080';
const BOT_API_KEY = process.env.BOT_API_KEY;

function getGradeRoleMap(guildId) {
  const rows = db.prepare('SELECT grade, role_id FROM grade_roles WHERE guild_id = ?').all(guildId);
  return new Map(rows.map(r => [r.grade, r.role_id]));
}

/**
 * Site ⇄ Discord : Lit d'abord le rôle de grade Discord le plus élevé
 * possédé par chaque joueur lié et le synchronise vers le site (source de vérité).
 * Si aucun rôle de grade n'est possédé sur Discord, on applique le rôle correspondant
 * à son grade du site.
 */
async function syncRolesFromSite(client) {
  if (!BOT_API_KEY) {
    console.warn('[grade-sync] BOT_API_KEY absente, synchronisation ignorée.');
    return;
  }

  let players;
  try {
    const res = await fetch(`${API_BASE}/api/bot/grades`, {
      headers: { 'x-bot-key': BOT_API_KEY },
    });
    if (!res.ok) throw new Error(`Erreur API (${res.status})`);
    players = await res.json();
  } catch (err) {
    console.error('[grade-sync] Erreur récupération grades site :', err.message);
    return;
  }

  for (const guild of client.guilds.cache.values()) {
    const roleMap = getGradeRoleMap(guild.id);
    if (roleMap.size === 0) continue; // rien de configuré sur ce serveur

    const mappedRoleIds = new Set(roleMap.values());

    for (const player of players) {
      if (!player.discord_id) continue;

      const member = guild.members.cache.get(String(player.discord_id))
        || await guild.members.fetch(String(player.discord_id)).catch(() => null);
      if (!member) continue;

      // 1. Déterminer le grade le plus élevé possédé par le membre sur Discord
      const hasRoles = member.roles.cache;
      let highestDiscordGrade = null;
      for (const grade of GRADES) {
        const roleId = roleMap.get(grade);
        if (roleId && hasRoles.has(roleId)) {
          highestDiscordGrade = grade;
        }
      }

      let targetGrade = player.grade;

      // 2. Si le membre a un grade sur Discord, il a priorité et met à jour le site
      if (highestDiscordGrade) {
        targetGrade = highestDiscordGrade;
        if (player.grade !== highestDiscordGrade) {
          try {
            await fetch(`${API_BASE}/api/bot/update-grade`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-bot-key': BOT_API_KEY },
              body: JSON.stringify({ discord_id: member.id, grade: highestDiscordGrade }),
            });
            console.log(`[grade-sync] Grade de ${player.username} synchronisé vers le site : ${highestDiscordGrade}`);
          } catch (err) {
            console.error('[grade-sync] Erreur update-grade site pendant la sync globale :', err.message);
          }
        }
      }

      // 3. Appliquer le rôle correspondant au grade cible sur Discord
      const desiredRoleId = roleMap.get(targetGrade);
      if (!desiredRoleId) continue;

      const heldMappedRoles = member.roles.cache.filter(r => mappedRoleIds.has(r.id));
      const alreadyCorrect = heldMappedRoles.size === 1 && heldMappedRoles.has(desiredRoleId);
      if (alreadyCorrect) continue;

      const toRemove = heldMappedRoles.filter(r => r.id !== desiredRoleId);
      if (toRemove.size > 0) {
        await member.roles.remove(toRemove, 'Synchronisation grade (site)').catch(() => {});
      }
      if (!member.roles.cache.has(desiredRoleId)) {
        await member.roles.add(desiredRoleId, 'Synchronisation grade (site)').catch(() => {});
      }
    }
  }
}

/**
 * Discord → Site : à appeler depuis l'event guildMemberUpdate. Si les rôles
 * de grade du membre ont changé, calcule le grade le plus élevé qu'il
 * possède actuellement et le remonte sur le site.
 */
async function syncGradeFromMember(oldMember, newMember) {
  if (!BOT_API_KEY) return;

  const roleMap = getGradeRoleMap(newMember.guild.id);
  if (roleMap.size === 0) return;

  const hadRoles = new Set([...oldMember.roles.cache.keys()]);
  const hasRoles = new Set([...newMember.roles.cache.keys()]);
  const mappedRoleIds = new Set(roleMap.values());

  const changed = [...mappedRoleIds].some(id => hadRoles.has(id) !== hasRoles.has(id));
  if (!changed) return;

  // Grade le plus élevé parmi les rôles de grade actuellement possédés
  // (GRADES est trié du plus bas au plus haut).
  let newGrade = null;
  for (const grade of GRADES) {
    const roleId = roleMap.get(grade);
    if (roleId && hasRoles.has(roleId)) newGrade = grade;
  }
  if (!newGrade) return; // le membre n'a plus aucun rôle de grade : on ne touche à rien

  try {
    const res = await fetch(`${API_BASE}/api/bot/update-grade`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-key': BOT_API_KEY },
      body: JSON.stringify({ discord_id: newMember.id, grade: newGrade }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      console.error('[grade-sync] Erreur update-grade site :', data.error || res.status);
    }
  } catch (err) {
    console.error('[grade-sync] Erreur envoi grade vers le site :', err.message);
  }
}

module.exports = { syncRolesFromSite, syncGradeFromMember, getGradeRoleMap };
