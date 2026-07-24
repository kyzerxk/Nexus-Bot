/**
 * ============================================================
 *  afk-voice.js — Gestion de déconnexion automatique d'inactivité vocale
 * ============================================================
 *  Détecte les personnes dans les salons vocaux qui ne parlent pas.
 *  Si une personne ne parle pas pendant plus de 10 minutes (ou est mute / casque mute),
 *  elle est automatiquement déconnectée du vocal.
 *  Si elle parle pendant plus de 2 secondes, son chrono d'inactivité est réinitialisé.
 */

// Tracking des états vocaux des membres : key = "guildId-userId"
// Value = { lastSpokeAt: number, joinedAt: number, mutedSince: number|null }
const voiceActivityTracker = new Map();

/**
 * Configure la détection d'activité vocale et le timer d'expulsion AFK
 * @param {Client} client 
 */
function setupAfkVoiceTracker(client) {
  // 1. Événement lorsqu'un membre rejoint / quitte / change d'état (mute, deaff, etc.)
  client.on('voiceStateUpdate', (oldState, newState) => {
    const guildId = newState.guild?.id || oldState.guild?.id;
    const userId = newState.id || oldState.id;
    if (!guildId || !userId) return;

    const key = `${guildId}-${userId}`;
    const member = newState.member || oldState.member;

    // Si le membre est un bot, on l'ignore
    if (member?.user?.bot) return;

    // Si le membre vient de quitter le vocal complètement
    if (!newState.channelId) {
      voiceActivityTracker.delete(key);
      return;
    }

    // Si le membre vient de rejoindre un salon vocal (n'y était pas avant)
    if (!oldState.channelId && newState.channelId) {
      voiceActivityTracker.set(key, {
        guildId,
        userId,
        lastSpokeAt: Date.now(),
        joinedAt: Date.now()
      });
      return;
    }

    // Si le membre s'est auto-mute / s'est fait mute / s'est mis casque-mute
    const isMutedNow = newState.mute || newState.selfMute || newState.deaf || newState.selfDeaf;
    const wasMutedBefore = oldState.mute || oldState.selfMute || oldState.deaf || oldState.selfDeaf;

    let trackData = voiceActivityTracker.get(key);
    if (!trackData) {
      trackData = {
        guildId,
        userId,
        lastSpokeAt: Date.now(),
        joinedAt: Date.now()
      };
      voiceActivityTracker.set(key, trackData);
    }

    // Si la personne vient d'activer le mute, on s'assure qu'elle ne parlera plus
    if (isMutedNow && !wasMutedBefore) {
      // Conserve son lastSpokeAt actuel
    }
  });

  // 2. Événement lorsque Discord détecte qu'un utilisateur commence ou s'arrête de parler
  // Note: nécessite GatewayIntentBits.GuildVoiceStates (et écoute sur 'speakingStateUpdate' si dispo)
  client.on('guildMemberSpeaking', (member, speaking) => {
    if (!member || member.user?.bot) return;
    const key = `${member.guild.id}-${member.id}`;
    let trackData = voiceActivityTracker.get(key);
    if (!trackData) {
      trackData = {
        guildId: member.guild.id,
        userId: member.id,
        lastSpokeAt: Date.now(),
        joinedAt: Date.now()
      };
      voiceActivityTracker.set(key, trackData);
    }

    // `speaking` est un bitfield (0 = s'arrête de parler, >0 = parle)
    const isSpeaking = typeof speaking === 'number' ? speaking > 0 : Boolean(speaking);

    if (isSpeaking) {
      // Enregistre l'heure où il a commencé à parler
      if (!trackData.speakingStartedAt) {
        trackData.speakingStartedAt = Date.now();
      }
    } else {
      // S'est arrêté de parler : vérifier la durée de la parole
      if (trackData.speakingStartedAt) {
        const speakDuration = Date.now() - trackData.speakingStartedAt;
        // Exigence : il faut avoir parlé pendant au moins 2 secondes (2000 ms)
        if (speakDuration >= 2000) {
          trackData.lastSpokeAt = Date.now();
        }
        trackData.speakingStartedAt = null;
      }
    }
  });

  // 3. Intervalle régulier (toutes les 15 secondes) pour vérifier la durée d'inactivité
  setInterval(async () => {
    const now = Date.now();
    const INACTIVITY_TIMEOUT = 10 * 60 * 1000; // 10 minutes = 600,000 ms

    for (const [key, data] of voiceActivityTracker.entries()) {
      const { guildId, userId, lastSpokeAt } = data;

      // Récupérer le serveur et le membre depuis le cache client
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

      // Si le membre est dans le salon AFK officiel du serveur, on l'ignore
      if (guild.afkChannelId && member.voice.channelId === guild.afkChannelId) {
        continue;
      }

      // Calcul du temps d'inactivité sans parler (>= 2s)
      const inactiveDuration = now - lastSpokeAt;

      if (inactiveDuration >= INACTIVITY_TIMEOUT) {
        console.log(`[AFK Voice] Déconnexion de ${member.user.tag} (Inactif/Mute vocal depuis ${Math.round(inactiveDuration/60000)} min)`);
        
        // Déconnecter le membre du salon vocal
        await member.voice.disconnect('Inactivité vocale (>10 min sans parler)').catch(err => {
          console.error(`[AFK Voice] Impossible de déconnecter ${member.user.tag}:`, err.message);
        });

        // Tenter de lui envoyer un message privé explicatif
        await member.send(`💤 Vous avez été déconnecté du vocal sur **${guild.name}** pour inactivité (plus de 10 minutes sans parler).`).catch(() => {});

        // Nettoyer le tracker
        voiceActivityTracker.delete(key);
      }
    }
  }, 15_000);
}

module.exports = {
  setupAfkVoiceTracker
};
