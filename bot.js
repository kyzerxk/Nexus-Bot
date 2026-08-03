require('dotenv').config();
const fs = require('fs');
const path = require('path');

// ── Gestion des erreurs globales (évite les crashs dus à des libs buguées) ──
process.on('unhandledRejection', (reason) => {
  console.error('⚠️ [ANTI-CRASH] Unhandled Rejection:', reason);
});
process.on('uncaughtException', (err) => {
  console.error('⚠️ [ANTI-CRASH] Uncaught Exception:', err);
});

const {
  Client, GatewayIntentBits, ActionRowBuilder, ButtonBuilder,
  ButtonStyle, EmbedBuilder, PermissionFlagsBits, ChannelType,
  SlashCommandBuilder, REST, Routes, Events, MessageFlags,
} = require('discord.js');

// ── Modules fonctionnalités existantes ──────────────────────────────────────

const quotatApi = require('./quotat-api');
const { linkCommand, handleLinkCommand } = require('./link');
const { gradeRoleCommand, handleGradeRoleCommand } = require('./grade-role');
const { syncRolesFromSite, syncGradeFromMember } = require('./grade-sync');
const { calculerRessources, formatResultat, rechercherItem, CRAFTS } = require('./craftCalculator');
const { trollCommand, handleTrollCommand } = require('./troll');
const { setupInvitation, setWelcomeChannel } = require('./invitation');
const { setupLeave, setLeaveChannel } = require('./leave');
const { adminCommand, vocalCommand, handleAdminCommand, handleVocalCommand, setupVocalTracking } = require('./admin');
const { packCommand, handlePackCommand, handlePackAutocomplete } = require('./pack');
const { commandeCommand, handleCommandeCommand, isCommandBlocked } = require('./commande');
const { handleSpamMessage } = require('./antispam');
const { musiqueCommand, handleMusiqueCommand } = require('./musique');

// ── Nouveaux modules (base SQLite, modération, niveaux, éco, auto-rôles) ───
const { getGuildConfig, setGuildConfig } = require('./database');
const { configCommand, handleConfigCommand } = require('./config');
const { warnCommand, handleWarnCommand, sendModLog } = require('./moderation');
const { niveauCommand, handleNiveauCommand, handleMessageXp, tickVoiceXp } = require('./niveaux');
const { syncActivity } = require('./sync-activity');
const { ecoCommand, handleEcoCommand } = require('./economie');
const { autoroleCommand, handleAutoroleCommand, handleAutoroleSelect } = require('./autorole');
const { handleGuildMemberAdd } = require('./antiraid');
const { profilCommand, handleProfilCommand } = require('./profil');
const { classementCommand, handleClassementCommand, handleClassementButton } = require('./classement');
const { agendaCommand, handleAgendaCommand, handleAgendaButton, checkAndSendH2Announcements } = require('./agenda');
const { syncPaladiumEvents } = require('./paladium-sync');
const { setupAfkVoiceTracker } = require('./afk-voice');

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
  ],
});

client.setMaxListeners(20);

setupInvitation(client);
setupLeave(client);
setupVocalTracking(client);
setupAfkVoiceTracker(client);

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;
const CHANNEL_ALERTES_ID = '1499791494465192109';
const CHANNEL_BOUTONS_ID = '1499791158552039585';
const DATA_DIR = fs.existsSync('/data') ? '/data' : __dirname;
const QUOTAT_DATA_FILE = path.join(DATA_DIR, 'quotats.json');
const QUOTAT_SHOW_PANEL_FILE = path.join(DATA_DIR, 'quotat-show-panel.json');
const ABSENCE_DATA_FILE = path.join(DATA_DIR, 'absences.json');
const QUOTAT_HISTORY_FILE = path.join(DATA_DIR, 'quotats-history.json');
const QUOTAT_VISIBLE_ROLE_ID = '1337260471736074351';

// ── Tickets ──────────────────────────────────────────────────────────────────
const TICKET_CATEGORY_ID = '1520901414497550376';
const TICKET_STAFF_ROLE = '1520901722564984923';
const TICKET_LOGS_ID = '1520901536828624916';

const openTickets = new Map(); // userId → channelId

// ── Helpers fichiers JSON (quotats / absences / historique) ────────────────
// NOTE : ces trois systèmes restent en JSON pour l'instant (migration SQLite
// prévue dans une passe ultérieure). Le reste des nouvelles fonctionnalités
// (config, warns, niveaux, éco, auto-rôles) utilise déjà SQLite via ./database.
function loadJson(filePath, label) {
  if (!fs.existsSync(filePath)) return {};
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (err) {
    console.error(`Erreur lecture ${label} :`, err);
    return {};
  }
}

