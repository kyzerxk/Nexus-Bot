# Intégration dans bot.js

## 1. Dépendance à installer

```bash
npm install better-sqlite3
```

## 2. Imports à ajouter en haut de bot.js

```js
const { configCommand, handleConfigCommand } = require('./config');
const { warnCommand, handleWarnCommand, sendModLog } = require('./moderation');
const { niveauCommand, handleNiveauCommand, handleMessageXp, tickVoiceXp } = require('./niveaux');
const { ecoCommand, handleEcoCommand } = require('./economie');
const { autoroleCommand, handleAutoroleCommand, handleAutoroleSelect } = require('./autorole');
const { handleGuildMemberAdd } = require('./antiraid');
```

## 3. Enregistrement des commandes

Dans `enregistrerCommandes()`, ajoute au tableau `body` :

```js
configCommand.toJSON(),
warnCommand.toJSON(),
niveauCommand.toJSON(),
ecoCommand.toJSON(),
autoroleCommand.toJSON(),
```

## 4. Nouveaux handlers d'interaction

```js
client.on('interactionCreate', async (interaction) => {
  if (interaction.isChatInputCommand() && interaction.commandName === 'config') {
    await handleConfigCommand(interaction);
  }
});

client.on('interactionCreate', async (interaction) => {
  if (interaction.isChatInputCommand() && interaction.commandName === 'warn') {
    await handleWarnCommand(interaction);
  }
});

client.on('interactionCreate', async (interaction) => {
  if (interaction.isChatInputCommand() && interaction.commandName === 'niveau') {
    await handleNiveauCommand(interaction);
  }
});

client.on('interactionCreate', async (interaction) => {
  if (interaction.isChatInputCommand() && interaction.commandName === 'eco') {
    await handleEcoCommand(interaction);
  }
});

client.on('interactionCreate', async (interaction) => {
  if (interaction.isChatInputCommand() && interaction.commandName === 'autorole') {
    await handleAutoroleCommand(interaction);
  }
  if (interaction.isStringSelectMenu()) {
    await handleAutoroleSelect(interaction);
  }
});
```

## 5. XP sur message — dans le handler `messageCreate` existant

Ajoute l'appel (ne bloque jamais le reste, donc en fire-and-forget avec `.catch`) :

```js
client.on('messageCreate', async (message) => {
  if (message.author.bot) return;
  if (await handleInsulteMessage(message)) return;
  if (await handleSpamMessage(message)) return;

  handleMessageXp(message).catch(err => console.error('Erreur XP message :', err));

  // ... reste du code existant (!base, !ticket)
});
```

## 6. XP vocal — tick périodique

Ajoute près du `client.once(Events.ClientReady, ...)` :

```js
setInterval(() => {
  for (const guild of client.guilds.cache.values()) {
    const activeMembers = guild.members.cache.filter(
      m => m.voice.channel && !m.user.bot && !m.voice.selfDeaf && !m.voice.deaf
    );
    tickVoiceXp(guild, [...activeMembers.values()]).catch(err => console.error('Erreur XP vocal :', err));
  }
}, 60_000);
```

## 7. Anti-raid — brancher sur guildMemberAdd

```js
client.on('guildMemberAdd', (member) => {
  handleGuildMemberAdd(member).catch(err => console.error('Erreur anti-raid :', err));
});
```

## 8. Brancher les logs de modération dans admin.js

Dans `admin.js`, importe `sendModLog` depuis `./moderation` et appelle-la après
chaque kick/ban/mute réussi, par exemple dans la branche `kick` :

```js
const { sendModLog } = require('./moderation');
// ...
await membre.kick(raison);
await sendModLog(interaction.client, interaction.guildId, {
  action: 'KICK', targetUser: membre.user, moderator: interaction.user, reason: raison,
});
```

Fais la même chose pour `ban` (action: 'BAN') et `mute`/`unmute` (action: 'MUTE' / 'UNMUTE').

Tu peux alors **supprimer le sous-command `warn` actuel de `admin.js`**, remplacé
par la commande dédiée `/warn` (persistante en base, contrairement à l'ancienne
qui envoyait juste un MP sans rien enregistrer).

## 9. Fichiers à copier dans ton projet

Copie ces fichiers à la racine du projet (même dossier que bot.js) :
- database.js
- config.js
- moderation.js
- niveaux.js
- economie.js
- autorole.js
- antiraid.js

## 10. Ce qui reste à faire (prochaine étape)

- **Tickets avec catégories + claim** : nécessite de savoir si tu veux garder
  une seule catégorie de ticket (recrutement) ou en ajouter d'autres
  (support technique, signalement...). Dis-moi combien de types tu veux et
  je code le modal + le routage.
- **Dashboard `/stats`** : rapide à écrire une fois que tu me confirmes si tu
  veux inclure les stats économie/niveaux dedans ou un embed séparé.
- **Intégration API Paladium** : je n'ai trouvé trace d'aucune API publique
  officielle de Paladium lors de nos échanges précédents. Si tu as un lien
  vers une documentation d'API ou un site tiers avec des données de marché/
  prix, envoie-le moi et je vérifie ce qui est exploitable avant d'écrire du
  code dessus — pas de suppositions sur une API qui n'existe peut-être pas.
