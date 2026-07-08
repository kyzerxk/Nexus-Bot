/**
 * ============================================================
 *  Anti-raid — détection de join massif
 * ============================================================
 *  Si plus de RAID_THRESHOLD comptes rejoignent en moins de
 *  RAID_WINDOW_MS, on considère qu'il s'agit potentiellement
 *  d'un raid : alerte au staff + verrouillage automatique des
 *  invitations (désactive temporairement la possibilité de
 *  rejoindre via de nouveaux liens en révoquant... en pratique
 *  Discord ne permet pas de "couper les invites" globalement
 *  sans les révoquer une à une ; on se contente donc de l'alerte
 *  + option de lockdown manuel via /admin lock sur les salons
 *  publics, ce qui est la pratique recommandée).
 * ============================================================
 */

const { EmbedBuilder } = require('discord.js');
const { getGuildConfig } = require('./database');

const RAID_THRESHOLD = 5;      // 5 arrivées...
const RAID_WINDOW_MS = 10_000; // ...en moins de 10 secondes
const ACCOUNT_AGE_SUSPICIOUS_MS = 3 * 24 * 60 * 60 * 1000; // compte créé il y a < 3 jours

const joinTimestamps = new Map(); // guildId -> [timestamps]
const alertedRecently = new Map(); // guildId -> timestamp de la dernière alerte (anti-spam d'alertes)

async function handleGuildMemberAdd(member) {
  const guildId = member.guild.id;
  const now = Date.now();

  const timestamps = (joinTimestamps.get(guildId) || []).filter(t => now - t < RAID_WINDOW_MS);
  timestamps.push(now);
  joinTimestamps.set(guildId, timestamps);

  const accountAge = now - member.user.createdTimestamp;
  const isSuspiciousAccount = accountAge < ACCOUNT_AGE_SUSPICIOUS_MS;

  const raidDetected = timestamps.length >= RAID_THRESHOLD;
  const lastAlert = alertedRecently.get(guildId) || 0;

  if (raidDetected && now - lastAlert > 60_000) {
    alertedRecently.set(guildId, now);

    const cfg = getGuildConfig(guildId);
    if (cfg.raid_alert_channel_id) {
      const channel = await member.client.channels.fetch(cfg.raid_alert_channel_id).catch(() => null);
      if (channel) {
        const embed = new EmbedBuilder()
          .setTitle('🚨 Raid potentiel détecté')
          .setDescription(
            `**${timestamps.length}** membres ont rejoint en moins de ${RAID_WINDOW_MS / 1000}s.\n\n` +
            `Recommandation : vérifie les nouveaux arrivants et envisage un \`/admin lock\` temporaire sur les salons publics.`
          )
          .setColor(0xff0000)
          .setTimestamp();
        await channel.send({ content: '@here', embeds: [embed] }).catch(() => {});
      }
    }
  }

  // Signalement individuel des comptes très récents, même hors contexte de raid
  if (isSuspiciousAccount) {
    const cfg = getGuildConfig(guildId);
    if (cfg.raid_alert_channel_id) {
      const channel = await member.client.channels.fetch(cfg.raid_alert_channel_id).catch(() => null);
      if (channel) {
        const days = Math.floor(accountAge / (24 * 60 * 60 * 1000));
        await channel.send({
          embeds: [new EmbedBuilder()
            .setDescription(`⚠️ ${member} a un compte créé il y a seulement **${days} jour(s)**.`)
            .setColor(0xffa500)],
        }).catch(() => {});
      }
    }
  }
}

module.exports = { handleGuildMemberAdd };
