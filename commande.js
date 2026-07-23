const fs = require('fs');
const path = require('path');
const { SlashCommandBuilder, PermissionFlagsBits, ChannelType } = require('discord.js');

const CMD_CONFIG_FILE = path.join(__dirname, 'commande-config.json');

// ─── Data helpers ─────────────────────────────────────────────────────────────
function loadConfig() {
  if (!fs.existsSync(CMD_CONFIG_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(CMD_CONFIG_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function saveConfig(data) {
  fs.writeFileSync(CMD_CONFIG_FILE, JSON.stringify(data, null, 2), 'utf8');
}

function getCommandChannelId(guildId) {
  const config = loadConfig();
  return config[guildId]?.commandChannelId || null;
}

function setCommandChannel(guildId, channelId) {
  const config = loadConfig();
  config[guildId] = { ...(config[guildId] || {}), commandChannelId: channelId };
  saveConfig(config);
}

// ─── Guard: call this at the top of every slash command handler for members ───
// Returns true (and replies) if the member is NOT allowed to use commands here.
// Admins are always allowed.
function isCommandBlocked(interaction) {
  const isAdmin = interaction.memberPermissions?.has(PermissionFlagsBits.Administrator);
  if (isAdmin) return false;

  const allowedChannelId = getCommandChannelId(interaction.guildId);
  if (!allowedChannelId) return false; // no restriction set yet

  if (interaction.channelId !== allowedChannelId) {
    interaction.reply({
      content: `❌ Les commandes du bot sont réservées au salon <#${allowedChannelId}>.`,
      ephemeral: true,
    }).catch(() => {});
    return true;
  }
  return false;
}

// ─── Command definition ───────────────────────────────────────────────────────
const commandeCommand = new SlashCommandBuilder()
  .setName('commande')
  .setDescription('Configure les restrictions des commandes')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand(sub =>
    sub
      .setName('set')
      .setDescription('Définit le salon où les membres peuvent utiliser les commandes du bot')
      .addChannelOption(opt =>
        opt
          .setName('salon')
          .setDescription('Salon des commandes')
          .setRequired(true)
          .addChannelTypes(ChannelType.GuildText)
      )
  )
  .addSubcommand(sub =>
    sub
      .setName('reset')
      .setDescription('Supprime la restriction de salon (commandes autorisées partout)')
  );

async function handleCommandeCommand(interaction) {
  const sub = interaction.options.getSubcommand();

  if (sub === 'set') {
    const channel = interaction.options.getChannel('salon');
    setCommandChannel(interaction.guildId, channel.id);
    return interaction.reply({
      content: `✅ Les commandes du bot sont désormais restreintes au salon ${channel}.\n_(Les admins peuvent toujours utiliser les commandes partout.)_`,
      ephemeral: true,
    });
  }

  if (sub === 'reset') {
    const config = loadConfig();
    if (config[interaction.guildId]) {
      delete config[interaction.guildId].commandChannelId;
      saveConfig(config);
    }
    return interaction.reply({
      content: '✅ Restriction supprimée. Les commandes peuvent être utilisées dans tous les salons.',
      ephemeral: true,
    });
  }
}

module.exports = {
  commandeCommand,
  handleCommandeCommand,
  isCommandBlocked,
  getCommandChannelId,
};