function saveJson(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

const quotats = loadJson(QUOTAT_DATA_FILE, 'quotats.json');
const absences = loadJson(ABSENCE_DATA_FILE, 'absences.json');
// quotatShowPanels : { [guildId]: { channelId, messageId } }
const quotatShowPanels = loadJson(QUOTAT_SHOW_PANEL_FILE, 'quotat-show-panel.json');

function saveQuotats(data) { saveJson(QUOTAT_DATA_FILE, data); }
function saveAbsences(data) { saveJson(ABSENCE_DATA_FILE, data); }
function saveQuotatShowPanels() { saveJson(QUOTAT_SHOW_PANEL_FILE, quotatShowPanels); }

function loadQuotatHistory() { return loadJson(QUOTAT_HISTORY_FILE, 'quotats-history.json'); }
function saveQuotatHistory(data) { saveJson(QUOTAT_HISTORY_FILE, data); }

function archiveQuotat(guildId, quotat) {
  const history = loadQuotatHistory();
  if (!history[guildId]) history[guildId] = [];
  history[guildId].push({
    items: quotat.items,
    claimed: quotat.claimed,
    roleMembers: quotat.roleMembers || [],
    createdAt: quotat.createdAt,
    closedAt: new Date().toISOString(),
  });
  saveQuotatHistory(history);
}

function getItemName(itemId) {
  return CRAFTS[itemId]?.nom || itemId;
}

function normalizeClaimEntry(entry) {
  if (typeof entry === 'string') {
    return { name: entry, status: 'claimed', count: 1, pendingCount: 0 };
  }
  return {
    name: entry.name,
    status: ['ready', 'claimed', 'absent'].includes(entry.status) ? entry.status : 'claimed',
    duree: entry.duree,
    raison: entry.raison,
    count: entry.count || 1,
    pendingCount: entry.pendingCount || 0,
  };
}

function formatClaimEntry(entry) {
  const claim = normalizeClaimEntry(entry);
  const countText = ` x${claim.count || 1}`;
  const pendingText = claim.pendingCount > 0 ? ` | ⌛ +${claim.pendingCount} a confirmer` : '';
  if (claim.status === 'ready') return `⌛ ${claim.name}${countText}`;
  if (claim.status === 'absent') return `📅 ${claim.name} - absence (${claim.duree || 'duree inconnue'})`;
  return `✅ ${claim.name}${countText}${pendingText}`;
}

function buildQuotatSummary(quotat) {
  const groups = { claimed: [], ready: [], absent: [] };

  for (const entry of quotat.claimed) {
    const claim = normalizeClaimEntry(entry);
    if (claim.status === 'absent') groups.absent.push(claim);
    else if (claim.status === 'ready') groups.ready.push(claim);
    else groups.claimed.push(claim);
  }

  const formatNames = (entries, emptyText) =>
    entries.length
      ? entries.map(entry => {
        const pendingText = entry.pendingCount > 0 ? ` (⌛ +${entry.pendingCount} non confirme)` : '';
        return `• ${entry.name} x${entry.count || 1}${pendingText}`;
      }).join('\n')
      : emptyText;

  const absentLines = groups.absent.length
    ? groups.absent.map(entry => `• ${entry.name} - ${entry.duree || 'duree inconnue'}${entry.raison ? ` (${entry.raison})` : ''}`).join('\n')
    : '_Aucun absent confirme._';

  return new EmbedBuilder()
    .setTitle('Anarchy — Quotas • Résumé final')
    .setDescription(
      `**✅ Quota fait :**\n${formatNames(groups.claimed, '_Personne valide._')}\n\n` +
      `**⌛ Présents / quota prêt :**\n${formatNames(groups.ready, '_Personne en attente._')}\n\n` +
      `**📅 Absents confirmés :**\n${absentLines}`
    )
    .setColor(0x57f287)
    .setFooter({ text: `${groups.claimed.length} fait - ${groups.ready.length} present(s) - ${groups.absent.length} absent(s)` })
    .setTimestamp();
}

function findClaimIndex(quotat, playerName) {
  return quotat.claimed.findIndex(entry => normalizeClaimEntry(entry).name === playerName);
}

function canManageQuotat(memberPermissions) {
  return memberPermissions?.has(PermissionFlagsBits.Administrator) ||
    memberPermissions?.has(PermissionFlagsBits.ManageMessages);
}

async function refreshQuotatRoleMembers(guild, quotat) {
  await guild.members.fetch().catch(err => {
    console.error('Impossible de charger les membres du serveur :', err);
  });

  quotat.roleMembers = guild.members.cache
    .filter(member => member.roles.cache.has(QUOTAT_VISIBLE_ROLE_ID))
    .map(member => ({ id: member.id, name: member.displayName || member.user.username }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function formatQuotatRoleMembers(quotat) {
  const members = quotat.roleMembers || [];
  if (members.length === 0) return '_Aucun membre avec le role quota._';

  const visibleMembers = members.slice(0, 50);
  const lines = visibleMembers.map(member => `• <@${member.id}>`).join('\n');
  const remaining = members.length - visibleMembers.length;

  return remaining > 0 ? `${lines}\n_+${remaining} autre(s) membre(s)_` : lines;
}

function buildQuotatEmbed(quotat) {
  const itemLines = quotat.items.length
    ? quotat.items.map(item => `• **${item.quantite}x** ${getItemName(item.id)}`).join('\n')
    : '_Aucun item ajoute pour le moment._';

  const claimedLines = quotat.claimed.length
    ? quotat.claimed.map(formatClaimEntry).join('\n')
    : '_Personne n\'a encore valide son quota._';

  return new EmbedBuilder()
    .setTitle('Anarchy — Quotas')
    .setDescription(
      `**Items demandes :**\n${itemLines}\n\n` +
      `**Membres avec le role quota :**\n${formatQuotatRoleMembers(quotat)}\n\n` +
      `**Joueurs qui ont fait leur quota :**\n${claimedLines}`
    )
    .setColor(0xC1121F)
    .setFooter({ text: 'Clique sur le bouton quand ton quota est pret.' })
    .setTimestamp();
}

function buildQuotatRow() {
  return new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('quotat_ready').setLabel('✅  Quota prêt').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('quotat_close').setLabel('🔒  Fermer le quota').setStyle(ButtonStyle.Danger)
  );
}

// ── /quotat show — embed construit depuis l'API du site ───────────────────────
function buildShowEmbed(data) {
  const q = data.active_quota;
  const itemLines = (q.items && q.items.length)
    ? q.items.map(item => `• **${item.quantity}x** ${item.resource_name}`).join('\n')
    : '_Aucun item défini._';

  // Joueurs en attente (claimed mais pas encore validés)
  const pending = (data.claims || []).filter(c => c.status === 'pending' || c.status === 'claimed');
  const validated = (data.claims || []).filter(c => c.status === 'validated' || c.status === 'done');

  const pendingLines = pending.length
    ? pending.map(c => `• **${c.username}**`).join('\n')
    : '_Personne en attente._';

  const validatedLines = validated.length
    ? validated.map(c => `• **${c.username}**`).join('\n')
    : '_Personne valide._';

  const lastRefresh = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  return new EmbedBuilder()
    .setTitle(`📋 Anarchy — Quotas — Semaine n°${q.week_number}`)
    .addFields(
      { name: '📅 Période', value: `Du **${q.week_start}** au **${q.week_end}**`, inline: false },
      { name: '📦 Items à fournir', value: itemLines, inline: false },
      { name: '⌛ Joueurs en attente de validation', value: pendingLines, inline: false },
      { name: '✅ Quotas validés', value: validatedLines, inline: false },
    )
    .setColor(0xC1121F)
    .setFooter({ text: `Actualisation automatique • Dernière mise à jour : ${lastRefresh}` })
    .setTimestamp();
}

async function updateShowPanel(guild, panel) {
  try {
    const data = await quotatApi.listClaims();
    if (!data || !data.active_quota) return false;

    const channel = await guild.channels.fetch(panel.channelId).catch(() => null);
    if (!channel) return false;

    const message = await channel.messages.fetch(panel.messageId).catch(() => null);
    if (!message) return false;

    await message.edit({ embeds: [buildShowEmbed(data)], components: [buildQuotatRow()] });
    return true;
  } catch (err) {
    console.error('Erreur updateShowPanel :', err);
    return false;
  }
}

async function updateQuotatMessage(guild, quotat) {
  await refreshQuotatRoleMembers(guild, quotat);

  const channel = await guild.channels.fetch(quotat.channelId).catch(() => null);
  if (!channel) return false;

  const message = await channel.messages.fetch(quotat.messageId).catch(() => null);
  if (!message) return false;

  await message.edit({ embeds: [buildQuotatEmbed(quotat)], components: [buildQuotatRow()] });
  return true;
}

function getGuildAbsenceData(guildId) {
  if (!absences[guildId]) absences[guildId] = { panel: null, requests: [] };
  return absences[guildId];
}

function findAbsenceRequest(data, userId, status = null) {
  return data.requests.find(request => request.userId === userId && (!status || request.status === status));
}

function buildAbsenceEmbed(data) {
  const confirmed = data.requests.filter(request => request.status === 'confirmed');
  const pending = data.requests.filter(request => request.status === 'pending');

  const pendingLines = pending.length
    ? pending.map(request => `⌛ **${request.username}** - ${request.duree}\n  Raison: ${request.raison}`).join('\n')
    : '_Aucune absence en attente._';

  const confirmedLines = confirmed.length
    ? confirmed.map(request => `✅ **${request.username}** - ${request.duree}\n  Raison: ${request.raison}`).join('\n')
    : '_Aucune absence confirmee._';

  return new EmbedBuilder()
    .setTitle('Anarchy — Absences')
    .setDescription(`**En attente :**\n${pendingLines}\n\n**Confirmees :**\n${confirmedLines}`)
    .setColor(0xfee75c)
    .setFooter({ text: `${pending.length} en attente - ${confirmed.length} confirmee(s)` })
    .setTimestamp();
}

async function updateAbsencePanel(guild, data) {
  if (!data.panel) return false;

  const channel = await guild.channels.fetch(data.panel.channelId).catch(() => null);
  if (!channel) return false;

  const message = await channel.messages.fetch(data.panel.messageId).catch(() => null);
  if (!message) return false;

  await message.edit({ embeds: [buildAbsenceEmbed(data)] });
  return true;
}

async function addConfirmedAbsenceToQuotat(guild, absence) {
  const quotat = quotats[guild.id];
  if (!quotat) return false;

  const claimIndex = findClaimIndex(quotat, absence.username);
  const entry = { name: absence.username, status: 'absent', duree: absence.duree, raison: absence.raison };

  if (claimIndex === -1) quotat.claimed.push(entry);
  else quotat.claimed[claimIndex] = entry;

  saveQuotats(quotats);
  await updateQuotatMessage(guild, quotat);
  return true;
}

// ── Définitions des commandes slash ─────────────────────────────────────────
const craftCommand = new SlashCommandBuilder()
  .setName('craft')
  .setDescription('Calcule les ressources nécessaires pour crafter un item')
  .addStringOption(option => option.setName('item').setDescription("Nom de l'item à crafter").setRequired(true).setAutocomplete(true))
  .addIntegerOption(option => option.setName('quantite').setDescription('Quantité voulue (défaut : 1)').setMinValue(1));

const quotatCommand = new SlashCommandBuilder()
  .setName('quotat')
  .setDescription('Gere le quota du serveur')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand(sub => sub.setName('create').setDescription('Cree le panneau de quota dans ce salon'))
  .addSubcommand(sub => sub.setName('add').setDescription('Ajoute un item au quota')
    .addStringOption(o => o.setName('item').setDescription('Item depuis crafts.js').setRequired(true).setAutocomplete(true))
    .addIntegerOption(o => o.setName('quantite').setDescription('Quantite demandee').setRequired(true).setMinValue(1)))
  .addSubcommand(sub => sub.setName('remove').setDescription('Retire un item du quota')
    .addStringOption(o => o.setName('item').setDescription('Item a retirer').setRequired(true).setAutocomplete(true)))
  .addSubcommand(sub => sub.setName('remouve').setDescription('Retire un item du quota')
    .addStringOption(o => o.setName('item').setDescription('Item a retirer').setRequired(true).setAutocomplete(true)))
  .addSubcommand(sub => sub.setName('delete').setDescription('Supprime le quota actif'))
  .addSubcommand(sub => sub.setName('claim').setDescription('Valide le quota pour un joueur')
    .addIntegerOption(o => o.setName('nombre').setDescription('Nombre de quotas faits').setRequired(true).setMinValue(1))
    .addUserOption(o => o.setName('player').setDescription('Joueur qui a fait son quota')))
  .addSubcommand(sub => sub.setName('list').setDescription('Affiche les joueurs qui ont fait le quota actuel'))
  .addSubcommand(sub => sub.setName('show').setDescription('Affiche le quota actif créé depuis le site'))
  .addSubcommand(sub => sub.setName('historique').setDescription('Affiche les quotas déjà réalisés'));

const absenceCommand = new SlashCommandBuilder()
  .setName('absence')
  .setDescription('Gere les absences')
  .addSubcommand(sub => sub.setName('absence').setDescription('Declare une absence')
    .addStringOption(o => o.setName('duree').setDescription('Duree de ton absence').setRequired(true))
    .addStringOption(o => o.setName('raison').setDescription('Raison de ton absence').setRequired(true)))
  .addSubcommand(sub => sub.setName('list').setDescription('Cree le panneau des absences confirmees'))
  .addSubcommand(sub => sub.setName('confirm').setDescription('Confirme une absence en attente')
    .addUserOption(o => o.setName('player').setDescription('Joueur a confirmer').setRequired(true)))
  .addSubcommand(sub => sub.setName('attente').setDescription('Affiche les absences en attente'));

const setCommand = new SlashCommandBuilder()
  .setName('set')
  .setDescription('Configure le bot')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommandGroup(group => group.setName('invitation').setDescription('Configure les messages de bienvenue')
    .addSubcommand(sub => sub.setName('salon').setDescription('Definit le salon des messages de bienvenue')
      .addChannelOption(o => o.setName('salon').setDescription('Salon ou envoyer les messages de bienvenue').setRequired(true).addChannelTypes(ChannelType.GuildText))))
  .addSubcommandGroup(group => group.setName('activity').setDescription('Configure les activités')
    .addSubcommand(sub => sub.setName('salon').setDescription('Definit le salon des activités')
      .addChannelOption(o => o.setName('salon').setDescription('Salon ou envoyer les activités').setRequired(true).addChannelTypes(ChannelType.GuildText))));

const farmCommand = new SlashCommandBuilder()
  .setName('farm')
  .setDescription('Crée une activité de type Farm')
  .addStringOption(o => o.setName('titre').setDescription("Titre de l'activité").setRequired(true))
  .addStringOption(o => o.setName('date').setDescription('Date de l\'activité (AAAA-MM-JJ)').setRequired(true))
  .addStringOption(o => o.setName('heure').setDescription('Heure de l\'activité (HH:MM)').setRequired(true))
  .addStringOption(o => o.setName('description').setDescription("Description de l'activité").setRequired(false))
  .addIntegerOption(o => o.setName('recompense').setDescription('Récompense en PP (Points de Participation)').setRequired(false));

const pvpCommand = new SlashCommandBuilder()
  .setName('pvp')
  .setDescription('Crée une activité de type PvP')
  .addStringOption(o => o.setName('titre').setDescription("Titre de l'activité").setRequired(true))
  .addStringOption(o => o.setName('date').setDescription('Date de l\'activité (AAAA-MM-JJ)').setRequired(true))
  .addStringOption(o => o.setName('heure').setDescription('Heure de l\'activité (HH:MM)').setRequired(true))
  .addStringOption(o => o.setName('description').setDescription("Description de l'activité").setRequired(false))
  .addIntegerOption(o => o.setName('recompense').setDescription('Récompense en PP (Points de Participation)').setRequired(false));

const technologieCommand = new SlashCommandBuilder()
  .setName('technologie')
  .setDescription('Crée une activité de type technologie')
  .addStringOption(o => o.setName('titre').setDescription("Titre de l'activité").setRequired(true))
  .addStringOption(o => o.setName('date').setDescription('Date de l\'activité (AAAA-MM-JJ)').setRequired(true))
  .addStringOption(o => o.setName('heure').setDescription('Heure de l\'activité (HH:MM)').setRequired(true))
  .addStringOption(o => o.setName('description').setDescription("Description de l'activité").setRequired(false))
  .addIntegerOption(o => o.setName('recompense').setDescription('Récompense en PP (Points de Participation)').setRequired(false));

const leaveCommand = new SlashCommandBuilder()
  .setName('leave')
  .setDescription('Configure les messages de depart')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand(sub => sub.setName('salon').setDescription('Definit le salon des messages de depart')
    .addChannelOption(o => o.setName('salon').setDescription('Salon ou envoyer les messages de depart').setRequired(true).addChannelTypes(ChannelType.GuildText)));

const resetCommand = new SlashCommandBuilder()
  .setName('reset')
  .setDescription('Réinitialise toutes les données Anarchy')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addStringOption(o => o.setName('confirmation').setDescription('Écris CONFIRMER').setRequired(true));

async function enregistrerCommandes() {
  const rest = new REST({ version: '10' }).setToken(TOKEN);
  try {
    await rest.put(Routes.applicationCommands(CLIENT_ID), {
      body: [
        craftCommand.toJSON(), trollCommand.toJSON(), quotatCommand.toJSON(), absenceCommand.toJSON(),
        setCommand.toJSON(), leaveCommand.toJSON(), adminCommand.toJSON(), vocalCommand.toJSON(),
        packCommand.toJSON(), commandeCommand.toJSON(), musiqueCommand.toJSON(),
        configCommand.toJSON(), warnCommand.toJSON(), niveauCommand.toJSON(),
        ecoCommand.toJSON(), autoroleCommand.toJSON(), linkCommand.toJSON(), gradeRoleCommand.toJSON(),
        farmCommand.toJSON(), pvpCommand.toJSON(), technologieCommand.toJSON(), profilCommand.toJSON(),
        classementCommand.toJSON(), agendaCommand.toJSON(), resetCommand.toJSON()
      ],
    });
    console.log('✅ Toutes les commandes ont été enregistrées.');
  } catch (err) {
    console.error('Erreur enregistrement commande :', err);
  }
}

// ── Ready ────────────────────────────────────────────────────────────────────
client.once(Events.ClientReady, async () => {
  console.log(`Anarchy connecté en tant que ${client.user.tag}`);
  enregistrerCommandes();

  for (const [guildId, quotat] of Object.entries(quotats)) {
    if (quotat.closed) continue;
    const guild = await client.guilds.fetch(guildId).catch(() => null);
    if (!guild) continue;
    await updateQuotatMessage(guild, quotat).catch(err => console.error('Erreur refresh quota au demarrage :', err));
  }
  saveQuotats(quotats);

  // Refresh les panneaux /quotat show au démarrage
  for (const [guildId, panel] of Object.entries(quotatShowPanels)) {
    const guild = await client.guilds.fetch(guildId).catch(() => null);
    if (!guild) continue;
    const ok = await updateShowPanel(guild, panel).catch(err => {
      console.error('Erreur refresh show panel au démarrage :', err);
      return false;
    });
    if (!ok) {
      delete quotatShowPanels[guildId];
    }
  }
  saveQuotatShowPanels();

  // Tick XP vocal : ajoute de l'XP à tous les membres actuellement en vocal
  setInterval(() => {
    for (const guild of client.guilds.cache.values()) {
      const activeMembers = guild.members.cache.filter(
        m => m.voice.channel && !m.user.bot && !m.voice.selfDeaf && !m.voice.deaf
      );
      tickVoiceXp(guild, [...activeMembers.values()]).catch(err => console.error('Erreur XP vocal :', err));
    }
  }, 60_000);

  // ── Auto-refresh des panneaux /quotat show (toutes les 2 minutes) ───────────
  setInterval(async () => {
    for (const [guildId, panel] of Object.entries(quotatShowPanels)) {
      const guild = client.guilds.cache.get(guildId) || await client.guilds.fetch(guildId).catch(() => null);
      if (!guild) continue;
      const ok = await updateShowPanel(guild, panel);
      if (!ok) {
        // Le message n'existe plus, on nettoie
        delete quotatShowPanels[guildId];
        saveQuotatShowPanels();
      }
    }
  }, 2 * 60_000);

  // ── Annonces automatiques des événements Agenda (H-2) ────────────────────────
  checkAndSendH2Announcements(client);
  setInterval(() => {
    checkAndSendH2Announcements(client);
  }, 60_000);

  // ── Synchronisation automatique des événements Agenda (API + Planning officiel) ──
  syncPaladiumEvents()
    .then(res => console.log(`[Agenda Sync] Auto-sync terminée : ${res.imported} importé(s), ${res.skipped} ignoré(s)`))
    .catch(err => console.error('[Agenda Sync] Erreur :', err.message));

  setInterval(() => {
    syncPaladiumEvents()
      .then(res => console.log(`[Agenda Sync] Auto-sync terminée : ${res.imported} importé(s), ${res.skipped} ignoré(s)`))
      .catch(err => console.error('[Agenda Sync] Erreur :', err.message));
  }, 60 * 60_000);

  // Synchronise le temps vocal + nb de messages vers le site (classement Vocal/Messages)
  syncActivity().catch(err => console.error('Erreur sync activité (site) :', err));
  setInterval(() => {
    syncActivity().catch(err => console.error('Erreur sync activité (site) :', err));
  }, 5 * 60_000);

  // Synchronise les rôles Discord à partir du grade défini sur le site
  syncRolesFromSite(client).catch(err => console.error('Erreur sync rôles (site → Discord) :', err));
  setInterval(() => {
    syncRolesFromSite(client).catch(err => console.error('Erreur sync rôles (site → Discord) :', err));
  }, 5 * 60_000);
});

client.on('guildMemberUpdate', async (oldMember, newMember) => {
  const hadRole = oldMember.roles.cache.has(QUOTAT_VISIBLE_ROLE_ID);
  const hasRole = newMember.roles.cache.has(QUOTAT_VISIBLE_ROLE_ID);
  if (hadRole !== hasRole) {
    const quotat = quotats[newMember.guild.id];
    if (quotat && !quotat.closed) {
      await updateQuotatMessage(newMember.guild, quotat);
      saveQuotats(quotats);
    }
  }

  syncGradeFromMember(oldMember, newMember).catch(err => console.error('Erreur sync grade (Discord → site) :', err));
});

// ── Anti-raid ────────────────────────────────────────────────────────────────
client.on('guildMemberAdd', (member) => {
  handleGuildMemberAdd(member).catch(err => console.error('Erreur anti-raid :', err));
});

// ── Messages (anti-spam, XP, panneaux !base / !ticket) ─────────────────────
client.on('messageCreate', async (message) => {
  if (message.author.bot) return;
  if (await handleSpamMessage(message)) return;

  handleMessageXp(message).catch(err => console.error('Erreur XP message :', err));

  if (message.content.toLowerCase() === '!base') {
    if (message.channel.id !== CHANNEL_BOUTONS_ID) return;

    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('raid_alert').setLabel('🚨  ON SE FAIT PILLER !').setStyle(ButtonStyle.Danger),
      new ButtonBuilder().setCustomId('base_ok').setLabel('✅  Base en sécurité').setStyle(ButtonStyle.Success)
    );

    const embed = new EmbedBuilder()
      .setTitle('🐰 Anarchy — Panneau de contrôle')
      .setDescription(
        '**🚨 ON SE FAIT PILLER !** → alerte @everyone dans #Logs-BC\n' +
        '**✅ Base en sécurité** → check-point calme dans #Logs-BC (sans mention)'
      )
      .setColor(0xC1121F)
      .setFooter({ text: 'Clique sur le bon bouton selon la situation !' });

    await message.channel.send({ embeds: [embed], components: [row] });
  }

  if (message.content.toLowerCase() === '!ticket') {
    const row = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('open_ticket').setLabel('🎫  Ouvrir un ticket').setStyle(ButtonStyle.Primary)
    );

    const embed = new EmbedBuilder()
      .setTitle('『 Recrutement Anarchy 』')
      .setDescription(
        'Si tu souhaites rejoindre Anarchy, tu es au bon endroit !\n' +
        'Clique sur le bouton ci-dessous pour ouvrir un ticket et soumettre ta candidature.\n\n' +
        "**Rappel :** Pour postuler dans Anarchy, un âge minimum de **17 ans** et une connaissance de base de **Paladium** sont requis.\n\n" +
        'Si une candidature est bâclée ou contient des questions sans réponse, le staff se réserve le droit de rejeter la candidature immédiatement.'
      )
      .setColor(0xC1121F)
      .setFooter({ text: 'Un seul ticket à la fois par personne.' });

    await message.channel.send({ embeds: [embed], components: [row] });
  }
});
// ── /link ────────────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (interaction.isButton()) {
    let handled = await handleClassementButton(interaction);
    if (handled) return;

    handled = await handleAgendaButton(interaction);
    if (handled) return;

    if (interaction.customId.startsWith('activity_signup_')) {
      await interaction.deferReply({ ephemeral: true });
      const activityId = interaction.customId.replace('activity_signup_', '');
      const quotatApi = require('./quotat-api');
      try {
        const res = await quotatApi.signupActivity(activityId, interaction.user.id);
        if (res.error) {
          return interaction.editReply(`❌ ${res.error}`);
        }
        return interaction.editReply('✅ Inscription validée avec succès !');
      } catch (err) {
        console.error('Erreur inscription activité :', err);
        return interaction.editReply(`❌ ${err.apiError || err.message || "Une erreur est survenue lors de l'inscription."}`);
      }
    }
  }

  if (!interaction.isChatInputCommand() || interaction.commandName !== 'link') return;
  await handleLinkCommand(interaction).catch(err => {
    console.error('Erreur /link :', err);
    if (!interaction.replied) interaction.reply({ content: '❌ Une erreur est survenue.', ephemeral: true }).catch(() => {});
  });
});

