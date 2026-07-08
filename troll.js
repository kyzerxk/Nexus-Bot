const {
  SlashCommandBuilder,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
} = require("discord.js");

const MESSAGES_TROLL = [
  (pseudo, nombre) => `🚀 ${pseudo} vient d'être téléporté ${nombre} fois dans différents salons !`,
  (pseudo, nombre) => `😂 ${pseudo} a subi ${nombre} déplacements. Quel enfer !`,
  (pseudo, nombre) => `🎯 ${pseudo} n'a pas survécu aux ${nombre} téléportations.`,
  (pseudo, nombre) => `🌀 ${pseudo} a voyagé ${nombre} fois entre les salons vocaux !`,
];

const FUNNY_NAMES = [
  "Clown du serveur 🤡",
  "Je pue des pieds 🦶",
  "Noob en chef 💩",
  "Pigeon voyageur 🕊️",
  "Gros bébé 👶",
  "Roi des boulets 👑",
  "Kévin 🎮",
  "Fan de Jul 👽",
  "Ouin ouin 😭",
  "J'ai raté ma vie 📉"
];

const CREEPY_MESSAGES = [
  "Je sais ce que tu as fait hier soir...",
  "Ne regarde pas derrière toi. 👁️",
  "Tu penses être seul ? Réfléchis bien.",
  "La prochaine fois, ferme ta porte à clé.",
  "Pourquoi tu as dit ça ? Ça me blesse profondément.",
  "Il y a quelqu'un dans tes murs."
];

const trollCommand = new SlashCommandBuilder()
  .setName("troll")
  .setDescription("Commandes pour troll tes amis")
  .setDefaultMemberPermissions(PermissionFlagsBits.MoveMembers)
  .addSubcommand((subcommand) =>
    subcommand
      .setName("move")
      .setDescription("Déplace une personne plusieurs fois dans des salons vocaux aléatoires.")
      .addUserOption((option) => option.setName("pseudo").setDescription("La personne à troll").setRequired(true))
      .addIntegerOption((option) => option.setName("nombre").setDescription("Nombre de déplacements (1 à 20)").setRequired(true).setMinValue(1).setMaxValue(20))
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("rename")
      .setDescription("Renomme une personne avec un pseudo honteux aléatoire.")
      .addUserOption((option) => option.setName("pseudo").setDescription("La personne à troll").setRequired(true))
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("fakeban")
      .setDescription("Fait croire à une personne qu'elle s'est fait bannir.")
      .addUserOption((option) => option.setName("pseudo").setDescription("La personne à troll").setRequired(true))
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("ghostping")
      .setDescription("Ping un utilisateur puis supprime le message instantanément.")
      .addUserOption((option) => option.setName("pseudo").setDescription("La personne à troll").setRequired(true))
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("deafen")
      .setDescription("Rend la cible muette et sourde sur le serveur pendant 10 secondes.")
      .addUserOption((option) => option.setName("pseudo").setDescription("La personne à troll").setRequired(true))
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("creepy")
      .setDescription("Envoie un MP complètement wtf et flippant à la victime.")
      .addUserOption((option) => option.setName("pseudo").setDescription("La personne à troll").setRequired(true))
  )
  .addSubcommand((subcommand) =>
    subcommand
      .setName("fakekick")
      .setDescription("Fait croire à un kick avec un faux log et le déconnecte du vocal.")
      .addUserOption((option) => option.setName("pseudo").setDescription("La personne à troll").setRequired(true))
  );

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForVoice(target, timeout = 60000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    await target.fetch(true).catch(() => {});
    if (target.voice.channel) return true;
    await wait(1000);
  }
  return false;
}

// Handler functions (Move, Rename, Fakeban, Ghostping)
async function handleTrollMove(interaction, target) {
  const nombre = interaction.options.getInteger("nombre");
  const currentVoiceChannel = target.voice?.channel;

  if (!currentVoiceChannel) {
    return interaction.reply({
      content: `❌ ${target.user.username} n'est connecté à aucun salon vocal.`,
      ephemeral: true,
    });
  }

  await interaction.reply({
    content: `😈 Téléportation de <@${target.id}> en cours... (${nombre} déplacements)`,
    fetchReply: true,
  });

  try {
    for (let i = 0; i < nombre; i++) {
      if (!target.voice.channel) {
        await interaction.followUp({
          content: `⏳ <@${target.id}> s'est déconnecté, j'attends qu'il revienne...`,
          ephemeral: true,
        }).catch(() => {});

        const back = await waitForVoice(target);

        if (!back) {
          await interaction.followUp({
            content: "❌ Le membre n'est pas revenu dans les 60 secondes.",
            ephemeral: true,
          }).catch(() => {});
          break;
        }
      }

      const voiceChannels = interaction.guild.channels.cache.filter(
        (channel) =>
          channel.type === ChannelType.GuildVoice &&
          channel.id !== target.voice.channel.id &&
          (channel.userLimit === 0 || channel.members.size < channel.userLimit)
      );

      if (voiceChannels.size === 0) break;

      const randomChannel = voiceChannels.random();

      try {
        await target.voice.setChannel(randomChannel, "Troll entre amis (/troll)");
      } catch {
        i--;
        continue;
      }

      await wait(500);
    }

    await interaction.editReply({ content: "✅ Téléportation terminée." });
  } catch (error) {
    console.error("Erreur /troll move :", error);
    const errText = "❌ Je n'ai pas pu déplacer ce membre (vérifie mes permissions).";
    if (interaction.replied) return interaction.editReply({ content: errText });
    return interaction.reply({ content: errText, ephemeral: true });
  }
}

