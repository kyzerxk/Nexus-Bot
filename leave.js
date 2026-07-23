const fs = require('fs');
const path = require('path');
const { AttachmentBuilder, EmbedBuilder } = require('discord.js');

const LEAVE_CONFIG_FILE = path.join(__dirname, 'leave-config.json');
const WELCOME_IMAGE_PATH = path.join(__dirname, 'assets', 'nexus-welcome.png');
const DEFAULT_WELCOME_CHANNEL_ID = '1499791158552039585';

function loadLeaveConfig() {
  if (!fs.existsSync(LEAVE_CONFIG_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(LEAVE_CONFIG_FILE, 'utf8'));
  } catch (err) {
    console.error('Erreur lecture leave-config.json :', err);
    return {};
  }
}

function saveLeaveConfig(config) {
  fs.writeFileSync(LEAVE_CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
}

function getLeaveChannelId(guildId) {
  const config = loadLeaveConfig();
  return config[guildId]?.leaveChannelId || process.env.WELCOME_CHANNEL_ID || DEFAULT_WELCOME_CHANNEL_ID;
}

function setLeaveChannel(guildId, channelId) {
  const config = loadLeaveConfig();
  config[guildId] = {
    ...(config[guildId] || {}),
    leaveChannelId: channelId,
  };
  saveLeaveConfig(config);
}

async function sendLeaveMessage(member) {
  const leaveChannelId = getLeaveChannelId(member.guild.id);
  const channel = await member.guild.channels.fetch(leaveChannelId).catch(() => null);

  if (!channel || !channel.isTextBased()) {
    console.error(`Salon de départ introuvable ou invalide : ${leaveChannelId}`);
    return;
  }

  // Check if bot has permissions to send messages and embed links
  const me = channel.guild.members.me;
  if (!me) {
    console.error(`Impossible de récupérer le membre bot dans le serveur ${channel.guild.name}`);
    return;
  }
  const botPermissions = channel.permissionsFor(me);
  if (!botPermissions || !botPermissions.has('ViewChannel') || !botPermissions.has('SendMessages') || !botPermissions.has('AttachFiles')) {
    console.error(`Le bot n'a pas les permissions nécessaires (Voir le salon, Envoyer des messages, Joindre des fichiers) pour envoyer un message de départ dans le salon : ${channel.name}`);
    return;
  }

  const image = new AttachmentBuilder(WELCOME_IMAGE_PATH, { name: 'nexus-welcome.png' });
  const embed = new EmbedBuilder()
    .setTitle('Oh non... Un départ !')
    .setDescription(
      `😢 **${member.user.username}** a quitté l'équipe.\n\n` +
      `À bientôt on l'espère !`
    )
    .setColor(0xff3333)
    .setImage('attachment://nexus-welcome.png')
    .setFooter({ text: `Départ de ${member.guild.name}` })
    .setTimestamp();

  await channel.send({
    embeds: [embed],
    files: [image]
  });
}

function setupLeave(client) {
  client.on('guildMemberRemove', async (member) => {
    await sendLeaveMessage(member).catch(err => {
      console.error('Erreur message de départ :', err);
    });
  });
}

module.exports = {
  setupLeave,
  sendLeaveMessage,
  setLeaveChannel,
  getLeaveChannelId,
};
