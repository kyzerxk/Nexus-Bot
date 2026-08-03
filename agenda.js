/**
 * ============================================================
 *  Module Agenda — Événements & Inscriptions Synchronisés
 * ============================================================
 *  Types autorisés : Boss, KOTH, Totem, Egg Hunt, End
 * ============================================================
 */

const {
  SlashCommandBuilder,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  PermissionFlagsBits,
  MessageFlags,
} = require('discord.js');
const quotatApi = require('./quotat-api');
const { getGuildConfig, setGuildConfig } = require('./database');
const { syncPaladiumEvents } = require('./paladium-sync');


// Les 5 types autorisés avec icônes et couleurs
const EVENT_TYPES = {
  'Boss': { icon: '👹', color: 0x2ecc71, label: 'Boss' },
  'KOTH': { icon: '⚔️', color: 0xf1c40f, label: 'KOTH' },
  'Totem': { icon: '🗿', color: 0x9b59b6, label: 'Totem' },
  'Egg Hunt': { icon: '🥚', color: 0xe67e22, label: 'Egg Hunt' },
  'End': { icon: '🌌', color: 0xe74c3c, label: 'End' },
};

function getEventTypeConfig(typeStr) {
  const norm = String(typeStr || '').trim();
  for (const [key, cfg] of Object.entries(EVENT_TYPES)) {
    if (key.toLowerCase() === norm.toLowerCase()) return { key, ...cfg };
  }
  return { key: norm, icon: '📅', color: 0x3498db, label: norm };
}

function parseDateTime(dateStr, timeStr) {
  // Les heures en DB sont en heure de Paris (Europe/Paris = UTC+1 hiver, UTC+2 été).
  // Le serveur Railway tourne en UTC → sans correction, "18:00" serait traité
  // comme 18:00 UTC et Discord afficherait 20:00 heure de Paris.
  //
  // Solution : on crée d'abord un timestamp UTC "naïf", on mesure l'écart
  // que Paris introduit pour cette date, puis on corrige.
  const [year, month, day] = dateStr.split('-').map(Number);
  const [hours, minutes] = (timeStr || '00:00').split(':').map(Number);

  // 1. Timestamp naïf en traitant l'heure comme UTC
  const naiveUTC = new Date(Date.UTC(year, month - 1, day, hours, minutes));

  // 2. Que voit Paris pour ce timestamp UTC ?
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Paris',
    year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric',
    hour12: false
  }).formatToParts(naiveUTC).reduce((acc, p) => {
    if (p.type !== 'literal') acc[p.type] = parseInt(p.value, 10);
    return acc;
  }, {});

  // 3. Ce que Paris affiche, réinterprété comme UTC
  const parisDisplayedAsUTC = new Date(Date.UTC(
    parts.year, parts.month - 1, parts.day,
    parts.hour === 24 ? 0 : parts.hour, // gérer minuit = 24
    parts.minute
  ));

  // 4. Décalage : Paris est en avance sur UTC (ex. +2h en été → offset = -2h)
  const offsetMs = naiveUTC.getTime() - parisDisplayedAsUTC.getTime();

  // 5. Vrai timestamp UTC pour que Paris affiche l'heure souhaitée
  return new Date(naiveUTC.getTime() + offsetMs);
}

function formatStatus(eventDate) {
  const now = new Date();
  const diffMs = eventDate.getTime() - now.getTime();
  
  if (diffMs > 0) {
    return { statusStr: '🟢 **À venir**', code: 'UPCOMING' };
  } else if (diffMs >= -3600000) { // En cours pendant 1 heure
    return { statusStr: '🔥 **En cours**', code: 'LIVE' };
  } else {
    return { statusStr: '🔴 **Terminé**', code: 'FINISHED' };
  }
}

