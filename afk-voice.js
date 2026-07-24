/**
 * ============================================================
 *  afk-voice.js — Déconnexion AFK si INACTIF (silence / mute) pendant 1 heure
 * ============================================================
 *  Ne déconnecte QUE les membres qui restent silences, mutes ou casque mutes.
 *  Dès qu'un membre PARLE (ou n'est pas mute), son chrono d'inactivité est réinitialisé.
 */

// Tracking de l'activité vocale : key = "guildId-userId"
// Value = { guildId: string, userId: string, lastActiveAt: number }
const voiceActivityTracker = new Map();

/**
 * Configure la détection d'inactivité vocale (1 heure sans parler)
 * @param {Client} client 
 */
function setupAfkVoiceTracker(client) {

  // 1. Mise à jour quand l'état vocal change (unmute, démute casque, prise de parole, etc.)
  client.on('voiceStateUpdate', (oldState, newState) => {
    const guildId = newState.guild?.id || oldState.guild?.id;
    const userId = newState.id || oldState.id;
    if (!guildId || !userId) return;

    const key = `${guildId}-${userId}`;
    const member = newState.member || oldState.member;

    // Ignorer les bots
    if (member?.user?.bot) return;

    // Si le membre a quitté le vocal
    if (!newState.channelId) {
      voiceActivityTracker.delete(key);
      return;
    }

    // Est-il actif en vocal ? (non mute micro ET non mute casque)
    const isMuted = newState.mute || newState.selfMute || newState.deaf || newState.selfDeaf;

    let trackData = voiceActivityTracker.get(key);

    if (!trackData) {
      voiceActivityTracker.set(key, {
        guildId,
        userId,
        lastActiveAt: Date.now()
      });
      return;
    }

    // Si la personne s'est démutes (micro ou casque), on réinitialise son timer !
    const wasMutedBefore = oldState.mute || oldState.selfMute || oldState.deaf || oldState.selfDeaf;
    if (wasMutedBefore && !isMuted) {
      trackData.lastActiveAt = Date.now();
    }
  });

  // 2. Événement quand Discord détecte que le joueur parle activement (émission de son)
  client.on('guildMemberSpeaking', (member, speaking) => {
    if (!member || member.user?.bot) return;
    const key = `${member.guild.id}-${member.id}`;
    let trackData = voiceActivityTracker.get(key);
    if (!trackData) {
      trackData = {
        guildId: member.guild.id,
        userId: member.id,
        lastActiveAt: Date.now()
      };
      voiceActivityTracker.set(key, trackData);
    }

    // Si la personne est en train de parler, réinitialiser son temps d'activité
    const isSpeaking = typeof speaking === 'number' ? speaking > 0 : Boolean(speaking);
    if (isSpeaking) {
      trackData.lastActiveAt = Date.now();
    }
  });

  // 3. Vérification périodique toutes les 30 secondes
  setInterval(async () => {
    const now = Date.now();
    const ONE_HOUR_MS = 60 * 60 * 1000; // 1 heure (60 min)

    for (const [key, data] of voiceActivityTracker.entries()) {
      const { guildId, userId, lastActiveAt } = data;

      const guild = client.guilds.cache.get(guildId);
      if (!guild) {
        voiceActivityTracker.delete(key);
        continue;
      }

      const member = guild.members.cache.get(userId);
      if (!member || !member.voice.channelId) {
        voiceActivityTracker.delete(key);
        continue;
      }

      // Ignorer si le membre est dans le salon AFK officiel du serveur
      if (guild.afkChannelId && member.voice.channelId === guild.afkChannelId) {
        continue;
      }

      // SI la personne n'est ni mute micro ni mute casque, ET que son micro capte/parle régulièrement :
      // On vérifie son état vocal actuel : si elle est active non-mute, réinitialiser si besoin
      const voiceState = member.voice;
      const isMuted = voiceState.mute || voiceState.selfMute || voiceState.deaf || voiceState.selfDeaf;
      
      // Si la personne est totalement non-mute et qu'elle n'est pas muette, on met à jour si la dernière activité est trop ancienne
      if (!isMuted && (now - lastActiveAt > 5 * 60 * 1000)) {
        // Si elle est connectée et pas mute du tout, elle participe au vocal -> reset l'activité
        data.lastActiveAt = now;
        continue;
      }

      const inactiveDuration = now - lastActiveAt;

      // Si inactif (mute micro/casque ou silence total sans parler) depuis >= 1 heure (60 min)
      if (inactiveDuration >= ONE_HOUR_MS) {
        console.log(`[AFK Voice] Déconnexion pour inactivité de ${member.user.tag} (plus d'un heure sans parler / mute).`);

        // Déconnecter du salon vocal
        await member.voice.disconnect('Inactivité vocale (1 heure sans parler ou mute)').catch(err => {
          console.error(`[AFK Voice] Erreur déconnexion ${member.user.tag}:`, err.message);
        });

        // Envoi du MP d'explication
        await member.send(`💤 Vous avez été déconnecté du vocal sur **${guild.name}** pour inactivité (plus d'une heure sans parler ou en étant mute).`).catch(() => {});

        voiceActivityTracker.delete(key);
      }
    }
  }, 30_000);
}

module.exports = {
  setupAfkVoiceTracker
};
