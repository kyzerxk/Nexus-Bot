/**
 * ============================================================
 *  Système économique du serveur
 * ============================================================
 *  Monnaie virtuelle configurable (/config monnaie), utilisable
 *  comme récompense d'activité, mise en jeu de futurs mini-jeux,
 *  ou comme monnaie d'échange pour les packs de texture (/pack)
 *  si tu veux les rendre payants plus tard.
 * ============================================================
 */

const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { db, getGuildConfig } = require('./database');

const DAILY_AMOUNT = 100;
const DAILY_COOLDOWN_MS = 24 * 60 * 60 * 1000;

function getOrCreateWallet(guildId, userId) {
  let row = db.prepare('SELECT * FROM economy WHERE guild_id = ? AND user_id = ?').get(guildId, userId);
  if (!row) {
    db.prepare('INSERT INTO economy (guild_id, user_id) VALUES (?, ?)').run(guildId, userId);
    row = db.prepare('SELECT * FROM economy WHERE guild_id = ? AND user_id = ?').get(guildId, userId);
  }
  return row;
}

function addBalance(guildId, userId, amount) {
  getOrCreateWallet(guildId, userId);
  db.prepare('UPDATE economy SET balance = balance + ? WHERE guild_id = ? AND user_id = ?')
    .run(amount, guildId, userId);
}

const ecoCommand = new SlashCommandBuilder()
  .setName('eco')
  .setDescription('Système économique du serveur')
  .addSubcommand(sub => sub
    .setName('solde')
    .setDescription('Affiche ton solde ou celui d\'un membre')
    .addUserOption(o => o.setName('membre').setDescription('Membre (défaut: toi)')))
  .addSubcommand(sub => sub
    .setName('daily')
    .setDescription('Récupère ta récompense quotidienne'))
  .addSubcommand(sub => sub
    .setName('pay')
    .setDescription('Transfère de l\'argent à un membre')
    .addUserOption(o => o.setName('membre').setDescription('Destinataire').setRequired(true))
    .addIntegerOption(o => o.setName('montant').setDescription('Montant').setRequired(true).setMinValue(1)))
  .addSubcommand(sub => sub
    .setName('top')
    .setDescription('Classement des plus riches'))
  .addSubcommand(sub => sub
    .setName('add')
    .setDescription("Ajoute ou retire de l'argent à un membre (admin uniquement)")
    .addUserOption(o => o.setName('membre').setDescription('Membre').setRequired(true))
    .addIntegerOption(o => o.setName('montant').setDescription('Montant (négatif pour retirer)').setRequired(true)));

async function handleEcoCommand(interaction) {
  const sub = interaction.options.getSubcommand();
  const guildId = interaction.guildId;
  const cfg = getGuildConfig(guildId);
  const currency = `${cfg.currency_emoji} ${cfg.currency_name}`;

  if (sub === 'solde') {
    const targetUser = interaction.options.getUser('membre') || interaction.user;
    const wallet = getOrCreateWallet(guildId, targetUser.id);
    return interaction.reply({
      content: `${targetUser.id === interaction.user.id ? 'Tu as' : `${targetUser.username} a`} **${wallet.balance}** ${currency}.`,
    });
  }

  if (sub === 'daily') {
    const wallet = getOrCreateWallet(guildId, interaction.user.id);
    const remaining = DAILY_COOLDOWN_MS - (Date.now() - wallet.last_daily);

    if (remaining > 0) {
      const hours = Math.ceil(remaining / (60 * 60 * 1000));
      return interaction.reply({
        content: `⏳ Tu as déjà récupéré ta récompense. Reviens dans ~${hours}h.`,
        flags: MessageFlags.Ephemeral,
      });
    }

    db.prepare('UPDATE economy SET balance = balance + ?, last_daily = ? WHERE guild_id = ? AND user_id = ?')
      .run(DAILY_AMOUNT, Date.now(), guildId, interaction.user.id);

    return interaction.reply(`✅ Tu as reçu **${DAILY_AMOUNT}** ${currency} ! Reviens demain.`);
  }

  if (sub === 'pay') {
    const membre = interaction.options.getUser('membre');
    const montant = interaction.options.getInteger('montant');

    if (membre.id === interaction.user.id) {
      return interaction.reply({ content: '❌ Tu ne peux pas te payer toi-même.', flags: MessageFlags.Ephemeral });
    }

    const sender = getOrCreateWallet(guildId, interaction.user.id);
    if (sender.balance < montant) {
      return interaction.reply({ content: `❌ Solde insuffisant (tu as ${sender.balance} ${currency}).`, flags: MessageFlags.Ephemeral });
    }

    addBalance(guildId, interaction.user.id, -montant);
    addBalance(guildId, membre.id, montant);

    return interaction.reply(`✅ ${interaction.user} a transféré **${montant}** ${currency} à ${membre}.`);
  }

  if (sub === 'top') {
    const top = db.prepare('SELECT user_id, balance FROM economy WHERE guild_id = ? ORDER BY balance DESC LIMIT 10').all(guildId);
    if (top.length === 0) {
      return interaction.reply({ content: '❌ Aucune donnée économique pour ce serveur.', flags: MessageFlags.Ephemeral });
    }

    const medals = ['🥇', '🥈', '🥉'];
    const lines = top.map((row, i) => `${medals[i] || `**${i + 1}.**`} <@${row.user_id}> — ${row.balance} ${currency}`);

    const embed = new EmbedBuilder()
      .setTitle(`🏆 Classement — ${cfg.currency_name}`)
      .setDescription(lines.join('\n'))
      .setColor(0xffd700);

    return interaction.reply({ embeds: [embed] });
  }

  if (sub === 'add') {
    // Même raison qu'ailleurs : setDefaultMemberPermissions ne peut pas
    // s'appliquer à une seule sous-commande, donc vérification manuelle ici
    // pour ne pas restreindre /eco solde, daily, pay et top aux admins.
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({
        content: '❌ Seuls les administrateurs peuvent créditer/débiter un membre.',
        flags: MessageFlags.Ephemeral,
      });
    }

    const membre = interaction.options.getUser('membre');
    const montant = interaction.options.getInteger('montant');
    addBalance(guildId, membre.id, montant);

    return interaction.reply({
      content: `✅ ${montant >= 0 ? 'Ajouté' : 'Retiré'} : **${Math.abs(montant)}** ${currency} ${montant >= 0 ? 'à' : 'de'} ${membre}.`,
      flags: MessageFlags.Ephemeral,
    });
  }
}

module.exports = { ecoCommand, handleEcoCommand, addBalance, getOrCreateWallet };
