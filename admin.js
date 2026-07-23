const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  EmbedBuilder,
  ChannelType,
} = require("discord.js");
const fs = require("fs");
const path = require("path");

// ─── Vocal time tracking ──────────────────────────────────────────────────────
const DATA_DIR = fs.existsSync('/data') ? '/data' : __dirname;
const VOCAL_DATA_FILE = path.join(DATA_DIR, "vocal-time.json");

function loadVocalData() {
  if (!fs.existsSync(VOCAL_DATA_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(VOCAL_DATA_FILE, "utf8"));
  } catch (err) {
    console.error("Erreur lecture vocal-time.json :", err);
    return {};
  }
}

function saveVocalData(data) {
  fs.writeFileSync(VOCAL_DATA_FILE, JSON.stringify(data, null, 2), "utf8");
}

// { guildId: { userId: { totalMs: number, joinedAt: number|null, username: string } } }
let vocalData = loadVocalData();

function getUserVocalData(guildId, userId, username) {
  if (!vocalData[guildId]) vocalData[guildId] = {};
  if (!vocalData[guildId][userId]) {
    vocalData[guildId][userId] = { totalMs: 0, joinedAt: null, username };
  }
  return vocalData[guildId][userId];
}

function formatDuration(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) return `${hours}h ${minutes}m ${seconds}s`;
  if (minutes > 0) return `${minutes}m ${seconds}s`;
  return `${seconds}s`;
}

function setupVocalTracking(client) {
  client.on("voiceStateUpdate", (oldState, newState) => {
    const guildId = newState.guild.id;
    const userId = newState.id;
    const username =
      newState.member?.user?.username || oldState.member?.user?.username || "Inconnu";

    const data = getUserVocalData(guildId, userId, username);
    data.username = username;

    const joinedChannel = !oldState.channel && newState.channel;
    const leftChannel = oldState.channel && !newState.channel;

    if (joinedChannel) {
      data.joinedAt = Date.now();
    } else if (leftChannel) {
      if (data.joinedAt) {
        data.totalMs += Date.now() - data.joinedAt;
        data.joinedAt = null;
        saveVocalData(vocalData);
      }
    }
  });
}

