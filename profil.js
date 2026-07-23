const { SlashCommandBuilder, EmbedBuilder } = require('discord.js');
const { getOrCreateProfile } = require('./niveaux');
const quotatApi = require('./quotat-api');

// Formule XP (identique à niveaux.js)
function xpRequiredForLevel(level) {
  return 5 * level * level + 50 * level + 100;
}

function formatDuration(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

const profilCommand = new SlashCommandBuilder()
  .setName('profil')
  .setDescription('Affiche le profil complet (stats Discord + Site)')
  .addUserOption(o => o.setName('membre').setDescription('Membre (défaut: toi)'));

async function handleProfilCommand(interaction) {
  await interaction.deferReply();

  const targetUser = interaction.options.getUser('membre') || interaction.user;
  const guildId = interaction.guildId;

  // Récupération des données locales (Niveau, XP, Vocal, Messages)
  const localProfile = getOrCreateProfile(guildId, targetUser.id);
  
  // Récupération des données du site (Grade, Quotas, PP)
  let siteProfile = null;
  try {
    const res = await quotatApi.getProfile(targetUser.id);
    if (res.ok) {
      siteProfile = res;
    }
  } catch (err) {
    // Le joueur n'est pas lié ou le site est injoignable
    console.error(`Impossible de fetch le profil site de ${targetUser.id}:`, err.message);
  }

  // Calcul progression XP
  const currentLevelXp = localProfile.level > 0 ? xpRequiredForLevel(localProfile.level - 1) : 0;
  const nextLevelXp = xpRequiredForLevel(localProfile.level);
  let progress = 0;
  if (nextLevelXp - currentLevelXp > 0) {
    progress = Math.round(((localProfile.xp - currentLevelXp) / (nextLevelXp - currentLevelXp)) * 100);
  }
  // Clamp entre 0 et 100
  progress = Math.max(0, Math.min(100, progress));

  // Génération du graphique QuickChart (Jauge Radiale pour l'XP)
  const chartData = {
    type: 'radialGauge',
    data: {
      datasets: [{ data: [progress], backgroundColor: '#5865f2' }]
    },
    options: {
      domain: [0, 100],
      trackColor: '#2b2d31',
      centerPercentage: 70,
      centerArea: { text: `${progress}%`, fontColor: '#ffffff', fontSize: 50, padding: 4 }
    }
  };
  const chartUrl = `https://quickchart.io/chart?c=${encodeURIComponent(JSON.stringify(chartData))}&w=300&h=300&bkg=transparent`;

  // Construction de l'Embed
  const embed = new EmbedBuilder()
    .setTitle(`👤 Profil de ${targetUser.username}`)
    .setThumbnail(targetUser.displayAvatarURL({ dynamic: true, size: 256 }))
    .setImage(chartUrl)
    .setColor(0x5865f2)
    .addFields(
      { name: '🌟 Rank (Site)', value: siteProfile ? `**${siteProfile.grade}**` : '_Non lié_', inline: true },
      { name: '🎯 Quotas', value: siteProfile ? `**${siteProfile.quota}**` : '_N/A_', inline: true },
      { name: '✨ Rang (Discord)', value: `Niveau **${localProfile.level}**`, inline: true },
      { name: '🎙️ Temps Vocal', value: `**${formatDuration(localProfile.voice_ms)}**`, inline: true },
      { name: '💬 Messages', value: `**${localProfile.messages}**`, inline: true },
      { name: '💠 PP (Semaine / Total)', value: siteProfile ? `**${siteProfile.weekly_pp ?? 0}** / **${siteProfile.pp}** PP` : '_N/A_', inline: true }
    )
    .setFooter({ text: `Progression niveau suivant: ${localProfile.xp} / ${nextLevelXp} XP` })
    .setTimestamp();

  if (!siteProfile) {
    embed.setDescription('ℹ️ *Ce compte Discord n\'est pas lié au site. Fais `/link` pour avoir toutes tes statistiques.*');
  }

  await interaction.editReply({ embeds: [embed] });
}

module.exports = {
  profilCommand,
  handleProfilCommand
};
