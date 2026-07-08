const fs = require('fs');
const path = require('path');
const { EmbedBuilder } = require('discord.js');

const WARNINGS_FILE = path.join(__dirname, 'insulte-warnings.json');

const insultesBase = [
  'tg',
  'soumis',
  'soumise',
  'btrd',
  'ta gueule',
  'ferme ta gueule',
  'ftg',
  'ntm',
  'nique ta mere',
  'nique ta mere la pute',
  'nique ton pere',
  'nique tes morts',
  'nique ta race',
  'jte bz',
  'je te bz',
  'je te baise',
  'va te faire foutre',
  'va te faire voir',
  'ferme la',
  'ferme ta bouche',
  'fdp',
  'fils de pute',
  'fille de pute',
  'sale pute',
  'pute',
  'putain de toi',
  'encule',
  'encule de merde',
  'batard',
  'batarde',
  'gros batard',
  'connard',
  'connasse',
  'con',
  'conne',
  'gros con',
  'grosse conne',
  'abruti',
  'abrutie',
  'cretin',
  'cretine',
  'debile',
  'demeure',
  'idiot',
  'idiote',
  'imbecile',
  'bouffon',
  'bouffonne',
  'bouffon va',
  'trou du cul',
  'tocard',
  'tocarde',
  'boloss',
  'clochard',
  'clocharde',
  'salope',
  'salaud',
  'ordure',
  'pourriture',
  'merdeux',
  'merdeuse',
  'gros nul',
  'grosse nulle',
  'nul a chier',
  'casse toi',
  'va crever',
  'creve',
  'mange tes morts',
  'je m en bats les couilles de toi',
  'je m en bas les couilles de toi',
  'balec de toi',
  'nique toi',
  'va niquer ta mere',
  'ta mere la pute',
  'ta mere',
  'ton pere',
  'sale merde',
  't es une merde',
  'tes une merde',
  'espece de merde',
  'pauvre merde',
  'petite merde',
  'grosse merde',
  'sale chien',
  'sale noob',
  'noob de merde',
  'trash',
  'ez noob',
  'ez nul',
  'ez bg',
  'tu pues',
  'tu sers a rien',
  'retourne dormir',
  'retourne jouer ailleurs',
  'miskine',
  'gland',
  'glandu',
  'guignol',
  'andouille',
  'andouille va',
  'patate',
  'patate de forain',
  'teubé',
  'teube',
  'teubé va',
  'teube va',
  'claque au sol',
  'claqué au sol',
  't es claqué',
  'tes claqué',
  't es nul',
  'tes nul',
  't es éclaté',
  'tes éclaté',
  'eclate',
  'eclate au sol',
  'gros eclate',
  'grosse eclatee',
  'victime',
  'pauvre type',
  'pauvre gars',
  'pauvre fille',
  'petit joueur',
  'petite joueuse',
  't es mauvais',
  'tes mauvais',
  't es nulle',
  'tes nulle',
  't es inutile',
  'tes inutile',
  'zero',
  'zero absolu',
  'moins que rien',
  'va dormir',
  'va pleurer',
  'pleure',
  'rageux',
  'rageuse',
  'sale rageux',
  'sale rageuse',
  'rage pas',
  'ta mere en short',
  'ta mere en claquette',
  'ta daronne',
  'ton daron',
  'bz ta mere',
  'bz ton pere',
  'jvais te bz',
  'je vais te bz',
  'jvais te fumer',
  'je vais te fumer',
  'jvais te terminer',
  'je vais te terminer',
  'je te fume',
  'je te termine',
  'va te cacher',
  'reste dans ton trou',
  'retourne dans ton trou',
  'ferme ton clapet',
  'ferme ton bec',
  'la ferme',
  'boucle la',
  'tais toi',
  'tais-toi',
  'tais toi un peu',
  'tais toi fort',
  'shut up',
  'stfu',
  'fuck you',
  'fuck off',
  'fuck toi',
  'fuck ta mere',
  'motherfucker',
  'asshole',
  'dumbass',
  'bitch',
  'son of a bitch',
  'loser',
  'l2p',
  'learn to play',
  'delete le jeu',
  'desinstalle',
  'desinstalle le jeu',
  'uninstall',
  'uninstall game',
];

const insultPrefixes = [
  'sale',
  'gros',
  'grosse',
  'petit',
  'petite',
  'pauvre',
  'vieux',
  'vieille',
  'espece de',
  'bande de',
  'mega',
  'ultra',
  'super',
  'pur',
  'vrai',
  'vraie',
  'enorme',
  'sacre',
  'sacree',
  'maudit',
  'maudite',
];

