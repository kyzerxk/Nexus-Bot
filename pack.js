const fs = require('fs');
const path = require('path');
const { SlashCommandBuilder, EmbedBuilder, PermissionFlagsBits } = require('discord.js');

const PACK_FILE = path.join(__dirname, 'packs.json');

// ─── Data helpers ─────────────────────────────────────────────────────────────
function loadPacks() {
  if (!fs.existsSync(PACK_FILE)) return {};
  try {
    return JSON.parse(fs.readFileSync(PACK_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function savePacks(data) {
  fs.writeFileSync(PACK_FILE, JSON.stringify(data, null, 2), 'utf8');
}

// ─── Command definition ───────────────────────────────────────────────────────
const packCommand = new SlashCommandBuilder()
  .setName('pack')
  .setDescription('Gère les packs de texture')
  .addSubcommand(sub =>
    sub
      .setName('add')
      .setDescription('Ajoute un pack de texture (admin seulement)')
      .addStringOption(opt =>
        opt.setName('nom').setDescription('Nom du pack').setRequired(true)
      )
      .addStringOption(opt =>
        opt.setName('lien').setDescription('Lien de téléchargement du pack').setRequired(true)
      )
      .addStringOption(opt =>
        opt.setName('description').setDescription('Description du pack (optionnel)')
      )
      .addRoleOption(opt =>
        opt.setName('role').setDescription('Rôle requis pour voir/obtenir ce pack (optionnel)')
      )
  )
  .addSubcommand(sub =>
    sub
      .setName('get')
      .setDescription('Obtiens le lien d\'un pack de texture')
      .addStringOption(opt =>
        opt.setName('nom')
           .setDescription('Nom du pack')
           .setRequired(true)
           .setAutocomplete(true)
      )
  )
  .addSubcommand(sub =>
    sub
      .setName('liste')
      .setDescription('Affiche tous les packs de texture disponibles')
  )
  .addSubcommand(sub =>
    sub
      .setName('supprimer')
      .setDescription('Supprime un pack de texture (admin seulement)')
      .addStringOption(opt =>
        opt.setName('nom')
           .setDescription('Nom du pack à supprimer')
           .setRequired(true)
           .setAutocomplete(true)
      )
  );

// ─── Handler ──────────────────────────────────────────────────────────────────
async function handlePackCommand(interaction) {
  const sub = interaction.options.getSubcommand();
  const guildId = interaction.guildId;
  const packs = loadPacks();
  if (!packs[guildId]) packs[guildId] = {};

  // ADD
  if (sub === 'add') {
    if (!interaction.memberPermissions.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({ content: '❌ Seuls les admins peuvent ajouter des packs.', ephemeral: true });
    }

    const nom = interaction.options.getString('nom').trim();
    const lien = interaction.options.getString('lien').trim();
    const description = interaction.options.getString('description') || null;
    const role = interaction.options.getRole('role') || null;

    // Validate URL
    try {
      new URL(lien);
    } catch {
      return interaction.reply({ content: '❌ Le lien fourni n\'est pas une URL valide.', ephemeral: true });
    }

    const nomKey = nom.toLowerCase();
    const alreadyExists = packs[guildId][nomKey];

    packs[guildId][nomKey] = {
      nom,
      lien,
      description,
      roleId: role ? role.id : null,
      ajoutePar: interaction.user.username,
      ajouteLe: new Date().toISOString(),
    };
    savePacks(packs);

    return interaction.reply({
      content: alreadyExists
        ? `🔄 Pack **${nom}** mis à jour avec succès !`
        : `✅ Pack **${nom}** ajouté avec succès !`,
      ephemeral: true,
    });
  }

  // GET
  if (sub === 'get') {
    const nom = interaction.options.getString('nom').trim();
    const nomKey = nom.toLowerCase();
    const pack = packs[guildId][nomKey];
    
    const isAdmin = interaction.memberPermissions.has(PermissionFlagsBits.Administrator);

    if (!pack) {
      const allowedPacks = Object.keys(packs[guildId] || {}).filter(k => {
          const p = packs[guildId][k];
          return !p.roleId || isAdmin || interaction.member.roles.cache.has(p.roleId);
      });
      const hint = allowedPacks.length > 0
        ? `\nPacks disponibles : ${allowedPacks.map(k => `\`${packs[guildId][k].nom}\``).join(', ')}`
        : '\nAucun pack enregistré pour l\'instant.';
      return interaction.reply({ content: `❌ Pack **${nom}** introuvable.${hint}`, ephemeral: true });
    }

    if (pack.roleId && !isAdmin && !interaction.member.roles.cache.has(pack.roleId)) {
      return interaction.reply({ content: `❌ Tu n'as pas la permission d'obtenir le pack **${pack.nom}**. Il te faut le rôle <@&${pack.roleId}>.`, ephemeral: true });
    }

    const embed = new EmbedBuilder()
      .setTitle(`🎨 ${pack.nom}`)
      .setColor(0x7b2cff)
      .addFields({ name: '🔗 Lien de téléchargement', value: pack.lien });

    if (pack.description) {
      embed.addFields({ name: '📝 Description', value: pack.description });
    }

    embed.setFooter({ text: `Ajouté par ${pack.ajoutePar}` }).setTimestamp(new Date(pack.ajouteLe));

    if (pack.roleId) {
      try {
        await interaction.user.send({ embeds: [embed] });
        return interaction.reply({ content: `✅ Le pack spécial **${pack.nom}** t'a été envoyé en message privé !`, ephemeral: true });
      } catch (e) {
        return interaction.reply({ content: `❌ Je n'ai pas pu t'envoyer de message privé (tes MP sont peut-être fermés).`, ephemeral: true });
      }
    }

    return interaction.reply({ embeds: [embed] });
  }

  // LISTE
  if (sub === 'liste') {
    const isAdmin = interaction.memberPermissions.has(PermissionFlagsBits.Administrator) || interaction.memberPermissions.has(PermissionFlagsBits.ManageMessages);
    
    if (!isAdmin) {
      return interaction.reply({ content: '❌ La commande `/pack liste` est réservée aux modérateurs.', ephemeral: true });
    }

    const packList = Object.values(packs[guildId] || {});

    if (packList.length === 0) {
      return interaction.reply({ content: '❌ Aucun pack de texture enregistré ou accessible pour toi sur ce serveur.', ephemeral: true });
    }

    const embed = new EmbedBuilder()
      .setTitle('🎨 Packs de texture disponibles')
      .setColor(0x7b2cff)
      .setDescription(
        packList.map((pack, i) => {
          const roleMention = pack.roleId ? ` \`[Rôle requis: @${interaction.guild.roles.cache.get(pack.roleId)?.name || 'inconnu'}]\`` : '';
          return `**${i + 1}. ${pack.nom}**${roleMention}${pack.description ? `\n> ${pack.description}` : ''}\n🔗 [Télécharger](${pack.lien})`;
        }).join('\n\n')
      )
      .setFooter({ text: `${packList.length} pack(s) disponible(s)` })
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  }

  // SUPPRIMER
  if (sub === 'supprimer') {
    if (!interaction.memberPermissions.has(PermissionFlagsBits.Administrator)) {
      return interaction.reply({ content: '❌ Seuls les admins peuvent supprimer des packs.', ephemeral: true });
    }

    const nom = interaction.options.getString('nom').trim();
    const nomKey = nom.toLowerCase();

    if (!packs[guildId][nomKey]) {
      return interaction.reply({ content: `❌ Pack **${nom}** introuvable.`, ephemeral: true });
    }

    const vraiNom = packs[guildId][nomKey].nom;
    delete packs[guildId][nomKey];
    savePacks(packs);

    return interaction.reply({ content: `✅ Pack **${vraiNom}** supprimé.`, ephemeral: true });
  }
}

async function handlePackAutocomplete(interaction) {
  const guildId = interaction.guildId;
  const packs = loadPacks();
  if (!packs[guildId]) return interaction.respond([]);

  const isAdmin = interaction.memberPermissions.has(PermissionFlagsBits.Administrator);
  
  // Filter packs based on role access
  const allowedPacks = Object.values(packs[guildId]).filter(p => {
    return !p.roleId || isAdmin || interaction.member.roles.cache.has(p.roleId);
  });

  const saisie = interaction.options.getFocused().toLowerCase();
  
  const resultats = allowedPacks
    .filter(p => p.nom.toLowerCase().includes(saisie))
    .slice(0, 25);

  await interaction.respond(
    resultats.map(p => ({ name: p.nom, value: p.nom }))
  );
}

module.exports = { packCommand, handlePackCommand, handlePackAutocomplete };
