/**
 * ============================================================
 *  Système de niveaux (XP texte + XP vocal fusionnés)
 * ============================================================
 *  - Message envoyé -> XP aléatoire, avec cooldown anti-spam-XP.
 *  - Temps en vocal -> XP au tick (réutilise le suivi déjà en
 *    place dans admin.js / setupVocalTracking, mais alimente
 *    maintenant la table `levels` au lieu de rester isolé).
 *  - Rôles de récompense automatiques par palier (level_roles).
 *
 *  Formule de niveau : xpRequired(n) = 5*n^2 + 50*n + 100
 *  (formule "MEE6-like", progression douce puis exigeante)
 * ============================================================
 */

const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { db, getGuildConfig } = require('./database');

const MESSAGE_XP_MIN = 15;
const MESSAGE_XP_MAX = 25;
const MESSAGE_COOLDOWN_MS = 60_000; // 1 message compté par minute max
const VOICE_XP_PER_MINUTE = 10;

function xpRequiredForLevel(level) {
  return 5 * level * level + 50 * level + 100;
}

function getOrCreateProfile(guildId, userId) {
  let row = db.prepare('SELECT * FROM levels WHERE guild_id = ? AND user_id = ?').get(guildId, userId);
  if (!row) {
    db.prepare('INSERT INTO levels (guild_id, user_id) VALUES (?, ?)').run(guildId, userId);
    row = db.prepare('SELECT * FROM levels WHERE guild_id = ? AND user_id = ?').get(guildId, userId);
  }
  return row;
}

/**
 * Ajoute de l'XP, gère le passage de niveau, et retourne le
 * nouveau niveau si le membre vient de monter (sinon null).
 */
function addXp(guildId, userId, amount) {
  const profile = getOrCreateProfile(guildId, userId);
  const newXp = profile.xp + amount;
  let newLevel = profile.level;

  while (newXp >= xpRequiredForLevel(newLevel)) {
    newLevel++;
  }

  db.prepare('UPDATE levels SET xp = ?, level = ? WHERE guild_id = ? AND user_id = ?')
    .run(newXp, newLevel, guildId, userId);

  return newLevel > profile.level ? newLevel : null;
}

async function announceLevelUp(client, guild, member, newLevel) {
  const cfg = getGuildConfig(guild.id);

  // Attribution du rôle de palier s'il existe
  const roleRow = db.prepare('SELECT role_id FROM level_roles WHERE guild_id = ? AND level = ?')
    .get(guild.id, newLevel);
  if (roleRow) {
    await member.roles.add(roleRow.role_id, `Palier de niveau ${newLevel} atteint`).catch(() => {});
  }

  if (!cfg.level_up_channel_id) return;
  const channel = await client.channels.fetch(cfg.level_up_channel_id).catch(() => null);
  if (!channel) return;

  const embed = new EmbedBuilder()
    .setDescription(`🎉 ${member} vient de passer **niveau ${newLevel}** !`)
    .setColor(0xf1c40f);
  await channel.send({ embeds: [embed] }).catch(() => {});
}

/**
 * À appeler dans messageCreate. Gère elle-même le cooldown.
 */
async function handleMessageXp(message) {
  if (message.author.bot || !message.guild) return;

  const guildId = message.guild.id;
  const userId = message.author.id;
  const profile = getOrCreateProfile(guildId, userId);

  if (Date.now() - profile.last_message_at < MESSAGE_COOLDOWN_MS) return;

  const gained = Math.floor(Math.random() * (MESSAGE_XP_MAX - MESSAGE_XP_MIN + 1)) + MESSAGE_XP_MIN;
  db.prepare('UPDATE levels SET messages = messages + 1, last_message_at = ? WHERE guild_id = ? AND user_id = ?')
    .run(Date.now(), guildId, userId);

  const newLevel = addXp(guildId, userId, gained);
  if (newLevel !== null) {
    await announceLevelUp(message.client, message.guild, message.member, newLevel);
  }
}

/**
 * À appeler périodiquement (toutes les 60s) avec la liste des
 * membres actuellement en vocal (hors bots, hors AFK/mute-only
 * si tu veux exclure ce cas, à filtrer en amont).
 */