// ── /grade-role ──────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'grade-role') return;
  await handleGradeRoleCommand(interaction).catch(err => {
    console.error('Erreur /grade-role :', err);
    if (!interaction.replied) interaction.reply({ content: '❌ Une erreur est survenue.', ephemeral: true }).catch(() => {});
  });
});

// ── /profil ──────────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'profil') return;
  await handleProfilCommand(interaction).catch(err => {
    console.error('Erreur /profil :', err);
    if (!interaction.replied) interaction.reply({ content: '❌ Une erreur est survenue.', ephemeral: true }).catch(() => {});
  });
});

// ── /classement ──────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'classement') return;
  await handleClassementCommand(interaction).catch(err => {
    console.error('Erreur /classement :', err);
    if (!interaction.replied) interaction.reply({ content: '❌ Une erreur est survenue.', ephemeral: true }).catch(() => {});
  });
});

// ── /agenda ──────────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'agenda') return;
  await handleAgendaCommand(interaction).catch(err => {
    console.error('Erreur /agenda :', err);
    if (!interaction.replied) interaction.reply({ content: '❌ Une erreur est survenue.', ephemeral: true }).catch(() => {});
  });
});

// ── /set invitation salon ────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'set') return;

  if (!canManageQuotat(interaction.memberPermissions)) {
    return interaction.reply({ content: '❌ Commande reservee aux admins/modos.', flags: MessageFlags.Ephemeral });
  }

  const group = interaction.options.getSubcommandGroup();
  const subcommand = interaction.options.getSubcommand();

  if (group === 'invitation' && subcommand === 'salon') {
    const channel = interaction.options.getChannel('salon');
    if (!channel || !channel.isTextBased()) {
      return interaction.reply({ content: '❌ Choisis un salon texte valide.', flags: MessageFlags.Ephemeral });
    }
    setWelcomeChannel(interaction.guildId, channel.id);
    return interaction.reply({ content: `✅ Salon d'invitation defini sur ${channel}.`, flags: MessageFlags.Ephemeral });
  }

  if (group === 'activity' && subcommand === 'salon') {
    const channel = interaction.options.getChannel('salon');
    if (!channel || !channel.isTextBased()) {
      return interaction.reply({ content: '❌ Choisis un salon texte valide.', flags: MessageFlags.Ephemeral });
    }
    setGuildConfig(interaction.guildId, { activity_channel_id: channel.id });
    return interaction.reply({ content: `✅ Salon des activités defini sur ${channel}.`, flags: MessageFlags.Ephemeral });
  }
});

