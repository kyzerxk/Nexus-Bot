/**
 * ============================================================
 *  afk-voice.js — Gestion de déconnexion automatique vocale après 1 heure
 * ============================================================
 *  Déconnecte automatiquement du vocal toute personne connectée depuis 1 heure (60 min),
 *  qu'elle parle, ne parle pas, ou qu'elle soit mute / casque mute.
 */

// Tracking du temps de présence en vocal : key = "guildId-userId"
// Value = { guildId: string, userId: string, joinedAt: number }
const voiceActivityTracker = new Map();

/**
 * Configure la déconnexion automatique au bout d'une heure de vocal
 * @param {Client} client 
 */
function setupAfkVoiceTracker(client) {
  // 1. Suivi des entrées / sorties de salon vocal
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

    // Si le membre vient de rejoindre un salon vocal (ou s'il n'est pas encore suivi)
    if (!voiceActivityTracker.has(key)) {
      voiceActivityTracker.set(key, {
        guildId,
        userId,
        joinedAt: Date.now()
      });
    }
  });

  // 2. Vérification toutes les 30 secondes pour kick vocal les personnes là depuis >= 1 heure (60 min)
  setInterval(async () => {
    const now = Date.now();
    const ONE_HOUR_MS = 60 * 60 * 1000; // 1 heure = 60 minutes = 3 600 000 ms

    for (const [key, data] of voiceActivityTracker.entries()) {
      const { guildId, userId, joinedAt } = data;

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

      const sessionDuration = now - joinedAt;

      if (sessionDuration >= ONE_HOUR_MS) {
        console.log(`[AFK Voice] Déconnexion de ${member.user.tag} après 1 heure de présence en vocal.`);

        // Déconnecter du salon vocal
        await member.voice.disconnect('Présence en vocal supérieure à 1 heure').catch(err => {
          console.error(`[AFK Voice] Erreur déconnexion ${member.user.tag}:`, err.message);
        });

        // Envoi d'un MP explicatif
        await member.send(`💤 Vous avez été déconnecté du vocal sur **${guild.name}** car vous y étiez depuis plus d'une heure.`).catch(() => {});

        voiceActivityTracker.delete(key);
      }
    }
  }, 30_000);
}

module.exports = {
  setupAfkVoiceTracker
};
