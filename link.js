const { SlashCommandBuilder, MessageFlags } = require('discord.js');

const API_BASE = process.env.NEXUS_API_URL || 'http://localhost:8080';
const BOT_API_KEY = process.env.BOT_API_KEY;

const linkCommand = new SlashCommandBuilder()
  .setName('link')
  .setDescription('Lie ton compte Discord à ton compte Anarchy')
  .addStringOption(o => o.setName('code').setDescription('Code affiché sur le site (ex: A3F9K2)').setRequired(true));

async function handleLinkCommand(interaction) {
  const code = interaction.options.getString('code').trim().toUpperCase();

  try {
    const res = await fetch(`${API_BASE}/api/bot/link-discord`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-key': BOT_API_KEY },
      body: JSON.stringify({ code, discord_id: interaction.user.id }),
    });
    const data = await res.json();

    if (!res.ok) {
      return interaction.reply({ content: `❌ ${data.error}`, flags: MessageFlags.Ephemeral });
    }

    // Synchronisation immédiate du grade/rôle après la liaison
    try {
      const { getGradeRoleMap } = require('./grade-sync');
      const { GRADES } = require('./grade-role');
      const roleMap = getGradeRoleMap(interaction.guildId);
      if (roleMap && roleMap.size > 0) {
        const hasRoles = interaction.member.roles.cache;
        let highestDiscordGrade = null;
        for (const grade of GRADES) {
          const roleId = roleMap.get(grade);
          if (roleId && hasRoles.has(roleId)) {
            highestDiscordGrade = grade;
          }
        }
        if (highestDiscordGrade) {
          await fetch(`${API_BASE}/api/bot/update-grade`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-bot-key': BOT_API_KEY },
            body: JSON.stringify({ discord_id: interaction.user.id, grade: highestDiscordGrade }),
          });
        }
      }
    } catch (err) {
      console.error('Erreur synchronisation du grade après liaison :', err);
    }

    return interaction.reply({
      content: `✅ Ton Discord est maintenant lié au compte **${data.username}** !`,
      flags: MessageFlags.Ephemeral,
    });
  } catch (err) {
    console.error('Erreur /link :', err);
    return interaction.reply({ content: '❌ Impossible de contacter le serveur Anarchy.', flags: MessageFlags.Ephemeral });
  }
}

module.exports = { linkCommand, handleLinkCommand };