// ── /farm, /pvp, /technologie ──────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;
  const cmd = interaction.commandName;
  if (cmd !== 'farm' && cmd !== 'pvp' && cmd !== 'technologie') return;

  if (!canManageQuotat(interaction.memberPermissions)) {
    return interaction.reply({ content: '❌ Commande reservee aux admins/modos.', flags: MessageFlags.Ephemeral });
  }

  await interaction.deferReply({ ephemeral: true });

  const titre = interaction.options.getString('titre');
  const date = interaction.options.getString('date');
  const heure = interaction.options.getString('heure');
  const desc = interaction.options.getString('description') || '';
  const recompense = interaction.options.getInteger('recompense') || 0;

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return interaction.editReply({ content: '❌ Le format de la date doit être AAAA-MM-JJ (ex: 2026-07-15).' });
  }

  if (!/^\d{2}:\d{2}$/.test(heure)) {
    return interaction.editReply({ content: '❌ Le format de l\'heure doit être HH:MM (ex: 18:00).' });
  }

  const API_BASE = process.env.NEXUS_API_URL || 'http://localhost:8080';
  const BOT_API_KEY = process.env.BOT_API_KEY;

  try {
    const res = await fetch(`${API_BASE}/api/bot/activities`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bot-key': BOT_API_KEY
      },
      body: JSON.stringify({
        event_date: date,
        event_time: heure,
        type: cmd === 'farm' ? 'Farm' : cmd === 'pvp' ? 'PvP' : 'technologie',
        title: titre,
        description: desc,
        reward_pp: recompense
      })
    });

    const data = await res.json();
    if (!res.ok) {
      return interaction.editReply({ content: `❌ Erreur lors de la création : ${data.error || 'Erreur inconnue'}` });
    }

    return interaction.editReply({ content: `✅ Activité **${titre}** (${cmd}) créée avec succès !` });
  } catch (err) {
    console.error('Erreur creation activite via bot :', err);
    return interaction.editReply({ content: '❌ Impossible de contacter le serveur de l\'application.' });
  }
});