const insultCores = [
  'con',
  'conne',
  'connard',
  'connasse',
  'abruti',
  'abrutie',
  'cretin',
  'cretine',
  'debile',
  'demeure',
  'idiot',
  'idiote',
  'imbecile',
  'bouffon',
  'bouffonne',
  'tocard',
  'tocarde',
  'boloss',
  'nul',
  'nulle',
  'noob',
  'clown',
  'guignol',
  'andouille',
  'patate',
  'gland',
  'glandu',
  'merde',
  'merdeux',
  'merdeuse',
  'ordure',
  'pourriture',
  'salaud',
  'salope',
  'batard',
  'batarde',
  'rageux',
  'rageuse',
  'victime',
  'loser',
  'trash',
  'eclate',
  'eclatee',
  'teube',
  'teubee',
  'trou du cul',
  'clochard',
  'clocharde',
  'zigoto',
  'fruit sec',
  'cornichon',
  'navet',
  'plouc',
  'boulet',
  'bras casse',
  'touriste',
  'mollusque',
  'chaussette',
  'serpillere',
  'champion du vide',
  'roi du cringe',
  'reine du cringe',
  'professionnel du rate',
  'expert du n importe quoi',
  'genie inverse',
  'legende du neant',
  'catastrophe ambulante',
  'accident de clavier',
  'probleme sur pattes',
  'mauvaise idee vivante',
];

const insultSuffixes = [
  '',
  'va',
  'de merde',
  'a chier',
  'du dimanche',
  'en carton',
  'claque au sol',
  'claque sous terre',
  'sans cerveau',
  'sans argument',
  'sans talent',
  'eco plus',
  'wish',
  'low cost',
  'premium ridicule',
  'niveau zero',
  'de service',
  'ambulant',
  'intergalactique',
  'cosmique',
  'professionnel',
  'certifie',
  'legendary edition',
];

const insultTemplates = [
  '{core}',
  '{prefix} {core}',
  '{core} {suffix}',
  '{prefix} {core} {suffix}',
  't es {core}',
  'tes {core}',
  'tu es {core}',
  't es un {core}',
  'tes un {core}',
  'tu es un {core}',
  't es une {core}',
  'tes une {core}',
  'tu es une {core}',
  'arrete de faire le {core}',
  'arrete de faire la {core}',
  'va jouer ailleurs {core}',
  'retourne dormir {core}',
];

function buildGeneratedInsultes() {
  const generated = [];

  for (const core of insultCores) {
    for (const template of insultTemplates) {
      for (const prefix of insultPrefixes) {
        for (const suffix of insultSuffixes) {
          generated.push(
            template
              .replace('{prefix}', prefix)
              .replace('{core}', core)
              .replace('{suffix}', suffix)
              .replace(/\s+/g, ' ')
              .trim()
          );
        }
      }
    }
  }

  return generated;
}

const insultes = [...new Set([...insultesBase, ...buildGeneratedInsultes()])];

const moralMessages = [
  'Hop hop hop, clavier sous surveillance. On insulte pas, on formule une phrase avec un sujet, un verbe et un minimum de dignite.',
  'Message supprime. Ton clavier a glisse, je suppose. Recommence sans insulte, champion.',
  'La violence verbale, c est non. La prochaine version de ta phrase peut sortir avec un peu plus de cerveau dedans.',
  'Pause pedagogique : insulter ne rend pas ton argument meilleur, ca le met juste a la poubelle.',
  'Je viens de ranger ton message dans le tiroir des mauvaises idees. Essaie encore, mais poli.',
  'Alerte vocabulaire fatigue. Tu peux faire mieux que ca, meme un lundi matin.',
  'Ton message a pris la porte. Reviens avec des mots qui ne sentent pas la rage de clavier.',
  'Le bot anti-sel vient de passer. Merci de deposer les insultes a l entree.',
  'Suppression effectuee. Ici on debate, on ne transforme pas le salon en cour de recre.',
  'Ta phrase avait commence une carriere, puis l insulte est arrivee et tout s est effondre.',
  'Non. Simple, propre, efficace. Reformule sans insulter.',
  'Message retire. Tu as le droit d etre enerve, pas de vider ton sac sur les autres.',
  'On respire, on boit un verre d eau, et on retape ca sans insulte.',
  'Ton message vient de perdre son permis de circuler. Motif : langage claqué.',
  'C etait presque une phrase. Puis tu as choisi le mode poubelle.',
  'Le respect, c est gratuit. Profites-en, c est rare les trucs gratuits.',
  'Ton clavier a besoin d une promenade et toi d une reformulation.',
  'Message supprime. Ce salon n est pas une competition de mauvaise humeur.',
  'Je t ai retire le micro deux secondes. Quand tu reviens, tu parles proprement.',
  'Insulte detectee. Argument introuvable. Merci de relancer la recherche.',
  'Ton message a ete intercepte avant de faire baisser le niveau general.',
  'C est fou comme une phrase devient plus lisible quand on retire l insulte. Essaie.',
  'Correction automatique : remplace l insulte par un argument. Oui, c est plus dur.',
  'Message envoye au recyclage. Peut-etre qu il reviendra sous forme de phrase polie.',
  'Tu viens de debloquer le succes : se faire reprendre par un bot. Pas glorieux.',
  'Je ne suis qu un bot, et pourtant je dois faire la police du vocabulaire. Quelle epoque.',
  'Le respect a quitte ton message, donc ton message a quitte le salon.',
  'On va eviter le mode rage quit dans le chat. Reformule tranquillement.',
  'Message supprime pour exces de sel. Dose recommandee : beaucoup moins.',
  'Ton insulte a ete refusee a l entree. Dress code : respect obligatoire.',
];