// ── Commande Slash /agenda ──────────────────────────────────────────────────
const agendaCommand = new SlashCommandBuilder()
  .setName('agenda')
  .setDescription('Gestion et affichage de l\'agenda des événements (Boss, KOTH, Totem, Egg Hunt, End)')
  .addSubcommand(sub => sub
    .setName('list')
    .setDescription('Affiche la liste des prochains événements'))
  .addSubcommand(sub => sub
    .setName('add')
    .setDescription('Ajouter un événement (Admin uniquement)')
    .addStringOption(o => o.setName('type').setDescription('Type d\'événement').setRequired(true)
      .addChoices(
        { name: '👹 Boss', value: 'Boss' },
        { name: '⚔️ KOTH', value: 'KOTH' },
        { name: '🗿 Totem', value: 'Totem' },
        { name: '🥚 Egg Hunt', value: 'Egg Hunt' },
        { name: '🌌 End', value: 'End' }
      ))
    .addStringOption(o => o.setName('titre').setDescription('Titre de l\'événement').setRequired(true))
    .addStringOption(o => o.setName('date').setDescription('Date (AAAA-MM-JJ)').setRequired(true))
    .addStringOption(o => o.setName('heure').setDescription('Heure (HH:MM)').setRequired(true))
    .addStringOption(o => o.setName('description').setDescription('Description courte'))
    .addIntegerOption(o => o.setName('reward_pp').setDescription('Récompense en PP (optionnel)')))
  .addSubcommand(sub => sub
    .setName('delete')
    .setDescription('Supprimer un événement (Admin uniquement)')
    .addIntegerOption(o => o.setName('id').setDescription('ID de l\'événement').setRequired(true)))
  .addSubcommand(sub => sub
    .setName('setchannel')
    .setDescription('Définir le salon des annonces automatiques d\'événements (Admin uniquement)')
    .addChannelOption(o => o.setName('salon').setDescription('Salon d\'annonce').setRequired(true)))
  .addSubcommand(sub => sub
    .setName('sync')
    .setDescription('Synchronise manuellement les événements depuis l\'API Paladium (Admin uniquement)'))
  .addSubcommand(sub => sub
    .setName('reset')
    .setDescription('Réinitialise les annonces des events futurs (Admin — utile si le salon n\'était pas configuré)'));