// ── /leave salon ──────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'leave') return;

  if (!canManageQuotat(interaction.memberPermissions)) {
    return interaction.reply({ content: '❌ Commande reservee aux admins/modos.', flags: MessageFlags.Ephemeral });
  }

  if (interaction.options.getSubcommand() === 'salon') {
    const channel = interaction.options.getChannel('salon');
    if (!channel || !channel.isTextBased()) {
      return interaction.reply({ content: '❌ Choisis un salon texte valide.', flags: MessageFlags.Ephemeral });
    }
    setLeaveChannel(interaction.guildId, channel.id);
    return interaction.reply({ content: `✅ Salon de depart defini sur ${channel}.`, flags: MessageFlags.Ephemeral });
  }
});

// ── /admin ────────────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'reset') return;
  if (interaction.options.getString('confirmation') !== 'CONFIRMER') {
    return interaction.reply({ content: '❌ Écris exactement `CONFIRMER` pour exécuter le reset.', flags: MessageFlags.Ephemeral });
  }
  try {
    const apiBase = process.env.NEXUS_API_URL || 'http://localhost:8080';
    const res = await fetch(`${apiBase}/api/bot/admin/reset-all`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-bot-key': process.env.BOT_API_KEY },
      body: JSON.stringify({ confirmation: 'CONFIRMER' }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return interaction.reply({ content: `❌ ${data.error || 'Reset impossible'}`, flags: MessageFlags.Ephemeral });
    return interaction.reply({ content: '✅ Reset global Anarchy terminé.', flags: MessageFlags.Ephemeral });
  } catch (error) {
    return interaction.reply({ content: '❌ Impossible de contacter le site Anarchy.', flags: MessageFlags.Ephemeral });
  }
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'admin') return;
  await handleAdminCommand(interaction).catch(err => {
    console.error('Erreur /admin :', err);
    if (!interaction.replied) interaction.reply({ content: '❌ Une erreur est survenue.', ephemeral: true }).catch(() => {});
  });
});

// ── /vocal ────────────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'vocal') return;
  if (isCommandBlocked(interaction)) return;
  await handleVocalCommand(interaction).catch(err => {
    console.error('Erreur /vocal :', err);
    if (!interaction.replied) interaction.reply({ content: '❌ Une erreur est survenue.', ephemeral: true }).catch(() => {});
  });
});

// ── Autocomplete (craft / quotat / pack) ─────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isAutocomplete()) return;

  if (interaction.commandName === 'craft' || interaction.commandName === 'quotat') {
    const saisie = interaction.options.getFocused();
    const resultats = rechercherItem(saisie).slice(0, 25);
    await interaction.respond(resultats.map(r => ({ name: r.nom || r.id, value: r.id })));
  }

  if (interaction.commandName === 'pack') {
    await handlePackAutocomplete(interaction);
  }
});

// ── /pack ─────────────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'pack') return;
  if (isCommandBlocked(interaction)) return;
  await handlePackCommand(interaction).catch(err => {
    console.error('Erreur /pack :', err);
    if (!interaction.replied) interaction.reply({ content: '❌ Une erreur est survenue.', ephemeral: true }).catch(() => {});
  });
});

// ── /commande ─────────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'commande') return;
  await handleCommandeCommand(interaction).catch(err => {
    console.error('Erreur /commande :', err);
    if (!interaction.replied) interaction.reply({ content: '❌ Une erreur est survenue.', ephemeral: true }).catch(() => {});
  });
});

// ── /craft ────────────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'craft') return;
  if (isCommandBlocked(interaction)) return;

  const itemId = interaction.options.getString('item');
  const quantite = interaction.options.getInteger('quantite') || 1;
  const resultat = calculerRessources(itemId, quantite);
  await interaction.reply(formatResultat(resultat));
});

// ── /quotat ───────────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'quotat') return;
  if (isCommandBlocked(interaction)) return;

  const subcommand = interaction.options.getSubcommand();

  try {
    if (subcommand === 'create') {
      // Simplifié : items ajoutés ensuite via /quotat add
      const now = new Date();
      const weekNumber = Math.ceil((((now - new Date(now.getFullYear(), 0, 1)) / 86400000) + new Date(now.getFullYear(), 0, 1).getDay() + 1) / 7);
      const start = now.toISOString().slice(0, 10);
      const end = new Date(now.getTime() + 7 * 86400000).toISOString().slice(0, 10);

      await quotatApi.createQuota(weekNumber, start, end, [{ resource_name: 'placeholder', quantity: 1 }]);
      await quotatApi.removeItem('placeholder');

      return interaction.reply({ content: '✅ Quota créé sur le site. Ajoute des items avec `/quotat add`.', flags: MessageFlags.Ephemeral });
    }

    if (subcommand === 'add') {
      const itemId = interaction.options.getString('item');
      const quantite = interaction.options.getInteger('quantite');
      const nomItem = getItemName(itemId);
      await quotatApi.addItem(nomItem, quantite);
      return interaction.reply({ content: `✅ Ajouté au quota : **${quantite}x ${nomItem}**.`, flags: MessageFlags.Ephemeral });
    }

    if (subcommand === 'remove' || subcommand === 'remouve') {
      const itemId = interaction.options.getString('item');
      const nomItem = getItemName(itemId);
      await quotatApi.removeItem(nomItem);
      return interaction.reply({ content: `✅ Item retiré du quota : **${nomItem}**.`, flags: MessageFlags.Ephemeral });
    }

    if (subcommand === 'delete') {
      await quotatApi.deleteActive();
      return interaction.reply({ content: '✅ Quota supprimé.', flags: MessageFlags.Ephemeral });
    }

    if (subcommand === 'claim') {
      const player = interaction.options.getUser('player') || interaction.user;
      await quotatApi.validate(player.id);
      return interaction.reply({ content: `✅ ${player.username} marqué comme quota validé.`, flags: MessageFlags.Ephemeral });
    }

    if (subcommand === 'list') {
      const data = await quotatApi.listClaims();
      if (!data.active_quota) {
        return interaction.reply({ content: '❌ Aucun quota actif.', flags: MessageFlags.Ephemeral });
      }
      const lines = data.claims.length
        ? data.claims.map((c, i) => `${i + 1}. **${c.username}** — ${c.status}`).join('\n')
        : '_Personne n\'a encore déclaré._';
      const embed = new EmbedBuilder()
        .setTitle(`Anarchy — Quotas — n°${data.active_quota.week_number}`)
        .setDescription(lines)
        .setColor(0xC1121F)
        .setTimestamp();
      return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }

    if (subcommand === 'show') {
      // Récupère les données depuis l'API du site
      const data = await quotatApi.listClaims();
      if (!data || !data.active_quota) {
        return interaction.reply({ content: '❌ Aucun quota actif trouvé sur le site.', flags: MessageFlags.Ephemeral });
      }

      // Supprime l'ancien panneau show s'il existe
      const existingPanel = quotatShowPanels[interaction.guildId];
      if (existingPanel) {
        try {
          const oldChannel = await interaction.guild.channels.fetch(existingPanel.channelId).catch(() => null);
          if (oldChannel) {
            const oldMessage = await oldChannel.messages.fetch(existingPanel.messageId).catch(() => null);
            if (oldMessage) await oldMessage.delete().catch(() => null);
          }
        } catch (_) { /* ancien message déjà supprimé */ }
      }

      // Poste le nouveau panneau public avec boutons
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const message = await interaction.channel.send({
        embeds: [buildShowEmbed(data)],
        components: [buildQuotatRow()],
      });

      // Sauvegarde la référence du panneau
      quotatShowPanels[interaction.guildId] = {
        channelId: interaction.channelId,
        messageId: message.id,
      };
      saveQuotatShowPanels();

      return interaction.editReply({ content: '✅ Panneau quota affiché et activé (auto-actualisation toutes les 2 min).' });
    }
  } catch (err) {
    console.error('Erreur /quotat (API site) :', err);
    return interaction.reply({ content: `❌ ${err.message}`, flags: MessageFlags.Ephemeral });
  }
});

