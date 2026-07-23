/**
 * ============================================================
 *  /config — Pilotage centralisé du bot (remplace les IDs en dur)
 * ============================================================
 *  Chaque salon/rôle sensible (logs de modo, salon de bienvenue,
 *  rôle muet, etc.) devient configurable par serveur via cette
 *  commande, au lieu d'être codé en dur dans bot.js.
 * ============================================================
 */

const {
  SlashCommandBuilder, PermissionFlagsBits, ChannelType, EmbedBuilder,
} = require('discord.js');
const { getGuildConfig, setGuildConfig } = require('./database');

const configCommand = new SlashCommandBuilder()
  .setName('config')
  .setDescription('Configure les salons et rôles utilisés par le bot')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand(sub => sub
    .setName('modlog')
    .setDescription('Salon des logs de modération')
    .addChannelOption(o => o.setName('salon').setDescription('Salon texte').setRequired(true).addChannelTypes(ChannelType.GuildText)))
  .addSubcommand(sub => sub
    .setName('mute-role')
    .setDescription('Rôle utilisé pour rendre un membre muet')
    .addRoleOption(o => o.setName('role').setDescription('Rôle "Muet"').setRequired(true)))
  .addSubcommand(sub => sub
    .setName('levelup')
    .setDescription('Salon des annonces de passage de niveau')
    .addChannelOption(o => o.setName('salon').setDescription('Salon texte').setRequired(true).addChannelTypes(ChannelType.GuildText)))
  .addSubcommand(sub => sub
    .setName('raid-alert')
    .setDescription("Salon d'alerte anti-raid")
    .addChannelOption(o => o.setName('salon').setDescription('Salon texte').setRequired(true).addChannelTypes(ChannelType.GuildText)))
  .addSubcommand(sub => sub
    .setName('monnaie')
    .setDescription("Nom et emoji de la monnaie du serveur")
    .addStringOption(o => o.setName('nom').setDescription('Ex: Paladiums').setRequired(true))
    .addStringOption(o => o.setName('emoji').setDescription('Ex: 💰').setRequired(true)))
  .addSubcommand(sub => sub
    .setName('show')
    .setDescription('Affiche la configuration actuelle du serveur'));

async function handleConfigCommand(interaction) {
  const sub = interaction.options.getSubcommand();
  const guildId = interaction.guildId;

  const fieldMap = {
    modlog: () => ({ mod_log_channel_id: interaction.options.getChannel('salon').id }),
    'mute-role': () => ({ mute_role_id: interaction.options.getRole('role').id }),
    levelup: () => ({ level_up_channel_id: interaction.options.getChannel('salon').id }),
    'raid-alert': () => ({ raid_alert_channel_id: interaction.options.getChannel('salon').id }),
    monnaie: () => ({
      currency_name: interaction.options.getString('nom'),
      currency_emoji: interaction.options.getString('emoji'),
    }),
  };

  if (fieldMap[sub]) {
    setGuildConfig(guildId, fieldMap[sub]());
    return interaction.reply({ content: '✅ Configuration mise à jour.', ephemeral: true });
  }

  if (sub === 'show') {
    const cfg = getGuildConfig(guildId);
    const fmt = (id) => (id ? `<#${id}>` : '_non défini_');
    const fmtRole = (id) => (id ? `<@&${id}>` : '_non défini_');

    const embed = new EmbedBuilder()
      .setTitle('⚙️ Configuration du serveur')
      .addFields(
        { name: 'Logs de modération', value: fmt(cfg.mod_log_channel_id), inline: true },
        { name: 'Rôle muet', value: fmtRole(cfg.mute_role_id), inline: true },
        { name: 'Annonces de niveau', value: fmt(cfg.level_up_channel_id), inline: true },
        { name: 'Alerte anti-raid', value: fmt(cfg.raid_alert_channel_id), inline: true },
        { name: 'Monnaie', value: `${cfg.currency_emoji} ${cfg.currency_name}`, inline: true },
      )
      .setColor(0x5865f2)
      .setTimestamp();

    return interaction.reply({ embeds: [embed], ephemeral: true });
  }
}

module.exports = { configCommand, handleConfigCommand };