async function handleAgendaCommand(interaction) {
  const sub = interaction.options.getSubcommand();

  if (sub === 'list') {
    await interaction.deferReply();
    try {
      const data = await quotatApi.getAgenda();
      if (!Array.isArray(data) || data.length === 0) {
        return interaction.editReply('📅 Aucun événement planifié dans l\'agenda pour le moment.');
      }

      // Trier par date/heure
      const now = new Date();
      const upcomingEvents = data.filter(e => {
        const d = parseDateTime(e.event_date, e.event_time);
        return d.getTime() >= now.getTime() - 7200000; // afficher ceux du jour / futurs
      });

      if (upcomingEvents.length === 0) {
        return interaction.editReply('📅 Aucun événement à venir dans l\'agenda.');
      }

      const embed = new EmbedBuilder()
        .setTitle('📅 Agenda des Prochains Événements')
        .setColor(0x5865f2)
        .setDescription('Voici la liste des événements synchronisés avec le site web :')
        .setFooter({ text: 'Inscris-toi depuis Discord ou le site Web !' })
        .setTimestamp();

      upcomingEvents.slice(0, 10).forEach(act => {
        const typeCfg = getEventTypeConfig(act.type);
        const eventDate = parseDateTime(act.event_date, act.event_time);
        const timestampSeconds = Math.floor(eventDate.getTime() / 1000);
        const { statusStr } = formatStatus(eventDate);
        
        const count = act.signups_count || 0;
        const participantsStr = act.participants && act.participants.length > 0 
          ? act.participants.map(p => `\`${p.username}\``).join(', ')
          : '_Aucun inscrit_';

        embed.addFields({
          name: `${typeCfg.icon} ${act.title} (ID: ${act.id})`,
          value: `📌 **Type :** ${typeCfg.label}\n📅 **Date :** <t:${timestampSeconds}:F>\n⏳ **Temps restant :** <t:${timestampSeconds}:R>\nStatut : ${statusStr}\n👥 **Inscrits (${count}) :** ${participantsStr}`,
          inline: false
        });
      });

      return interaction.editReply({ embeds: [embed] });
    } catch (err) {
      console.error('Erreur /agenda list :', err);
      return interaction.editReply('❌ Impossible de récupérer l\'agenda depuis le serveur.');
    }
  }

  if (sub === 'add') {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({ content: '❌ Seuls les administrateurs peuvent ajouter un événement.', flags: MessageFlags.Ephemeral });
    }

    const type = interaction.options.getString('type');
    const title = interaction.options.getString('titre');
    const dateStr = interaction.options.getString('date');
    const timeStr = interaction.options.getString('heure');
    const desc = interaction.options.getString('description') || '';
    const rewardPp = interaction.options.getInteger('reward_pp') || 0;

    // Validation date & heure
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || !/^\d{2}:\d{2}$/.test(timeStr)) {
      return interaction.reply({ content: '❌ Format invalide ! La date doit être AAAA-MM-JJ et l\'heure HH:MM.', flags: MessageFlags.Ephemeral });
    }

    await interaction.deferReply();
    try {
      const res = await quotatApi.createActivity(dateStr, timeStr, type, title, desc, rewardPp);
      const typeCfg = getEventTypeConfig(type);

      const embed = new EmbedBuilder()
        .setTitle(`✅ Événement ajouté : ${title}`)
        .setColor(typeCfg.color)
        .setDescription(`L'événement a été enregistré et synchronisé sur le site !`)
        .addFields(
          { name: 'Type', value: `${typeCfg.icon} ${typeCfg.label}`, inline: true },
          { name: 'Date & Heure', value: `${dateStr} à ${timeStr}`, inline: true },
          { name: 'Récompense', value: `${rewardPp} PP`, inline: true }
        )
        .setTimestamp();

      return interaction.editReply({ embeds: [embed] });
    } catch (err) {
      console.error('Erreur /agenda add :', err);
      return interaction.editReply('❌ Erreur lors de la création de l\'événement sur le site.');
    }
  }

  if (sub === 'delete') {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({ content: '❌ Seuls les administrateurs peuvent supprimer un événement.', flags: MessageFlags.Ephemeral });
    }

    const id = interaction.options.getInteger('id');
    await interaction.deferReply();
    try {
      await quotatApi.deleteActivity(id);
      return interaction.editReply(`✅ Événement **#${id}** supprimé de l'agenda et du site web.`);
    } catch (err) {
      console.error('Erreur /agenda delete :', err);
      return interaction.editReply('❌ Impossible de supprimer cet événement.');
    }
  }

  if (sub === 'setchannel') {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({ content: '❌ Seuls les administrateurs peuvent configurer le salon d\'annonce.', flags: MessageFlags.Ephemeral });
    }

    const channel = interaction.options.getChannel('salon');
    setGuildConfig(interaction.guildId, { agenda_announce_channel_id: channel.id });

    return interaction.reply({
      content: `✅ Salon d'annonce automatique des événements défini sur ${channel}.`,
      flags: MessageFlags.Ephemeral
    });
  }

  // ── /agenda sync ─────────────────────────────────────────────────────────
  if (sub === 'sync') {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({ content: '❌ Seuls les administrateurs peuvent forcer la synchronisation.', flags: MessageFlags.Ephemeral });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      const result = await syncPaladiumEvents();
      const lines = [
        `✅ Synchronisation & Génération terminées !`,
        `• **${result.imported}** événement(s) ajouté(s)`,
        `• **${result.skipped}** événement(s) déjà existant(s) (ignorés)`,
      ];
      if (result.errors.length > 0) {
        lines.push(`⚠️ **${result.errors.length}** note(s) :\n${result.errors.slice(0, 5).map(e => `• ${e}`).join('\n')}`);
      }
      return interaction.editReply(lines.join('\n'));
    } catch (err) {
      console.error('Erreur /agenda sync :', err);
      return interaction.editReply(`❌ Erreur lors de la synchronisation : ${err.message}`);
    }
  }

  // ── /agenda reset ─────────────────────────────────────────────────────────
  if (sub === 'reset') {
    if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({ content: '❌ Seuls les administrateurs peuvent réinitialiser les annonces.', flags: MessageFlags.Ephemeral });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    try {
      // Réinitialise les flags pour tous les events futurs non encore rappelés
      const result = await quotatApi.resetAgendaFlags();
      // Vider les caches mémoire pour forcer une re-vérification immédiate
      announcedInMemory.clear();
      remindedInMemory.clear();
      return interaction.editReply(`✅ Annonces réinitialisées ! Le bot va ré-annoncer les events à venir au prochain cycle (dans max 30 secondes).`);
    } catch (err) {
      console.error('Erreur /agenda reset :', err);
      return interaction.editReply(`❌ Erreur lors de la réinitialisation : ${err.message}`);
    }
  }
}