// ── /absence ──────────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'absence') return;
  if (isCommandBlocked(interaction)) return;

  const guildId = interaction.guildId;
  const subcommand = interaction.options.getSubcommand();
  const data = getGuildAbsenceData(guildId);

  if (subcommand !== 'absence' && !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
    return interaction.reply({ content: '❌ Commande reservee aux admins/modos.', flags: MessageFlags.Ephemeral });
  }

  if (subcommand === 'absence') {
    const duree = interaction.options.getString('duree');
    const raison = interaction.options.getString('raison');
    const existingPending = findAbsenceRequest(data, interaction.user.id, 'pending');

    if (existingPending) {
      existingPending.duree = duree;
      existingPending.raison = raison;
      existingPending.createdAt = new Date().toISOString();
    } else {
      data.requests.push({
        userId: interaction.user.id, username: interaction.user.username, duree, raison,
        status: 'pending', createdAt: new Date().toISOString(),
      });
    }

    saveAbsences(absences);
    await updateAbsencePanel(interaction.guild, data);

    return interaction.reply({
      content: '✅ Absence envoyee aux modos. Elle sera affichee sur le quota apres confirmation.',
      flags: MessageFlags.Ephemeral,
    });
  }

  if (subcommand === 'list') {
    const message = await interaction.channel.send({ embeds: [buildAbsenceEmbed(data)] });
    data.panel = { channelId: interaction.channelId, messageId: message.id };
    saveAbsences(absences);
    return interaction.reply({ content: '✅ Panneau des absences cree.', flags: MessageFlags.Ephemeral });
  }

  if (subcommand === 'attente') {
    const pending = data.requests.filter(request => request.status === 'pending');
    const lines = pending.length
      ? pending.map((request, index) => `${index + 1}. **${request.username}** - ${request.duree}\nRaison: ${request.raison}`).join('\n')
      : '_Aucune absence en attente._';

    const embed = new EmbedBuilder()
      .setTitle('Absences en attente')
      .setDescription(lines)
      .setColor(0xffa500)
      .setFooter({ text: `${pending.length} demande(s) en attente` })
      .setTimestamp();

    return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
  }

  if (subcommand === 'confirm') {
    const player = interaction.options.getUser('player');
    const request = findAbsenceRequest(data, player.id, 'pending');

    if (!request) {
      return interaction.reply({ content: `❌ Aucune absence en attente pour ${player.username}.`, flags: MessageFlags.Ephemeral });
    }

    request.status = 'confirmed';
    request.confirmedBy = interaction.user.id;
    request.confirmedAt = new Date().toISOString();

    await addConfirmedAbsenceToQuotat(interaction.guild, request);
    await updateAbsencePanel(interaction.guild, data);
    saveAbsences(absences);

    return interaction.reply({ content: `✅ Absence de ${player.username} confirmee et ajoutee au quota.`, flags: MessageFlags.Ephemeral });
  }
});

// ── /troll ────────────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'troll') return;
  if (isCommandBlocked(interaction)) return;
  await handleTrollCommand(interaction);
});

// ── /musique ──────────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand() || interaction.commandName !== 'musique') return;
  if (isCommandBlocked(interaction)) return;
  await handleMusiqueCommand(interaction);
});

// ── Nouveaux modules : /config /warn /niveau /eco /autorole ────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  const handlers = {
    config: handleConfigCommand,
    warn: handleWarnCommand,
    niveau: handleNiveauCommand,
    eco: handleEcoCommand,
    autorole: handleAutoroleCommand,
  };

  const handler = handlers[interaction.commandName];
  if (!handler) return;

  await handler(interaction).catch(err => {
    console.error(`Erreur /${interaction.commandName} :`, err);
    if (!interaction.replied && !interaction.deferred) {
      interaction.reply({ content: '❌ Une erreur est survenue.', flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  });
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isStringSelectMenu()) return;
  await handleAutoroleSelect(interaction).catch(err => console.error('Erreur select auto-rôle :', err));
});

