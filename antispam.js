const { EmbedBuilder } = require('discord.js');

// Trackers
const spamTracker = new Map();
const mentionTracker = new Map();

// Configuration Anti-Spam
const SPAM_THRESHOLD = 4;      // + de 3 messages = 4
const SPAM_WINDOW_MS  = 5000;  // en moins de 5 secondes
const SPAM_MUTE_MS = 10 * 60 * 1000; // Mute de 5 minutes

// Configuration Anti-Mention
const MENTION_THRESHOLD = 3;     // + de 1 fois = 2
const MENTION_WINDOW_MS = 3000;  // en moins de 3 secondes
const MENTION_MUTE_MS = 5 * 60 * 1000; // Mute de 1 heure

const SPAM_MESSAGES = [
  (user) => `${user} Tu crois que c'est une machine à écrire ici ? 🖨️ Calme tes doigts.`,
  (user) => `${user} 5 messages en 4 secondes... t'as pas de vie en dehors de ce clavier ? 💀`,
  (user) => `${user} Le salon t'a rien fait. Arrête de le bombarder. 💣`,
  (user) => `${user} C'est pas un speedrun de messages ici. Pose le clavier. ⌨️`,
  (user) => `${user} Ton internet a l'air de très bien marcher, dommage que ton cerveau suive pas au même rythme. 🧠`,
  (user) => `${user} ANTI SPAM ACTIVÉ. Toi : désactivé. 🚫`,
  (user) => `${user} Tu viens de gagner le titre de "Meilleur spammeur du mois". Bravo. 🏆`,
  (user) => `${user} Respire. Fais une pause. Bois de l'eau. Reviens quand t'es calmé. 💧`,
  (user) => `${user} Mon détecteur de spam vibre tellement fort qu'il va tomber de la table. 📳`,
  (user) => `${user} Bro tu spam plus vite que je peux lire. T'es une IA ou quoi ? 🤖`,
];

const SPAM_COLORS = [0xff4757, 0xff6348, 0xff7f50, 0xffa502, 0xffdd59];

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

async function getOrCreateMuteRole(guild) {
  let muteRole = guild.roles.cache.find(r => r.name.toLowerCase() === 'muet' || r.name.toLowerCase() === 'muted');
  if (!muteRole) {
    try {
      muteRole = await guild.roles.create({
        name: 'Muet',
        color: 0x808080,
        reason: 'Rôle anti-spam pour bloquer uniquement l\'écriture (accès vocal conservé)',
      });
      // Appliquer la permission sur tous les salons textuels actuels
      for (const channel of guild.channels.cache.values()) {
        if (channel.isTextBased()) {
          await channel.permissionOverwrites.create(muteRole, {
            SendMessages: false,
            AddReactions: false
          }).catch(() => {});
        }
      }
    } catch (err) {
      console.error("Erreur lors de la création du rôle Muet :", err);
    }
  }
  return muteRole;
}

async function handleSpamMessage(message) {
  if (message.author.bot || !message.guild || !message.member) return false;

  const guildId = message.guild.id;
  const userId  = message.author.id;
  const now     = Date.now();

  // ── ANTI MENTION ────────────────────────────────────────────────────────────
  const hasMention = message.mentions.users.size > 0 || message.mentions.roles.size > 0;
  if (hasMention) {
    if (!mentionTracker.has(guildId)) mentionTracker.set(guildId, new Map());
    const gMentionMap = mentionTracker.get(guildId);
    if (!gMentionMap.has(userId)) gMentionMap.set(userId, []);

    const mTimestamps = gMentionMap.get(userId).filter(t => now - t < MENTION_WINDOW_MS);
    mTimestamps.push(now);
    gMentionMap.set(userId, mTimestamps);

    if (mTimestamps.length >= MENTION_THRESHOLD) {
      gMentionMap.set(userId, []); // reset
      try {
        const muteRole = await getOrCreateMuteRole(message.guild);
        if (muteRole) {
          await message.member.roles.add(muteRole, "Anti-spam : abus de mentions");
          setTimeout(() => {
            message.member.roles.remove(muteRole, "Fin de la sanction anti-spam").catch(() => {});
          }, MENTION_MUTE_MS);
        }

        const embed = new EmbedBuilder()
          .setTitle('🚨 Abus de mentions !')
          .setDescription(`${message.author} a été rendu muet à l'écrit pendant **10 minutes** pour avoir mentionné trop vite (accès vocal conservé).`)
          .setColor(0xff0000)
          .setTimestamp();
        await message.channel.send({ embeds: [embed] });
      } catch (err) {
        console.error("Impossible de mute pour mention :", err);
      }
      return true; // Stop processing further
    }
  }

  // ── ANTI SPAM ───────────────────────────────────────────────────────────────
  if (!spamTracker.has(guildId)) spamTracker.set(guildId, new Map());
  const guildMap = spamTracker.get(guildId);

  if (!guildMap.has(userId)) guildMap.set(userId, []);
  
  // Track object { msg, time } to allow deletion
  const msgs = guildMap.get(userId).filter(m => now - m.time < SPAM_WINDOW_MS);
  msgs.push({ msg: message, time: now });
  guildMap.set(userId, msgs);

  if (msgs.length >= SPAM_THRESHOLD) {
    guildMap.set(userId, []); // reset

    // Delete the spam messages
    const msgsToDelete = msgs.map(m => m.msg).filter(m => m.deletable);
    for (const msg of msgsToDelete) {
      await msg.delete().catch(() => {});
    }

    // Mute the user (Role)
    try {
      const muteRole = await getOrCreateMuteRole(message.guild);
      if (muteRole) {
        await message.member.roles.add(muteRole, "Anti-spam : spam de messages");
        setTimeout(() => {
          message.member.roles.remove(muteRole, "Fin de la sanction anti-spam").catch(() => {});
        }, SPAM_MUTE_MS);
      }
    } catch (err) {
      console.error("Impossible de mute pour spam :", err);
    }

    // Send the funny message
    const embed = new EmbedBuilder()
      .setTitle('🚨 Spam détecté !')
      .setDescription(pickRandom(SPAM_MESSAGES)(message.author.toString()) + `\n\n🔇 **Rendu muet à l'écrit pour 5 minutes.**`)
      .setColor(pickRandom(SPAM_COLORS))
      .setFooter({ text: 'Nexus Bot — anti-spam' })
      .setTimestamp();

    await message.channel.send({
      embeds: [embed],
      allowedMentions: { users: [userId] },
    }).catch(() => {});

    return true;
  }

  return false;
}

module.exports = { handleSpamMessage };