// ── Gestion des Boutons d'Inscription ──────────────────────────────────────
async function handleAgendaButton(interaction) {
  if (!interaction.customId.startsWith('agenda_signup_')) return false;

  const activityId = interaction.customId.replace('agenda_signup_', '');
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });

  try {
    const res = await quotatApi.toggleSignupActivity(activityId, interaction.user.id);
    
    // Si la bascule a réussi, mettre à jour le message d'annonce d'origine si présent
    if (interaction.message && interaction.message.embeds.length > 0) {
      const origEmbed = EmbedBuilder.from(interaction.message.embeds[0]);
      
      const participantsStr = res.participants && res.participants.length > 0
        ? res.participants.map(p => `\`${p.username}\``).join(', ')
        : '_Aucun inscrit_';

      // Reconstruire les champs
      const newFields = origEmbed.data.fields.map(field => {
        if (field.name.includes('Inscrits')) {
          return { name: `👥 Inscrits (${res.signups_count})`, value: participantsStr, inline: false };
        }
        return field;
      });

      origEmbed.setFields(newFields);

      await interaction.message.edit({ embeds: [origEmbed] }).catch(() => {});
    }

    await interaction.editReply({ content: res.message || 'Action enregistrée !' });
  } catch (err) {
    console.error('Erreur clic inscription agenda :', err);
    await interaction.editReply({ content: `❌ ${err.apiError || 'Erreur lors de la prise en compte de l\'inscription.'}` });
  }

  return true;
}

// ── Caches mémoire anti-doublon
const announcedInMemory = new Set();  // IDs des events dont l'annonce a été envoyée
const remindedInMemory  = new Set();  // IDs des events dont le rappel a été envoyé

const AGENDA_TYPES = new Set(['Boss', 'KOTH', 'Totem', 'Egg Hunt', 'End']);
const ROLE_MENTION  = '<@&1337260471736074351>'; // Rôle à mentionner dans le rappel

/**
 * Construit et envoie l'embed d'annonce d'un event dans tous les serveurs configurés.
 * @param {Client} client  - le client Discord
 * @param {Object} act     - l'activité à annoncer
 * @param {boolean} withPing - true = rappel avec mention @role, false = annonce sans ping
 */
async function sendAgendaEmbed(client, act, withPing) {
  const eventDate       = parseDateTime(act.event_date, act.event_time);
  const timestampSec    = Math.floor(eventDate.getTime() / 1000);
  const typeCfg         = getEventTypeConfig(act.type);

  const embed = new EmbedBuilder()
    .setColor(typeCfg.color)
    .setTimestamp();

  if (withPing) {
    embed
      .setTitle(`${typeCfg.icon} RAPPEL — ${act.title} dans 1 heure !`)
      .setDescription(`L'événement **${act.title}** commence dans moins d'une heure !`)
      .addFields(
        { name: '📌 Type',             value: `${typeCfg.icon} ${typeCfg.label}`, inline: true },
        { name: '📅 Date & Heure',     value: `<t:${timestampSec}:F>`,           inline: true },
        { name: '⏳ Compte à rebours', value: `<t:${timestampSec}:R>`,           inline: true },
      )
      .setFooter({ text: 'Clique ci-dessous pour t\'inscrire / te désinscrire !' });
  } else {
    embed
      .setTitle(`${typeCfg.icon} Prochain événement : ${act.title}`)
      .setDescription(act.description || `L'événement **${act.title}** est planifié !`)
      .addFields(
        { name: '📌 Type',         value: `${typeCfg.icon} ${typeCfg.label}`, inline: true },
        { name: '📅 Date & Heure', value: `<t:${timestampSec}:F>`,           inline: true },
        { name: '⏳ Temps restant', value: `<t:${timestampSec}:R>`,           inline: true },
        { name: '👥 Inscrits',     value: '_Aucun inscrit pour l\'instant_',  inline: false },
      )
      .setFooter({ text: 'Clique ci-dessous pour t\'inscrire / te désinscrire !' });
  }

  const btn = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`agenda_signup_${act.id}`)
      .setLabel('✋ S\'inscrire / Se désinscrire')
      .setStyle(ButtonStyle.Primary)
  );

  let sentCount = 0;
  for (const [guildId] of client.guilds.cache) {
    const cfg       = getGuildConfig(guildId);
    const channelId = cfg.agenda_announce_channel_id;
    if (!channelId) continue;

    const channel = await client.channels.fetch(channelId).catch(() => null);
    if (!channel) continue;

    const sent = await channel.send({
      content: withPing ? `${ROLE_MENTION} ⏰ Rappel — l'événement commence dans 1 heure !` : null,
      embeds: [embed],
      components: [btn],
      allowedMentions: withPing ? { roles: ['1499618825874964561'] } : { parse: [] }
    }).catch(err => {
      console.error(`[Agenda] Erreur envoi embed (guild ${guildId}) :`, err.message);
      return null;
    });

    if (sent) sentCount++;
  }

  // Retourne true si au moins 1 message a été envoyé avec succès
  return sentCount > 0;
}