// ── Boutons ───────────────────────────────────────────────────────────────────
client.on('interactionCreate', async (interaction) => {
  if (!interaction.isButton()) return;

  const alertChannel = client.channels.cache.get(CHANNEL_ALERTES_ID);
  const user = interaction.user;
  const now = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

if (interaction.customId === 'quotat_ready') {
  try {
    await quotatApi.claim(interaction.user.id);
    return interaction.reply({ content: '✅ Ton quota est déclaré, en attente de validation.', flags: MessageFlags.Ephemeral });
  } catch (err) {
    return interaction.reply({ content: `❌ ${err.message}`, flags: MessageFlags.Ephemeral });
  }

    const claimIndex = findClaimIndex(activeQuotat, user.username);

    if (claimIndex === -1) {
      activeQuotat.claimed.push({ name: user.username, status: 'ready', count: 1, pendingCount: 0 });
    } else {
      const currentClaim = normalizeClaimEntry(activeQuotat.claimed[claimIndex]);
      if (currentClaim.status === 'claimed') {
        activeQuotat.claimed[claimIndex] = { ...currentClaim, name: user.username, pendingCount: (currentClaim.pendingCount || 0) + 1 };
      } else {
        activeQuotat.claimed[claimIndex] = { ...currentClaim, name: user.username, status: 'ready', count: (currentClaim.count || 1) + 1 };
      }
    }

    saveQuotats(quotats);
    await updateQuotatMessage(interaction.guild, activeQuotat);
    return interaction.reply({ content: '✅ Ton quota est marque comme pret.', flags: MessageFlags.Ephemeral });
  }

  // Fermeture du quota — bloc unique (l'ancien doublon mort a été supprimé)
  if (interaction.customId === 'quotat_close') {
    const activeQuotat = quotats[interaction.guildId];

    if (!activeQuotat || activeQuotat.messageId !== interaction.message.id) {
      return interaction.reply({ content: "❌ Ce quota n'est plus actif.", flags: MessageFlags.Ephemeral });
    }
    if (!canManageQuotat(interaction.memberPermissions)) {
      return interaction.reply({ content: '❌ Seuls les modos/admins peuvent fermer le quota.', flags: MessageFlags.Ephemeral });
    }
    if (activeQuotat.closed) {
      return interaction.reply({ content: '❌ Ce quota est deja ferme.', flags: MessageFlags.Ephemeral });
    }

    activeQuotat.closed = true;
    activeQuotat.closedBy = interaction.user.id;
    activeQuotat.closedAt = new Date().toISOString();

    await interaction.message.edit({ embeds: [buildQuotatEmbed(activeQuotat)], components: [] });
    await interaction.channel.send({ content: '@everyone', embeds: [buildQuotatSummary(activeQuotat)] });

    archiveQuotat(interaction.guildId, activeQuotat);
    delete quotats[interaction.guildId];
    saveQuotats(quotats);

    return interaction.reply({ content: '✅ Quota ferme et resume envoye. Le quota est archivé.', flags: MessageFlags.Ephemeral });
  }

  if (interaction.customId === 'raid_alert') {
    const alertEmbed = new EmbedBuilder()
      .setTitle('🚨  RAID EN COURS !')
      .setDescription(
        `**La base est en train d'être pillée !**\n\n> Signalé par **${user.username}** à **${now}**\n\n⚔️ Connectez-vous et défendez la base !`
      )
      .setColor(0xff0000)
      .setTimestamp();

    await alertChannel.send({ content: '@everyone', embeds: [alertEmbed] });
    await interaction.reply({ content: '✅ Alerte envoyée dans #Logs-BC !', flags: MessageFlags.Ephemeral });
  }

  if (interaction.customId === 'base_ok') {
    const okEmbed = new EmbedBuilder()
      .setTitle('✅  Check-point — Base sécurisée')
      .setDescription(`La base est **sous contrôle**.\n\n> Vérifié par **${user.username}** à **${now}**\n\n😌 Rien à signaler pour l'instant.`)
      .setColor(0x57f287)
      .setTimestamp();

    await alertChannel.send({ embeds: [okEmbed] });
    await interaction.reply({ content: '✅ Check-point envoyé dans #Logs-BC !', flags: MessageFlags.Ephemeral });
  }

  if (interaction.customId === 'open_ticket') {
    if (openTickets.has(user.id)) {
      const existing = interaction.guild.channels.cache.get(openTickets.get(user.id));
      if (existing) {
        return interaction.reply({ content: `❌ Tu as déjà un ticket ouvert : ${existing}`, flags: MessageFlags.Ephemeral });
      }
    }

    const ticketChannel = await interaction.guild.channels.create({
      name: `ticket-${user.username}`,
      type: ChannelType.GuildText,
      parent: TICKET_CATEGORY_ID,
      permissionOverwrites: [
        { id: interaction.guild.id, deny: [PermissionFlagsBits.ViewChannel] },
        { id: user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] },
        { id: TICKET_STAFF_ROLE, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageMessages] },
        { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ManageChannels, PermissionFlagsBits.ReadMessageHistory] },
      ],
    });

    openTickets.set(user.id, ticketChannel.id);

    const closeRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId('close_ticket').setLabel('🔒  Fermer le ticket').setStyle(ButtonStyle.Danger)
    );

    const ticketEmbed = new EmbedBuilder()
      .setTitle(`🎫 Ticket de ${user.username}`)
      .setDescription(
        `Bienvenue ${user} !\n\n『 Recrutement Anarchy 』\nPour être recruté, il vous faut répondre aux questions suivantes :\n\n` +
        `- Quel est ton pseudo in-game ?\n\n- Parle-nous un peu de toi, IRL et sur Paladium\n\n- As-tu déjà fait partie d'une faction ?\n\n` +
        `- Si oui, laquelle et pourquoi l'as-tu quittée ?\n\n- Tu te considères comme quel type de joueur sur Paladium ?\n\n` +
        `- Quels sont tes horaires de jeu ?\n\n- Possèdes-tu un grade ? Si oui, lequel ?\n\n` +
        `- De 1 à 10, tu dirais que tu es plutôt débutant (1) ou exceptionnel (10) sur le jeu ?\n\n- Quels sont tes niveaux de métiers ?\n\n` +
        `- Pourquoi as-tu choisi notre faction ?\n\n- Comment est-ce que tu l'as connue ?\n\n- Pourquoi on devrait te choisir toi et pas un autre ?\n\n` +
        `- Tu peux rajouter ici des informations sur toi, nous poser des questions...`
      )
      .setColor(0xC1121F)
      .setTimestamp()
      .setFooter({ text: `Ticket ouvert par ${user.username}` });

    await ticketChannel.send({ content: `${user} | <@&${TICKET_STAFF_ROLE}>`, embeds: [ticketEmbed], components: [closeRow] });
    await interaction.reply({ content: `✅ Ton ticket a été ouvert : ${ticketChannel}`, flags: MessageFlags.Ephemeral });
  }

  if (interaction.customId === 'close_ticket') {
    const channel = interaction.channel;

    if (!channel.name.startsWith('ticket-')) {
      return interaction.reply({ content: "❌ Ce n'est pas un salon ticket.", flags: MessageFlags.Ephemeral });
    }

    await interaction.reply({ content: '🔒 Fermeture du ticket en cours...' });

    let transcriptText = `📋 TRANSCRIPT — ${channel.name}\n`;
    transcriptText += `Fermé par : ${user.username} | ${new Date().toLocaleString('fr-FR')}\n`;
    transcriptText += '-'.repeat(50) + '\n\n';

    let lastId;
    let allMessages = [];
    while (true) {
      const options = { limit: 100 };
      if (lastId) options.before = lastId;
      const batch = await channel.messages.fetch(options);
      if (batch.size === 0) break;
      allMessages = allMessages.concat([...batch.values()]);
      lastId = batch.last().id;
      if (batch.size < 100) break;
    }

    allMessages.reverse().forEach(msg => {
      const time = msg.createdAt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const date = msg.createdAt.toLocaleDateString('fr-FR');
      transcriptText += `[${date} ${time}] ${msg.author.username}: ${msg.content || '[embed/fichier]'}\n`;
    });

    const logsChannel = client.channels.cache.get(TICKET_LOGS_ID);
    if (logsChannel) {
      const logEmbed = new EmbedBuilder()
        .setTitle(`📋 Transcript — ${channel.name}`)
        .setDescription(`**Ticket :** ${channel.name}\n**Fermé par :** ${user.username}\n**Date :** ${new Date().toLocaleString('fr-FR')}`)
        .setColor(0xfee75c)
        .setTimestamp();

      const { AttachmentBuilder } = require('discord.js');
      const buffer = Buffer.from(transcriptText, 'utf-8');
      const attachment = new AttachmentBuilder(buffer, { name: `transcript-${channel.name}.txt` });
      await logsChannel.send({ embeds: [logEmbed], files: [attachment] });
    }

    for (const [uid, cid] of openTickets.entries()) {
      if (cid === channel.id) {
        openTickets.delete(uid);
        break;
      }
    }

    setTimeout(() => channel.delete().catch(() => {}), 5000);
  }
});

const postedActivitiesInMemory = new Set();

// Types gérés par l'agenda (H-2), à NE PAS traiter dans le poll immédiat
const AGENDA_TYPES = new Set(['Boss', 'KOTH', 'Totem', 'Egg Hunt', 'End']);