function getRandomMoralMessage() {
  return moralMessages[Math.floor(Math.random() * moralMessages.length)];
}

const warningColors = [
  0xff4757,
  0xffa502,
  0xffdd59,
  0x2ed573,
  0x1e90ff,
  0x5352ed,
  0xff6b81,
  0x70a1ff,
  0x7bed9f,
  0xf368e0,
];

const warningTitles = [
  '🐒 Police du vocabulaire',
  '🙈 Alerte clavier sale',
  '🙉 Brigade anti-sel',
  '🙊 Mode respect obligatoire',
  '🐵 Inspection du chat',
  '🧼 Nettoyage automatique',
  '🚨 Insulte interceptee',
  '📢 Petit rappel de savoir-vivre',
  '🛑 Stop aux insultes',
  '✨ Reformulation demandee',
];

const monkeyReactions = ['🐒', '🙈', '🙉', '🙊', '🐵'];
const extraEmojis = ['🧼', '🚨', '📢', '🛑', '✨', '🧠', '💬', '📉', '🧯', '🎯'];

function pickRandom(values) {
  return values[Math.floor(Math.random() * values.length)];
}

function loadWarnings() {
  if (!fs.existsSync(WARNINGS_FILE)) return {};

  try {
    return JSON.parse(fs.readFileSync(WARNINGS_FILE, 'utf8'));
  } catch (err) {
    console.error('Erreur lecture insulte-warnings.json :', err);
    return {};
  }
}

function saveWarnings(data) {
  fs.writeFileSync(WARNINGS_FILE, JSON.stringify(data, null, 2), 'utf8');
}

function normalizeText(text) {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[4@]/g, 'a')
    .replace(/[3€]/g, 'e')
    .replace(/[1!]/g, 'i')
    .replace(/[0]/g, 'o')
    .replace(/[5$]/g, 's')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const insultPatterns = insultes.map(insulte => {
  const normalized = normalizeText(insulte);
  const pattern = escapeRegex(normalized).replace(/\s+/g, '\\s+');
  return new RegExp(`(^|\\s)${pattern}(?=\\s|$)`, 'i');
});

function containsInsulte(content) {
  const normalized = normalizeText(content);
  return insultPatterns.some(pattern => pattern.test(normalized));
}

function incrementWarning(guildId, userId) {
  const warnings = loadWarnings();
  if (!warnings[guildId]) warnings[guildId] = {};
  warnings[guildId][userId] = (warnings[guildId][userId] || 0) + 1;
  saveWarnings(warnings);
  return warnings[guildId][userId];
}

async function handleInsulteMessage(message) {
  if (!message.guild || message.author.bot) return false;
  if (!containsInsulte(message.content)) return false;

  const count = incrementWarning(message.guild.id, message.author.id);

  await message.delete().catch(err => {
    console.error('Impossible de supprimer un message insultant :', err);
  });

  const embed = new EmbedBuilder()
    .setTitle(pickRandom(warningTitles))
    .setDescription(
      `${pickRandom(extraEmojis)} ${getRandomMoralMessage()}\n\n` +
      `**Compteur de rappel :** x${count}`
    )
    .setColor(pickRandom(warningColors))
    .setFooter({ text: 'Nexus Bot garde le salon respirable.' })
    .setTimestamp();

  const warningMessage = await message.channel.send({
    content: `${message.author}, ton message a ete supprime.`,
    embeds: [embed],
    allowedMentions: { users: [message.author.id] },
  });

  await warningMessage.react(pickRandom(monkeyReactions)).catch(() => {});

  return true;
}

module.exports = {
  handleInsulteMessage,
  containsInsulte,
  insultes,
};
