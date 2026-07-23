const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const quotatApi = require('./quotat-api');

function formatDuration(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
}

function buildClassementEmbed(data, type) {
  let title = '🏆 Classement Général';
  let color = 0x5865f2;
  
  // Tri en fonction du type
  let sortedData = [...data];
  if (type === 'pp') {
    title = '🏆 Classement des PP (Semaine)';
    color = 0xffd700;
    sortedData.sort((a, b) => (b.weekly_pp ?? 0) - (a.weekly_pp ?? 0));
  } else if (type === 'quota') {
    title = '📦 Classement des Quotas';
    color = 0x57f287;
    sortedData.sort((a, b) => b.quota - a.quota);
  } else if (type === 'vocal') {
    title = '🎙️ Classement Temps Vocal';
    color = 0xeb459e;
    sortedData.sort((a, b) => b.voice_ms - a.voice_ms);
  }

  // Prendre le Top 10
  const top10 = sortedData.slice(0, 10);
  
  if (top10.length === 0) {
    return new EmbedBuilder()
      .setTitle(title)
      .setDescription('_Aucune donnée pour ce classement._')
      .setColor(color);
  }

  const medals = ['🥇', '🥈', '🥉'];
  const lines = top10.map((user, i) => {
    const rankIcon = medals[i] || `**${i + 1}.**`;
    
    let scoreDisplay = '';
    if (type === 'pp') scoreDisplay = `**${user.weekly_pp ?? 0}** PP *(Total: ${user.pp ?? 0})*`;
    else if (type === 'quota') scoreDisplay = `**${user.quota}** quotas validés`;
    else if (type === 'vocal') scoreDisplay = `**${formatDuration(user.voice_ms)}** en vocal`;
    
    return `${rankIcon} **${user.username}** — ${scoreDisplay}`;
  });

  return new EmbedBuilder()
    .setTitle(title)
    .setDescription(lines.join('\n\n'))
    .setColor(color)
    .setFooter({ text: 'Top 10 du serveur' })
    .setTimestamp();
}

function buildButtons(activeType) {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('class_pp')
      .setLabel('💠 PP')
      .setStyle(activeType === 'pp' ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('class_quota')
      .setLabel('📦 Quotas')
      .setStyle(activeType === 'quota' ? ButtonStyle.Success : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('class_vocal')
      .setLabel('🎙️ Vocal')
      .setStyle(activeType === 'vocal' ? ButtonStyle.Success : ButtonStyle.Secondary)
  );
}

const classementCommand = new SlashCommandBuilder()
  .setName('classement')
  .setDescription('Affiche les classements du serveur (PP, Quotas, Vocal)');

async function handleClassementCommand(interaction) {
  await interaction.deferReply();
  
  try {
    const data = await quotatApi.getLeaderboard();
    if (!data || !Array.isArray(data)) {
      return interaction.editReply('❌ Impossible de récupérer les données du classement.');
    }
    
    const embed = buildClassementEmbed(data, 'pp');
    const row = buildButtons('pp');
    
    await interaction.editReply({ embeds: [embed], components: [row] });
  } catch (err) {
    console.error('Erreur /classement :', err);
    await interaction.editReply('❌ Une erreur est survenue lors du chargement des classements.');
  }
}

async function handleClassementButton(interaction) {
  if (!interaction.customId.startsWith('class_')) return false; // Not handled here
  
  await interaction.deferUpdate();
  
  const type = interaction.customId.replace('class_', ''); // 'pp', 'quota', or 'vocal'
  
  try {
    const data = await quotatApi.getLeaderboard();
    if (!data || !Array.isArray(data)) return true; // managed, but error
    
    const embed = buildClassementEmbed(data, type);
    const row = buildButtons(type);
    
    await interaction.editReply({ embeds: [embed], components: [row] });
  } catch (err) {
    console.error('Erreur clic bouton classement :', err);
  }
  return true;
}

module.exports = {
  classementCommand,
  handleClassementCommand,
  handleClassementButton
};