async function pollAndPostActivities(client) {
  const BOT_API_KEY_POLL = process.env.BOT_API_KEY;
  const API_BASE_BOT = process.env.NEXUS_API_URL || 'http://localhost:8080';
  if (!BOT_API_KEY_POLL) return;

  let pending;
  try {
    const res = await fetch(`${API_BASE_BOT}/api/bot/activities/pending`, {
      headers: { 'x-bot-key': BOT_API_KEY_POLL }
    });
    if (!res.ok) return;
    pending = await res.json();
  } catch (err) {
    return;
  }

  if (!pending || !Array.isArray(pending) || pending.length === 0) return;

  for (const activity of pending) {
    // Les events agenda (Boss/KOTH/etc.) sont gérés par checkAndSendH2Announcements (H-2) — on les ignore ici
    if (AGENDA_TYPES.has(activity.type)) continue;

    // Vérification mémoire stricte : ne JAMAIS poster deux fois la même activité
    if (postedActivitiesInMemory.has(activity.id)) continue;
    postedActivitiesInMemory.add(activity.id);

    let sentMessageId = null;
    let sentChannelId = null;

    for (const guild of client.guilds.cache.values()) {
      const cfg = getGuildConfig(guild.id);
      if (!cfg || !cfg.activity_channel_id) continue;

      const channel = guild.channels.cache.get(cfg.activity_channel_id)
        || await guild.channels.fetch(cfg.activity_channel_id).catch(() => null);

      if (!channel || !channel.isTextBased()) continue;

      const typeEmoji =
        activity.type === 'Farm' ? '🌾' :
        activity.type === 'PvP' ? '⚔️' :
        activity.type === 'technologie' ? '⚙️' : '📅';

      const embed = new EmbedBuilder()
        .setTitle(`${typeEmoji} Nouvelle activité : ${activity.title}`)
        .setDescription(activity.description || 'Aucune description fournie.')
        .addFields(
          { name: '📁 Type', value: activity.type, inline: true },
          { name: '📅 Date', value: activity.event_date, inline: true },
          { name: '🕐 Heure', value: activity.event_time, inline: true },
          { name: '⭐ Récompense', value: `${activity.reward_pp} PP`, inline: true }
        )
        .setColor(
          activity.type === 'Farm' ? 0x10b981 :
          activity.type === 'PvP' ? 0xef4444 :
          0x3b82f6
        )
        .setFooter({ text: 'Inscris-toi sur le site Anarchy !' })
        .setTimestamp();

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`activity_signup_${activity.id}`)
          .setLabel("✅ S'inscrire")
          .setStyle(ButtonStyle.Success)
      );

      const sentMsg = await channel.send({
        content: `📢 Nouvelle activité disponible : **${activity.title}**`,
        embeds: [embed],
        components: [row],
        allowedMentions: { parse: [] } // Pas de ping
      }).catch(err => {
        console.error(`[activity-poll] Erreur envoi embed sur ${guild.name} :`, err.message);
        return null;
      });

      if (sentMsg) {
        sentMessageId = sentMsg.id;
        sentChannelId = channel.id;
      }
    }

    // Marquer comme notifié en base de données (même si pas de salon configuré)
    await fetch(`${API_BASE_BOT}/api/bot/activities/mark-notified`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-bot-key': BOT_API_KEY_POLL },
      body: JSON.stringify({ id: activity.id, discord_message_id: sentMessageId, discord_channel_id: sentChannelId })
    }).catch(() => {});
  }
}

client.once(Events.ClientReady, () => {
  // Première vérification au démarrage
  pollAndPostActivities(client).catch(err => console.error('[activity-poll] Erreur initiale :', err.message));
  // Puis toutes les 30 secondes
  setInterval(() => {
    pollAndPostActivities(client).catch(err => console.error('[activity-poll] Erreur poll :', err.message));
  }, 30_000);
});

// ═════════════════════════════════════════════════════════════════════════════
// 🔑 SERVEUR HTTP INTERNE — Reset mot de passe via DM Discord
// Le site Nexus appelle ce serveur pour demander l'envoi d'un lien de
// réinitialisation en message privé Discord à un utilisateur.
// ═════════════════════════════════════════════════════════════════════════════

const http = require('http');
const BOT_HTTP_PORT = parseInt(process.env.PORT || process.env.BOT_HTTP_PORT || '8081', 10);
const BOT_API_KEY_HTTP = process.env.BOT_API_KEY;
const NEXUS_API_BASE = process.env.NEXUS_API_URL || 'http://localhost:8080';

function sendJsonResponse(res, statusCode, data) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

const botHttpServer = http.createServer(async (req, res) => {
  // Vérification de la clé API
  const providedKey = req.headers['x-bot-key'];
  if (!BOT_API_KEY_HTTP || providedKey !== BOT_API_KEY_HTTP) {
    return sendJsonResponse(res, 401, { error: 'Clé API invalide' });
  }

  // Route POST /api/request-reset-password
  if (req.method === 'POST' && req.url === '/api/request-reset-password') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', async () => {
      try {
        const { username } = JSON.parse(body || '{}');
        if (!username) {
          return sendJsonResponse(res, 400, { error: 'username requis' });
        }

        // Demander au site de générer un token de reset
        const siteRes = await fetch(`${NEXUS_API_BASE}/api/bot/generate-reset-token`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-bot-key': BOT_API_KEY_HTTP },
          body: JSON.stringify({ username }),
        }).catch(err => {
          console.error('[BOT RESET] Erreur appel site:', err.message);
          return null;
        });

        if (!siteRes || !siteRes.ok) {
          return sendJsonResponse(res, 502, { error: 'Impossible de contacter le site' });
        }

        const data = await siteRes.json();

        if (!data.ok) {
          if (data.reason === 'no_discord') {
            console.warn(`[BOT RESET] ${data.username} n'a pas lié son compte Discord`);
            return sendJsonResponse(res, 200, { ok: false, reason: 'no_discord' });
          }
          // Utilisateur introuvable → réponse générique
          return sendJsonResponse(res, 200, { ok: false, reason: 'no_user' });
        }

        // Envoyer le DM Discord
        try {
          const discordUser = await client.users.fetch(data.discord_id);
          await discordUser.send({
            embeds: [{
              title: '🔑 Réinitialisation de ton mot de passe Anarchy',
              description:
                `Bonjour **${data.username}** !\n\n` +
                `Tu as demandé la réinitialisation de ton mot de passe sur le site Anarchy.\n\n` +
                `➡️ **[Clique ici pour choisir un nouveau mot de passe](${data.reset_url})**\n\n` +
                `⏳ Ce lien est valable **30 minutes**.\n\n` +
                `> Si tu n'es pas à l'origine de cette demande, ignore simplement ce message. Ton mot de passe reste inchangé.`,
              color: 0x7c5cff,
              footer: { text: 'Anarchy — Sécurité du compte' },
              timestamp: new Date().toISOString(),
            }],
          });
          console.log(`[BOT RESET] DM envoyé à ${data.username} (${data.discord_id})`);
          return sendJsonResponse(res, 200, { ok: true });
        } catch (dmErr) {
          console.error(`[BOT RESET] Impossible d'envoyer le DM à ${data.discord_id}:`, dmErr.message);
          return sendJsonResponse(res, 200, { ok: false, reason: 'dm_failed' });
        }
      } catch (parseErr) {
        console.error('[BOT RESET] Erreur parsing body:', parseErr.message);
        return sendJsonResponse(res, 400, { error: 'Body JSON invalide' });
      }
    });
    return;
  }

  // Route de santé
  if (req.method === 'GET' && req.url === '/health') {
    return sendJsonResponse(res, 200, { ok: true, bot: client.user?.tag || 'starting' });
  }

  // Route POST /api/notify-dm — le site pousse une notif à envoyer en DM
  if (req.method === 'POST' && req.url === '/api/notify-dm') {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', async () => {
      try {
        const { discord_id, title, message, icon = '🔔', link = null } = JSON.parse(body || '{}');
        if (!discord_id || !title) {
          return sendJsonResponse(res, 400, { error: 'discord_id et title requis' });
        }

        try {
          const discordUser = await client.users.fetch(String(discord_id));
          const descLines = [message || ''];
          if (link) descLines.push(`\n➡️ **[Voir sur le site](${NEXUS_API_BASE.replace('/api','').replace('https://nexus-app-production-6fea.up.railway.app', 'https://nexus-app-production-6fea.up.railway.app')}${link})**`);

          await discordUser.send({
            embeds: [{
              title: `${icon} ${title}`,
              description: descLines.join(''),
              color: 0x7c5cff,
              footer: { text: 'Anarchy — Notifications' },
              timestamp: new Date().toISOString(),
            }],
          });
          console.log(`[BOT DM] Notif envoyée à discord_id=${discord_id} : ${title}`);
          return sendJsonResponse(res, 200, { ok: true });
        } catch (dmErr) {
          console.warn(`[BOT DM] Impossible d'envoyer DM à ${discord_id}: ${dmErr.message}`);
          return sendJsonResponse(res, 200, { ok: false, reason: 'dm_failed' });
        }
      } catch (parseErr) {
        return sendJsonResponse(res, 400, { error: 'Body JSON invalide' });
      }
    });
    return;
  }

  sendJsonResponse(res, 404, { error: 'Route inconnue' });
});

botHttpServer.listen(BOT_HTTP_PORT, () => {
  console.log(`[BOT HTTP] Serveur interne démarré sur le port ${BOT_HTTP_PORT}`);
});

client.login(TOKEN);