// ── Système d'annonce séquentielle des events agenda ──────────────────────────
async function checkAndSendH2Announcements(client) {
  try {
    const now    = new Date();
    const agenda = await quotatApi.getAgenda().catch(() => []);
    if (!Array.isArray(agenda) || agenda.length === 0) return;

    // Filtrer les events agenda, triés par date/heure croissante
    const events = agenda
      .filter(e => AGENDA_TYPES.has(e.type))
      .map(e => ({
        ...e,
        startDate: parseDateTime(e.event_date, e.event_time),
      }))
      .sort((a, b) => a.startDate - b.startDate);

    // ─── Étape 1 : Première annonce (sans ping) ────────────────────────────
    // Règle : on n'annonce le prochain event QUE si aucun autre event n'est
    //         actuellement "en cours" (annoncé mais pas encore terminé).
    const hasActiveEvent = events.some(e => {
      if (!e.agenda_announced) return false;
      const diffMs = now - e.startDate.getTime();
      return diffMs < 60 * 60 * 1000; // pas encore terminé (on considère 1h de durée)
    });

    if (!hasActiveEvent) {
      const nextToAnnounce = events.find(e => {
        if (e.agenda_announced || announcedInMemory.has(e.id)) return false;
        const diffMs = e.startDate.getTime() - now.getTime();
        return diffMs > 0 && diffMs <= 24 * 60 * 60 * 1000;
      });

      if (nextToAnnounce) {
        announcedInMemory.add(nextToAnnounce.id); // bloquer doublon immédiatement
        const sent = await sendAgendaEmbed(client, nextToAnnounce, false);
        if (sent) {
          // Marquer en DB UNIQUEMENT si le message a bien été envoyé
          await quotatApi.markAgendaAnnounced(nextToAnnounce.id).catch(() => {});
          console.log(`[Agenda] ✅ Annonce envoyée : ${nextToAnnounce.title} (${nextToAnnounce.event_date} ${nextToAnnounce.event_time})`);
        } else {
          // Pas de salon configuré → on retire du cache pour réessayer au prochain cycle
          announcedInMemory.delete(nextToAnnounce.id);
          console.warn(`[Agenda] ⚠️ Aucun salon configuré, annonce annulée pour : ${nextToAnnounce.title}`);
        }
      }
    }

    // ─── Étape 2 : Rappel 1h avant (avec ping @role) ──────────────────────
    for (const act of events) {
      if (!act.agenda_announced)          continue;
      if (act.agenda_reminded)            continue;
      if (remindedInMemory.has(act.id))   continue;

      const diffMs = act.startDate.getTime() - now.getTime();
      if (diffMs <= 70 * 60 * 1000 && diffMs >= 50 * 60 * 1000) {
        remindedInMemory.add(act.id);
        const sent = await sendAgendaEmbed(client, act, true);
        if (sent) {
          await quotatApi.markAgendaReminded(act.id).catch(() => {});
          console.log(`[Agenda] ✅ Rappel envoyé : ${act.title} (${act.event_date} ${act.event_time})`);
        } else {
          remindedInMemory.delete(act.id);
          console.warn(`[Agenda] ⚠️ Aucun salon configuré, rappel annulé pour : ${act.title}`);
        }
      }
    }

  } catch (err) {
    console.error('[Agenda Cron] Erreur :', err.message);
  }
}

module.exports = {
  agendaCommand,
  handleAgendaCommand,
  handleAgendaButton,
  checkAndSendH2Announcements
};
