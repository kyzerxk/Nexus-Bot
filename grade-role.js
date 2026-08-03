const { SlashCommandBuilder, PermissionFlagsBits, MessageFlags } = require('discord.js');
const { db } = require('./database');

// Mapping : nom affiché dans le dropdown Discord → grade envoyé au site
// Ordre croissant : le dernier est le grade le plus élevé.
const GRADE_MAP = [
  { discordName: 'Stagiaire',                siteGrade: 'Stagiaire' },
  { discordName: 'Apprenti → Associé',       siteGrade: 'Associé' },
  { discordName: 'Membre → Revendeur',       siteGrade: 'Revendeur' },
  { discordName: 'Membre + → Négociant',     siteGrade: 'Négociant' },
  { discordName: 'Commando → Manager',       siteGrade: 'Manager' },
  { discordName: 'Élite → Régisseur',        siteGrade: 'Régisseur' },
  { discordName: 'Sous Chef → Dir. Opé.',   siteGrade: 'Directeur des opérations' },
  { discordName: 'Grand Maître → Patriarche', siteGrade: 'Patriarche' },
];

// Liste ordonnée des grades du site (utilisée par grade-sync.js)
const GRADES = GRADE_MAP.map(g => g.siteGrade);

const gradeRoleCommand = new SlashCommandBuilder()
  .setName('grade-role')
  .setDescription('Relie les grades du site à des rôles Discord')
  .setDefaultMemberPermissions(PermissionFlagsBits.Administrator)
  .addSubcommand(sub => sub
    .setName('set')
    .setDescription('Associe un grade du site à un rôle Discord')
    .addStringOption(o => {
      o.setName('grade').setDescription('Grade du site').setRequired(true);
      GRADE_MAP.forEach(g => o.addChoices({ name: g.discordName, value: g.siteGrade }));
      return o;
    })
    .addRoleOption(o => o.setName('role').setDescription('Rôle Discord correspondant').setRequired(true)))
  .addSubcommand(sub => sub
    .setName('list')
    .setDescription('Affiche les associations grade → rôle actuelles'));

async function handleGradeRoleCommand(interaction) {
  const sub = interaction.options.getSubcommand();
  const guildId = interaction.guildId;

  if (sub === 'set') {
    const grade = interaction.options.getString('grade');
    const role = interaction.options.getRole('role');

    db.prepare(`
      INSERT INTO grade_roles (guild_id, grade, role_id) VALUES (?, ?, ?)
      ON CONFLICT(guild_id, grade) DO UPDATE SET role_id = excluded.role_id
    `).run(guildId, grade, role.id);

    return interaction.reply({
      content: `✅ Le grade **${grade}** est maintenant relié au rôle ${role}.\nLa synchronisation avec le site s'effectue automatiquement (quelques minutes).`,
      flags: MessageFlags.Ephemeral,
    });
  }

  if (sub === 'list') {
    const rows = db.prepare('SELECT grade, role_id FROM grade_roles WHERE guild_id = ?').all(guildId);
    if (rows.length === 0) {
      return interaction.reply({
        content: "Aucun grade n'est encore relié à un rôle. Utilise `/grade-role set` pour en configurer.",
        flags: MessageFlags.Ephemeral,
      });
    }
    const byGrade = Object.fromEntries(rows.map(r => [r.grade, r.role_id]));
    const lines = GRADES.map(g => byGrade[g]
      ? `**${g}** → <@&${byGrade[g]}>`
      : `**${g}** → _non configuré_`);
    return interaction.reply({ content: lines.join('\n'), flags: MessageFlags.Ephemeral });
  }
}

module.exports = { gradeRoleCommand, handleGradeRoleCommand, GRADES };
