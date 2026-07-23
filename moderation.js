/**
 * ============================================================
 *  Modération unifiée : warns persistants + logs centralisés
 * ============================================================
 *  - Corrige le problème actuel : /admin warn n'enregistrait
 *    rien nulle part, et insulte-warnings.json vivait dans son
 *    coin séparément.
 *  - sendModLog() est exportée pour être appelée depuis admin.js
 *    (kick/ban/mute) afin d'avoir UN SEUL flux de logs.
 * ============================================================
 */

const {
  SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder, MessageFlags,
} = require('discord.js');
const { db, getGuildConfig } = require('./database');

const ACTION_COLORS = {
  WARN: 0xffcc00,
  UNWARN: 0x57f287,
  KICK: 0xff9900,
  BAN: 0xff0000,
  MUTE: 0x808080,
  UNMUTE: 0x57f287,
  CLEAR: 0x5865f2,
};

/**
 * Envoie une entrée dans le salon de logs configuré via /config modlog.
 * Ne fait rien (silencieusement) si aucun salon n'est configuré, pour
 * ne jamais faire planter une action de modération à cause d'un log.
 */
async function sendModLog(client, guildId, { action, targetUser, moderator, reason }) {
  db.prepare(`
    INSERT INTO mod_logs (guild_id, action, user_id, moderator_id, reason, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(guildId, action, targetUser?.id ?? null, moderator.id, reason ?? null, Date.now());

  const cfg = getGuildConfig(guildId);
  if (!cfg.mod_log_channel_id) return;

  const channel = await client.channels.fetch(cfg.mod_log_channel_id).catch(() => null);
  if (!channel) return;

  const embed = new EmbedBuilder()
    .setTitle(`📋 ${action}`)
    .setColor(ACTION_COLORS[action] ?? 0x5865f2)
    .addFields(
      { name: 'Cible', value: targetUser ? `${targetUser} (${targetUser.id})` : '—', inline: true },
      { name: 'Modérateur', value: `${moderator} (${moderator.id})`, inline: true },
      { name: 'Raison', value: reason || '_Aucune raison précisée_' },
    )
    .setTimestamp();

  await channel.send({ embeds: [embed] }).catch(() => {});
}

function addWarning(guildId, userId, moderatorId, reason) {
  db.prepare(`
    INSERT INTO warnings (guild_id, user_id, moderator_id, reason, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(guildId, userId, moderatorId, reason, Date.now());

  return db.prepare('SELECT COUNT(*) AS count FROM warnings WHERE guild_id = ? AND user_id = ?')
    .get(guildId, userId).count;
}

function getWarnings(guildId, userId) {
  return db.prepare(`
    SELECT * FROM warnings WHERE guild_id = ? AND user_id = ? ORDER BY created_at DESC
  `).all(guildId, userId);
}

function removeWarning(warnId, guildId) {
  const result = db.prepare('DELETE FROM warnings WHERE id = ? AND guild_id = ?').run(warnId, guildId);
  return result.changes > 0;
}

// ─── Commande /warn ────────────────────────────────────────────────────────
const warnCommand = new SlashCommandBuilder()
  .setName('warn')
  .setDescription('Gère les avertissements de modération')
  .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
  .addSubcommand(sub => sub
    .setName('add')
    .setDescription('Avertit un membre')
    .addUserOption(o => o.setName('membre').setDescription('Membre à avertir').setRequired(true))
    .addStringOption(o => o.setName('raison').setDescription('Raison').setRequired(true)))
  .addSubcommand(sub => sub
    .setName('list')
    .setDescription("Liste les avertissements d'un membre")
    .addUserOption(o => o.setName('membre').setDescription('Membre').setRequired(true)))
  .addSubcommand(sub => sub
    .setName('remove')
    .setDescription('Supprime un avertissement par son ID')
    .addIntegerOption(o => o.setName('id').setDescription("ID de l'avertissement (voir /warn list)").setRequired(true)));

async function handleWarnCommand(interaction) {
  const sub = interaction.options.getSubcommand();
  const guildId = interaction.guildId;

  if (sub === 'add') {
    const membre = interaction.options.getUser('membre');
    const raison = interaction.options.getString('raison');

    const count = addWarning(guildId, membre.id, interaction.user.id, raison);
    await sendModLog(interaction.client, guildId, {
      action: 'WARN', targetUser: membre, moderator: interaction.user, reason: raison,
    });

    await membre.send({
      embeds: [new EmbedBuilder()
        .setTitle('⚠️ Avertissement')
        .setDescription(`Tu as reçu un avertissement sur **${interaction.guild.name}**.`)
        .addFields({ name: 'Raison', value: raison })
        .setColor(ACTION_COLORS.WARN)],
    }).catch(() => {});

    return interaction.reply({
      content: `✅ ${membre} averti (avertissement n°${count}).`,
      flags: MessageFlags.Ephemeral,
    });
  }

  if (sub === 'list') {
    const membre = interaction.options.getUser('membre');
    const warnings = getWarnings(guildId, membre.id);

    if (warnings.length === 0) {
      return interaction.reply({ content: `✅ ${membre.username} n'a aucun avertissement.`, flags: MessageFlags.Ephemeral });
    }

    const embed = new EmbedBuilder()
      .setTitle(`⚠️ Avertissements de ${membre.username}`)
      .setDescription(
        warnings.map(w => `**#${w.id}** — <t:${Math.floor(w.created_at / 1000)}:R>\n> ${w.reason}\n> _Par <@${w.moderator_id}>_`).join('\n\n')
      )
      .setColor(ACTION_COLORS.WARN)
      .setFooter({ text: `${warnings.length} avertissement(s)` });

    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }

  if (sub === 'remove') {
    const id = interaction.options.getInteger('id');
    const removed = removeWarning(id, guildId);

    if (!removed) {
      return interaction.reply({ content: `❌ Aucun avertissement avec l'ID ${id} sur ce serveur.`, flags: MessageFlags.Ephemeral });
    }

    await sendModLog(interaction.client, guildId, {
      action: 'UNWARN', targetUser: null, moderator: interaction.user, reason: `Suppression du warn #${id}`,
    });

    return interaction.reply({ content: `✅ Avertissement #${id} supprimé.`, flags: MessageFlags.Ephemeral });
  }
}

module.exports = {
  warnCommand,
  handleWarnCommand,
  sendModLog,
  addWarning,
  getWarnings,
};
