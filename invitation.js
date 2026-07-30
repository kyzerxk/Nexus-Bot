const fs = require('fs');
const path = require('path');
const { AttachmentBuilder, EmbedBuilder } = require('discord.js');

const DEFAULT_WELCOME_CHANNEL_ID = '1499791158552039585';
const CONFIG_FILE = path.join(__dirname, 'invitation-config.json');
const WELCOME_IMAGE_PATH = path.join(__dirname, 'assets', 'nexus-welcome.png');

function loadConfig() {
  if (!fs.existsSync(CONFIG_FILE)) return {};

  try {
    return JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch (err) {
    console.error('Erreur lecture invitation-config.json :', err);
    return {};
  }
}

function saveConfig(config) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(config, null, 2), 'utf8');
}

function getWelcomeChannelId(guildId) {
  const config = loadConfig();
  return config[guildId]?.welcomeChannelId || process.env.WELCOME_CHANNEL_ID || DEFAULT_WELCOME_CHANNEL_ID;
}

function setWelcomeChannel(guildId, channelId) {
  const config = loadConfig();
  config[guildId] = {
    ...(config[guildId] || {}),
    welcomeChannelId: channelId,
  };
  saveConfig(config);
}

async function sendWelcomeMessage(member) {
  const welcomeChannelId = getWelcomeChannelId(member.guild.id);
  const channel = await member.guild.channels.fetch(welcomeChannelId).catch(() => null);

  if (!channel || !channel.isTextBased()) {
    console.error(`Salon de bienvenue introuvable ou invalide : ${welcomeChannelId}`);
    return;
  }

  // Check if bot has permissions to send messages and embed links
  const botPermissions = channel.permissionsFor(channel.guild.members.me);
  if (!botPermissions.has('ViewChannel') || !botPermissions.has('SendMessages') || !botPermissions.has('AttachFiles')) {
    console.error(`Le bot n'a pas les permissions nécessaires (Voir le salon, Envoyer des messages, Joindre des fichiers) pour envoyer un message de bienvenue dans le salon : ${channel.name}`);
    return;
  }

  const image = new AttachmentBuilder(WELCOME_IMAGE_PATH, { name: 'nexus-welcome.png' });
  const embed = new EmbedBuilder()
    .setTitle('Ho ! Un nouveau membre !')
    .setDescription(
      `⚔️ Bienvenue dans l'equipe ${member} ⚔️\n\n` +
      `Installe-toi bien, tu viens d'arriver chez **Anarchy**.`
    )
    .setColor(0xC1121F)
    .setImage('attachment://nexus-welcome.png')
    .setFooter({ text: `Bienvenue sur ${member.guild.name}` })
    .setTimestamp();

  await channel.send({
    content: `${member}`,
    embeds: [embed],
    files: [image],
    allowedMentions: { users: [member.id] },
  });
}

function setupInvitation(client) {
  client.on('guildMemberAdd', async (member) => {
    await sendWelcomeMessage(member).catch(err => {
      console.error('Erreur message de bienvenue :', err);
    });
  });
}

module.exports = {
  setupInvitation,
  sendWelcomeMessage,
  setWelcomeChannel,
  getWelcomeChannelId,
};