async function tickVoiceXp(guild, activeVoiceMembers) {
  for (const member of activeVoiceMembers) {
    if (member.user.bot) continue;
    db.prepare(`
      INSERT INTO levels (guild_id, user_id, voice_ms) VALUES (?, ?, ?)
      ON CONFLICT(guild_id, user_id) DO UPDATE SET voice_ms = voice_ms + excluded.voice_ms
    `).run(guild.id, member.id, 60_000);

    const newLevel = addXp(guild.id, member.id, VOICE_XP_PER_MINUTE);
    if (newLevel !== null) {
      await announceLevelUp(member.client, guild, member, newLevel);
    }
  }
}

// ─── Commande /niveau ──────────────────────────────────────────────────────
const niveauCommand = new SlashCommandBuilder()
  .setName('niveau')
  .setDescription('Système de niveaux du serveur')
  .addSubcommand(sub => sub
    .setName('rank')
    .setDescription('Affiche ton niveau ou celui d\'un membre')
    .addUserOption(o => o.setName('membre').setDescription('Membre (défaut: toi)')))
  .addSubcommand(sub => sub
    .setName('top')
    .setDescription('Classement des niveaux du serveur'))
  .addSubcommand(sub => sub
    .setName('role')
    .setDescription('Définit un rôle de récompense pour un niveau (admin uniquement)')
    .addIntegerOption(o => o.setName('niveau').setDescription('Niveau requis').setRequired(true).setMinValue(1))
    .addRoleOption(o => o.setName('role').setDescription('Rôle à débloquer').setRequired(true)));

async function handleNiveauCommand(interaction) {
  const sub = interaction.options.getSubcommand();
  const guildId = interaction.guildId;

  if (sub === 'rank') {
    const targetUser = interaction.options.getUser('membre') || interaction.user;
    const profile = getOrCreateProfile(guildId, targetUser.id);
    const currentLevelXp = profile.level > 0 ? xpRequiredForLevel(profile.level - 1) : 0;
    const nextLevelXp = xpRequiredForLevel(profile.level);
    const progress = Math.round(((profile.xp - currentLevelXp) / (nextLevelXp - currentLevelXp)) * 100);

    const embed = new EmbedBuilder()
      .setTitle(`📊 Profil de ${targetUser.username}`)
      .setThumbnail(targetUser.displayAvatarURL())
      .addFields(
        { name: 'Niveau', value: `${profile.level}`, inline: true },
        { name: 'XP total', value: `${profile.xp} (${progress}% vers niv. ${profile.level + 1})`, inline: true },
        { name: 'Messages', value: `${profile.messages}`, inline: true },
      )
      .setColor(0x5865f2);

    return interaction.reply({ embeds: [embed] });
  }

  if (sub === 'top') {
    const top = db.prepare(`
      SELECT user_id, xp, level FROM levels WHERE guild_id = ? ORDER BY xp DESC LIMIT 10
    `).all(guildId);

    if (top.length === 0) {
      return interaction.reply({ content: '❌ Aucune donnée pour ce serveur.', flags: MessageFlags.Ephemeral });
    }

    const medals = ['🥇', '🥈', '🥉'];
    const lines = top.map((row, i) =>
      `${medals[i] || `**${i + 1}.**`} <@${row.user_id}> — Niveau ${row.level} (${row.xp} XP)`);

    const embed = new EmbedBuilder()
      .setTitle('🏆 Classement des niveaux')
      .setDescription(lines.join('\n'))
      .setColor(0xffd700);

    return interaction.reply({ embeds: [embed] });
  }

  if (sub === 'role') {
    // Vérification manuelle : setDefaultMemberPermissions n'existe que sur
    // SlashCommandBuilder (la commande entière), pas sur une sous-commande.
    // Les autres sous-commandes (rank, top) doivent rester ouvertes à tous,
    // donc on restreint celle-ci "à la main" plutôt qu'au niveau Discord.
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({
        content: '❌ Seuls les administrateurs peuvent définir un rôle de récompense.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const niveau = interaction.options.getInteger('niveau');
    const role = interaction.options.getRole('role');

    db.prepare(`
      INSERT INTO level_roles (guild_id, level, role_id) VALUES (?, ?, ?)
      ON CONFLICT(guild_id, level) DO UPDATE SET role_id = excluded.role_id
    `).run(guildId, niveau, role.id);

    return interaction.reply({
      content: `✅ Le rôle ${role} sera attribué au niveau **${niveau}**.`,
      flags: MessageFlags.Ephemeral,
    });
  }
}

module.exports = {
  niveauCommand,
  handleNiveauCommand,
  handleMessageXp,
  tickVoiceXp,
  getOrCreateProfile,
};