async function handleTrollRename(interaction, target) {
  const originalName = target.displayName;
  const newName = FUNNY_NAMES[Math.floor(Math.random() * FUNNY_NAMES.length)];
  
  if (target.id === interaction.guild.ownerId) {
    return interaction.reply({ content: "❌ Je ne peux pas renommer le propriétaire du serveur !", ephemeral: true });
  }

  try {
    await target.setNickname(newName, "Troll rename");
    await interaction.reply({ content: `✅ J'ai renommé **${originalName}** en **${newName}** ! 🤣` });

    setTimeout(async () => {
      try {
        await target.setNickname(originalName, "Fin du troll rename");
      } catch (err) {}
    }, 30000);

  } catch (error) {
    console.error("Erreur /troll rename :", error);
    interaction.reply({ content: "❌ Je n'ai pas pu renommer ce membre. Il a peut-être un rôle plus haut que moi !", ephemeral: true });
  }
}

async function handleTrollFakeban(interaction, target) {
  const embed = new EmbedBuilder()
    .setTitle("🔨 Vous avez été banni(e)")
    .setDescription(`**${target.user.username}**, tu as été banni(e) de **${interaction.guild.name}** pour la raison suivante : \n\n\`T'es trop nul(le) mdr\``)
    .setColor(0xff0000)
    .setTimestamp();

  await interaction.reply({ content: `✅ Message de faux ban envoyé à ${target.user.username}.`, ephemeral: true });

  try {
    await target.send({ embeds: [embed] }).catch(() => {});
    
    if (target.voice?.channel) {
      await target.voice.disconnect("Fake ban troll");
    }
    
    await interaction.channel.send(`🔨 **${target.user.username}** a été banni du serveur.`);
  } catch (error) {
    console.error("Erreur /troll fakeban :", error);
  }
}

async function handleTrollGhostping(interaction, target) {
  await interaction.reply({ content: "✅ Fantôme envoyé.", ephemeral: true });
  try {
    const msg = await interaction.channel.send(`<@${target.id}>`);
    await msg.delete();
  } catch (error) {
    console.error("Erreur /troll ghostping :", error);
  }
}

async function handleTrollDeafen(interaction, target) {
  if (!target.voice?.channel) {
    return interaction.reply({ content: `❌ ${target.user.username} n'est pas en vocal. Impossible de le rendre sourd.`, ephemeral: true });
  }

  try {
    await target.voice.setDeaf(true, "Troll deafen");
    await target.voice.setMute(true, "Troll mute");
    await interaction.reply({ content: `✅ **${target.user.username}** est maintenant sourd et muet pour 10 secondes ! 🤐` });

    setTimeout(async () => {
      try {
        await target.voice.setDeaf(false, "Fin du troll deafen");
        await target.voice.setMute(false, "Fin du troll mute");
      } catch (err) {}
    }, 10000);
  } catch (error) {
    console.error("Erreur /troll deafen :", error);
    interaction.reply({ content: "❌ Impossible de rendre muet ce membre. A-t-il des permissions supérieures ?", ephemeral: true });
  }
}

async function handleTrollCreepy(interaction, target) {
  const msg = CREEPY_MESSAGES[Math.floor(Math.random() * CREEPY_MESSAGES.length)];
  
  await interaction.reply({ content: `✅ Message creepy envoyé. 👁️`, ephemeral: true });
  try {
    await target.send(`*${msg}*`).catch(() => {});
  } catch (error) {}
}

async function handleTrollFakekick(interaction, target) {
  const embed = new EmbedBuilder()
    .setTitle("👢 Vous avez été expulsé(e)")
    .setDescription(`Tu as été kick de **${interaction.guild.name}** pour la raison : \n\n\`Oust ! Va prendre l'air.\``)
    .setColor(0xff9900)
    .setTimestamp();

  await interaction.reply({ content: `✅ Faux kick activé sur ${target.user.username}.`, ephemeral: true });

  try {
    await target.send({ embeds: [embed] }).catch(() => {});
    
    if (target.voice?.channel) {
      await target.voice.disconnect("Fake kick troll");
    }
    
    await interaction.channel.send(`👢 **${target.user.username}** a été expulsé(e) du serveur.`);
  } catch (error) {}
}

async function handleTrollCommand(interaction) {
  const subcommand = interaction.options.getSubcommand();
  const target = interaction.options.getMember("pseudo");

  if (!target) {
    return interaction.reply({ content: "❌ Je ne trouve pas ce membre.", ephemeral: true });
  }

  if (subcommand === "move") {
    await handleTrollMove(interaction, target);
  } else if (subcommand === "rename") {
    await handleTrollRename(interaction, target);
  } else if (subcommand === "fakeban") {
    await handleTrollFakeban(interaction, target);
  } else if (subcommand === "ghostping") {
    await handleTrollGhostping(interaction, target);
  } else if (subcommand === "deafen") {
    await handleTrollDeafen(interaction, target);
  } else if (subcommand === "creepy") {
    await handleTrollCreepy(interaction, target);
  } else if (subcommand === "fakekick") {
    await handleTrollFakekick(interaction, target);
  }
}

module.exports = { trollCommand, handleTrollCommand };