// ─── Admin commands definition ────────────────────────────────────────────────
const adminCommand = new SlashCommandBuilder()
  .setName("admin")
  .setDescription("Commandes d'administration")
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand((sub) =>
    sub
      .setName("spam")
      .setDescription("Envoie un message en boucle X fois dans ce salon.")
      .addStringOption((opt) =>
        opt.setName("message").setDescription("Le message à spammer").setRequired(true)
      )
      .addIntegerOption((opt) =>
        opt.setName("nombre").setDescription("Nombre de fois (1 à 20)").setRequired(true).setMinValue(1).setMaxValue(20)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName("clear")
      .setDescription("Supprime X messages dans ce salon.")
      .addIntegerOption((opt) =>
        opt.setName("nombre").setDescription("Nombre de messages à supprimer (1 à 100)").setRequired(true).setMinValue(1).setMaxValue(100)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName("mute")
      .setDescription("Rend un membre muet sur le serveur.")
      .addUserOption((opt) =>
        opt.setName("membre").setDescription("Membre à mute").setRequired(true)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName("unmute")
      .setDescription("Enlève le mute d'un membre.")
      .addUserOption((opt) =>
        opt.setName("membre").setDescription("Membre à unmute").setRequired(true)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName("kick")
      .setDescription("Expulse un membre du serveur.")
      .addUserOption((opt) =>
        opt.setName("membre").setDescription("Membre à kick").setRequired(true)
      )
      .addStringOption((opt) =>
        opt.setName("raison").setDescription("Raison du kick")
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName("ban")
      .setDescription("Bannit un membre du serveur.")
      .addUserOption((opt) =>
        opt.setName("membre").setDescription("Membre à bannir").setRequired(true)
      )
      .addStringOption((opt) =>
        opt.setName("raison").setDescription("Raison du ban")
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName("warn")
      .setDescription("Avertit un membre avec un message en MP.")
      .addUserOption((opt) =>
        opt.setName("membre").setDescription("Membre à avertir").setRequired(true)
      )
      .addStringOption((opt) =>
        opt.setName("raison").setDescription("Raison de l'avertissement").setRequired(true)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName("slowmode")
      .setDescription("Active le mode lent dans ce salon.")
      .addIntegerOption((opt) =>
        opt.setName("secondes").setDescription("Délai en secondes entre les messages (0 pour désactiver)").setRequired(true).setMinValue(0).setMaxValue(21600)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName("annonce")
      .setDescription("Envoie une annonce stylée dans un salon.")
      .addStringOption((opt) =>
        opt.setName("message").setDescription("Contenu de l'annonce").setRequired(true)
      )
      .addChannelOption((opt) =>
        opt.setName("salon").setDescription("Salon où envoyer l'annonce (défaut: salon actuel)").addChannelTypes(ChannelType.GuildText)
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName("lock")
      .setDescription("Verrouille ce salon (plus personne ne peut écrire).")
  )
  .addSubcommand((sub) =>
    sub
      .setName("unlock")
      .setDescription("Déverrouille ce salon.")
  );

const vocalCommand = new SlashCommandBuilder()
  .setName("vocal")
  .setDescription("Statistiques de temps en vocal")
  .addSubcommand((sub) =>
    sub
      .setName("time")
      .setDescription("Affiche le temps passé en vocal.")
      .addUserOption((opt) =>
        opt.setName("player").setDescription("Joueur à consulter (défaut: toi)")
      )
  )
  .addSubcommand((sub) =>
    sub
      .setName("top")
      .setDescription("Affiche le classement des temps vocaux du serveur.")
  );

// ─── Admin command handler ────────────────────────────────────────────────────
async function handleAdminCommand(interaction) {
  const subcommand = interaction.options.getSubcommand();

  // SPAM
  if (subcommand === "spam") {
    const message = interaction.options.getString("message");
    const nombre = interaction.options.getInteger("nombre");

    await interaction.reply({ content: `✅ Spam en cours (${nombre} messages)...`, ephemeral: true });

    for (let i = 0; i < nombre; i++) {
      await interaction.channel.send(message).catch(() => {});
      await new Promise((r) => setTimeout(r, 500));
    }
    return;
  }

  // CLEAR
  if (subcommand === "clear") {
    const nombre = interaction.options.getInteger("nombre");

    try {
      const messages = await interaction.channel.messages.fetch({ limit: nombre });
      const deletable = messages.filter(
        (m) => Date.now() - m.createdTimestamp < 14 * 24 * 60 * 60 * 1000
      );
      await interaction.channel.bulkDelete(deletable, true);
      await interaction.reply({ content: `🗑️ **${deletable.size}** message(s) supprimé(s) !`, ephemeral: true });
    } catch (err) {
      console.error("Erreur /admin clear :", err);
      await interaction.reply({ content: "❌ Erreur lors de la suppression. Les messages de plus de 14 jours ne peuvent pas être supprimés en masse.", ephemeral: true });
    }
    return;
  }

  // MUTE
  if (subcommand === "mute") {
    const membre = interaction.options.getMember("membre");
    try {
      if (membre.voice?.channel) {
        await membre.voice.setMute(true, "Mute admin");
      }
      await interaction.reply({ content: `🔇 **${membre.user.username}** a été mis en muet.` });
    } catch (err) {
      await interaction.reply({ content: "❌ Impossible de muter ce membre.", ephemeral: true });
    }
    return;
  }

  // UNMUTE
  if (subcommand === "unmute") {
    const membre = interaction.options.getMember("membre");
    try {
      if (membre.voice?.channel) {
        await membre.voice.setMute(false, "Unmute admin");
      }
      await interaction.reply({ content: `🔊 **${membre.user.username}** n'est plus muet.` });
    } catch (err) {
      await interaction.reply({ content: "❌ Impossible d'unmuter ce membre.", ephemeral: true });
    }
    return;
  }

  // KICK
  if (subcommand === "kick") {
    const membre = interaction.options.getMember("membre");
    const raison = interaction.options.getString("raison") || "Aucune raison précisée";

    if (membre.id === interaction.guild.ownerId) {
      return interaction.reply({ content: "❌ Impossible de kick le propriétaire du serveur.", ephemeral: true });
    }

    try {
      await membre.send(`👢 Tu as été expulsé(e) de **${interaction.guild.name}**.\n**Raison :** ${raison}`).catch(() => {});
      await membre.kick(raison);
      await interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setTitle("👢 Membre expulsé")
            .addFields(
              { name: "Membre", value: `${membre.user.tag}`, inline: true },
              { name: "Par", value: `${interaction.user.tag}`, inline: true },
              { name: "Raison", value: raison }
            )
            .setColor(0xff9900)
            .setTimestamp()
        ]
      });
    } catch (err) {
      await interaction.reply({ content: "❌ Impossible de kick ce membre.", ephemeral: true });
    }
    return;
  }

  // BAN
  if (subcommand === "ban") {
    const membre = interaction.options.getMember("membre");
    const raison = interaction.options.getString("raison") || "Aucune raison précisée";

    if (membre.id === interaction.guild.ownerId) {
      return interaction.reply({ content: "❌ Impossible de bannir le propriétaire du serveur.", ephemeral: true });
    }

    try {
      await membre.send(`🔨 Tu as été banni(e) de **${interaction.guild.name}**.\n**Raison :** ${raison}`).catch(() => {});
      await membre.ban({ reason: raison });
      await interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setTitle("🔨 Membre banni")
            .addFields(
              { name: "Membre", value: `${membre.user.tag}`, inline: true },
              { name: "Par", value: `${interaction.user.tag}`, inline: true },
              { name: "Raison", value: raison }
            )
            .setColor(0xff0000)
            .setTimestamp()
        ]
      });
    } catch (err) {
      await interaction.reply({ content: "❌ Impossible de bannir ce membre.", ephemeral: true });
    }
    return;
  }

  // WARN
  if (subcommand === "warn") {
    const membre = interaction.options.getMember("membre");
    const raison = interaction.options.getString("raison");

    const embed = new EmbedBuilder()
      .setTitle("⚠️ Avertissement")
      .setDescription(`Tu as reçu un avertissement sur **${interaction.guild.name}**.`)
      .addFields({ name: "Raison", value: raison })
      .setColor(0xffcc00)
      .setTimestamp();

    try {
      await membre.send({ embeds: [embed] }).catch(() => {});
      await interaction.reply({
        embeds: [
          new EmbedBuilder()
            .setTitle("⚠️ Membre averti")
            .addFields(
              { name: "Membre", value: `${membre.user.tag}`, inline: true },
              { name: "Par", value: `${interaction.user.tag}`, inline: true },
              { name: "Raison", value: raison }
            )
            .setColor(0xffcc00)
            .setTimestamp()
        ]
      });
    } catch (err) {
      await interaction.reply({ content: "❌ Impossible d'envoyer le warn.", ephemeral: true });
    }
    return;
  }

  // SLOWMODE
  if (subcommand === "slowmode") {
    const secondes = interaction.options.getInteger("secondes");
    try {
      await interaction.channel.setRateLimitPerUser(secondes);
      const msg = secondes === 0
        ? "✅ Mode lent désactivé."
        : `🐢 Mode lent activé : **${secondes} seconde(s)** entre chaque message.`;
      await interaction.reply({ content: msg });
    } catch (err) {
      await interaction.reply({ content: "❌ Impossible de modifier le slowmode.", ephemeral: true });
    }
    return;
  }

  // ANNONCE
  if (subcommand === "annonce") {
    const message = interaction.options.getString("message");
    const salon = interaction.options.getChannel("salon") || interaction.channel;

    const embed = new EmbedBuilder()
      .setTitle("📢 Annonce")
      .setDescription(message)
      .setColor(0x5865f2)
      .setAuthor({ name: interaction.user.username, iconURL: interaction.user.displayAvatarURL() })
      .setTimestamp();

    try {
      await salon.send({ content: "@everyone", embeds: [embed] });
      await interaction.reply({ content: `✅ Annonce envoyée dans ${salon}.`, ephemeral: true });
    } catch (err) {
      await interaction.reply({ content: "❌ Impossible d'envoyer l'annonce dans ce salon.", ephemeral: true });
    }
    return;
  }

  // LOCK
  if (subcommand === "lock") {
    try {
      await interaction.channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { SendMessages: false });
      await interaction.reply({ content: "🔒 Salon verrouillé. Plus personne ne peut écrire." });
    } catch (err) {
      await interaction.reply({ content: "❌ Impossible de verrouiller ce salon.", ephemeral: true });
    }
    return;
  }

  // UNLOCK
  if (subcommand === "unlock") {
    try {
      await interaction.channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { SendMessages: null });
      await interaction.reply({ content: "🔓 Salon déverrouillé. Tout le monde peut à nouveau écrire." });
    } catch (err) {
      await interaction.reply({ content: "❌ Impossible de déverrouiller ce salon.", ephemeral: true });
    }
    return;
  }
}

// ─── Vocal command handler ────────────────────────────────────────────────────
async function handleVocalCommand(interaction) {
  const subcommand = interaction.options.getSubcommand();
  const guildId = interaction.guildId;

  if (subcommand === "time") {
    const targetUser = interaction.options.getUser("player") || interaction.user;
    const targetMember = interaction.options.getMember("player") || interaction.member;
    const data = vocalData[guildId]?.[targetUser.id];

    let totalMs = data?.totalMs || 0;

    // Add current session if they're in voice right now
    if (data?.joinedAt) {
      totalMs += Date.now() - data.joinedAt;
    }

    const embed = new EmbedBuilder()
      .setTitle("🎙️ Temps en vocal")
      .setDescription(totalMs === 0
        ? `**${targetMember.displayName}** n'a pas encore passé de temps en vocal.`
        : `**${targetMember.displayName}** a passé **${formatDuration(totalMs)}** en salon vocal sur ce serveur.`
      )
      .setColor(0x5865f2)
      .setThumbnail(targetUser.displayAvatarURL())
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  }

  if (subcommand === "top") {
    const guildData = vocalData[guildId] || {};

    const entries = Object.entries(guildData).map(([userId, data]) => {
      let totalMs = data.totalMs || 0;
      if (data.joinedAt) totalMs += Date.now() - data.joinedAt;
      return { userId, username: data.username, totalMs };
    });

    entries.sort((a, b) => b.totalMs - a.totalMs);
    const top10 = entries.slice(0, 10);

    if (top10.length === 0) {
      return interaction.reply({ content: "❌ Aucune donnée vocale pour ce serveur.", ephemeral: true });
    }

    const medals = ["🥇", "🥈", "🥉"];
    const lines = top10.map((entry, i) => {
      const medal = medals[i] || `**${i + 1}.**`;
      return `${medal} <@${entry.userId}> — ${formatDuration(entry.totalMs)}`;
    });

    const embed = new EmbedBuilder()
      .setTitle("🎙️ Top vocal du serveur")
      .setDescription(lines.join("\n"))
      .setColor(0xffd700)
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  }
}

module.exports = {
  adminCommand,
  vocalCommand,
  handleAdminCommand,
  handleVocalCommand,
  setupVocalTracking,
};
