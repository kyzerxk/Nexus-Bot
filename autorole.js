/**
 * ============================================================
 *  Auto-rôles via menu déroulant (StringSelectMenu)
 * ============================================================
 *  Remplace le pattern "réagir à un emoji" (fragile, dépend
 *  d'écouter messageReactionAdd/Remove) par un select menu,
 *  plus fiable et plus lisible pour les membres.
 *
 *  Usage : /autorole panel puis /autorole ajouter pour chaque rôle,
 *  le message se met à jour automatiquement.
 * ============================================================
 */

const {
  SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder,
  ActionRowBuilder, StringSelectMenuBuilder, MessageFlags,
} = require('discord.js');
const { db } = require('./database');

const AUTOROLE_SELECT_ID = 'autorole_select';

function getGuildAutoroles(guildId) {
  return db.prepare('SELECT * FROM autoroles WHERE guild_id = ?').all(guildId);
}

function buildPanelComponents(guildId) {
  const roles = getGuildAutoroles(guildId);
  if (roles.length === 0) return [];

  const menu = new StringSelectMenuBuilder()
    .setCustomId(AUTOROLE_SELECT_ID)
    .setPlaceholder('Choisis un ou plusieurs rôles...')
    .setMinValues(0)
    .setMaxValues(roles.length)
    .addOptions(roles.map(r => ({
      label: r.label,
      value: r.role_id,
      emoji: r.emoji || undefined,
    })));

  return [new ActionRowBuilder().addComponents(menu)];
}

async function refreshPanel(guild, panelMessageId, channelId) {
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (!channel) return;
  const message = await channel.messages.fetch(panelMessageId).catch(() => null);
  if (!message) return;
  await message.edit({ components: buildPanelComponents(guild.id) }).catch(() => {});
}

const autoroleCommand = new SlashCommandBuilder()
  .setName('autorole')
  .setDescription("Gère le panneau d'auto-rôles")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand(sub => sub
    .setName('panel')
    .setDescription("Crée le panneau d'auto-rôles dans ce salon"))
  .addSubcommand(sub => sub
    .setName('ajouter')
    .setDescription('Ajoute un rôle au panneau')
    .addRoleOption(o => o.setName('role').setDescription('Rôle à proposer').setRequired(true))
    .addStringOption(o => o.setName('label').setDescription('Texte affiché').setRequired(true))
    .addStringOption(o => o.setName('emoji').setDescription('Emoji (optionnel)')))
  .addSubcommand(sub => sub
    .setName('retirer')
    .setDescription('Retire un rôle du panneau')
    .addRoleOption(o => o.setName('role').setDescription('Rôle à retirer').setRequired(true)));

async function handleAutoroleCommand(interaction) {
  const sub = interaction.options.getSubcommand();
  const guildId = interaction.guildId;

  if (sub === 'panel') {
    const embed = new EmbedBuilder()
      .setTitle('🎭 Auto-rôles')
      .setDescription('Choisis tes rôles dans le menu ci-dessous.')
      .setColor(0x5865f2);

    const message = await interaction.channel.send({
      embeds: [embed],
      components: buildPanelComponents(guildId),
    });

    db.prepare('UPDATE autoroles SET panel_message_id = ? WHERE guild_id = ?').run(message.id, guildId);
    // Stocke aussi le salon pour pouvoir rafraîchir le panneau plus tard
    db.prepare(`
      CREATE TABLE IF NOT EXISTS autorole_panels (guild_id TEXT PRIMARY KEY, channel_id TEXT, message_id TEXT)
    `).run();
    db.prepare(`
      INSERT INTO autorole_panels (guild_id, channel_id, message_id) VALUES (?, ?, ?)
      ON CONFLICT(guild_id) DO UPDATE SET channel_id = excluded.channel_id, message_id = excluded.message_id
    `).run(guildId, interaction.channelId, message.id);

    return interaction.reply({ content: '✅ Panneau créé.', flags: MessageFlags.Ephemeral });
  }

  if (sub === 'ajouter') {
    const role = interaction.options.getRole('role');
    const label = interaction.options.getString('label');
    const emoji = interaction.options.getString('emoji');

    db.prepare('INSERT INTO autoroles (guild_id, role_id, label, emoji) VALUES (?, ?, ?, ?)')
      .run(guildId, role.id, label, emoji);

    const panel = db.prepare('SELECT * FROM autorole_panels WHERE guild_id = ?').get(guildId);
    if (panel) await refreshPanel(interaction.guild, panel.message_id, panel.channel_id);

    return interaction.reply({ content: `✅ ${role} ajouté au panneau.`, flags: MessageFlags.Ephemeral });
  }

  if (sub === 'retirer') {
    const role = interaction.options.getRole('role');
    db.prepare('DELETE FROM autoroles WHERE guild_id = ? AND role_id = ?').run(guildId, role.id);

    const panel = db.prepare('SELECT * FROM autorole_panels WHERE guild_id = ?').get(guildId);
    if (panel) await refreshPanel(interaction.guild, panel.message_id, panel.channel_id);

    return interaction.reply({ content: `✅ ${role} retiré du panneau.`, flags: MessageFlags.Ephemeral });
  }
}

/**
 * Handler du select menu — à brancher dans interactionCreate.
 * Ajoute/retire les rôles pour refléter exactement la sélection.
 */
async function handleAutoroleSelect(interaction) {
  if (interaction.customId !== AUTOROLE_SELECT_ID) return;

  const allRoleIds = getGuildAutoroles(interaction.guildId).map(r => r.role_id);
  const selected = new Set(interaction.values);

  const toAdd = allRoleIds.filter(id => selected.has(id) && !interaction.member.roles.cache.has(id));
  const toRemove = allRoleIds.filter(id => !selected.has(id) && interaction.member.roles.cache.has(id));

  await interaction.member.roles.add(toAdd).catch(() => {});
  await interaction.member.roles.remove(toRemove).catch(() => {});

  return interaction.reply({ content: '✅ Rôles mis à jour.', flags: MessageFlags.Ephemeral });
}

module.exports = { autoroleCommand, handleAutoroleCommand, handleAutoroleSelect, AUTOROLE_SELECT_ID };
