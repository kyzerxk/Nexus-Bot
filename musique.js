const {
  SlashCommandBuilder, EmbedBuilder, MessageFlags
} = require('discord.js');
const {
  joinVoiceChannel, createAudioPlayer, createAudioResource,
  AudioPlayerStatus, VoiceConnectionStatus, entersState, StreamType
} = require('@discordjs/voice');
const { spawn, execFileSync } = require('child_process');
const { YOUTUBE_DL_PATH } = require('youtube-dl-exec').constants;
const play = require('play-dl');

// ── File d'attente par serveur ─────────────────────────────────────────────────
const queues = new Map();

function getQueue(guildId) {
  return queues.get(guildId);
}

function createQueue(guildId, connection, textChannel) {
  const player = createAudioPlayer();
  const queue = {
    connection,
    player,
    songs: [],
    textChannel,
    loop: false,
    playing: false,
    currentSong: null,
    volume: 0.5, // Volume par défaut 50%
    resource: null,
  };

  connection.subscribe(player);

  player.on(AudioPlayerStatus.Idle, async () => {
    if (queue.loop && queue.currentSong) {
      queue.songs.unshift(queue.currentSong);
    }
    queue.currentSong = null;
    queue.resource = null;

    if (queue.songs.length > 0) {
      await playSong(guildId);
    } else {
      queue.playing = false;
      const embed = new EmbedBuilder()
        .setTitle('🎵 File d\'attente terminée')
        .setDescription('Plus rien à jouer ! Ajoutez des morceaux avec `/musique play`.')
        .setColor(0x5865f2)
        .setTimestamp();
      queue.textChannel.send({ embeds: [embed] }).catch(() => {});
    }
  });

  player.on('error', (err) => {
    console.error('Erreur lecteur audio :', err.message);
    queue.resource = null;
    if (queue.songs.length > 0) {
      playSong(guildId);
    } else {
      queue.playing = false;
    }
  });

  connection.on(VoiceConnectionStatus.Disconnected, async () => {
    try {
      await Promise.race([
        entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
        entersState(connection, VoiceConnectionStatus.Connecting, 5_000),
      ]);
    } catch {
      destroyQueue(guildId);
    }
  });

  queues.set(guildId, queue);
  return queue;
}

function destroyQueue(guildId) {
  const queue = queues.get(guildId);
  if (!queue) return;
  queue.songs = [];
  queue.player.stop(true);
  queue.connection.destroy();
  queues.delete(guildId);
}

// ── Chercher une seule vidéo sur YouTube via yt-dlp ────────────────────────────
function ytSearch(searchQuery) {
  try {
    const result = execFileSync(YOUTUBE_DL_PATH, [
      `ytsearch:${searchQuery}`,
      '--dump-json',
      '--no-playlist',
      '--no-warnings',
    ], { encoding: 'utf-8', timeout: 30_000 });
    return JSON.parse(result);
  } catch {
    return null;
  }
}

// ── Rechercher / résoudre un lien via yt-dlp ───────────────────────────────────
async function resolveSong(query) {
  try {
    const isUrl = query.startsWith('http://') || query.startsWith('https://');

    // ── Lien Spotify ──
    if (isUrl && (query.includes('spotify.com') || query.includes('open.spotify'))) {
      try {
        if (play.sp_validate(query)) {
          const spData = await play.spotify(query);
          if (!spData) return null;

          // Track Spotify → chercher sur YouTube via yt-dlp
          if (spData.type === 'track') {
            const searchText = `${spData.name} ${spData.artists?.[0]?.name || ''}`;
            const ytData = ytSearch(searchText);
            if (!ytData) return null;
            return {
              title: spData.name,
              artist: spData.artists?.map(a => a.name).join(', ') || 'Inconnu',
              duration: formatDuration(ytData.duration),
              url: ytData.webpage_url || `https://www.youtube.com/watch?v=${ytData.id}`,
              thumbnail: spData.thumbnail?.url || ytData.thumbnail || null,
              source: 'spotify',
            };
          }

          // Playlist / Album Spotify → chercher chaque track sur YouTube
          if (spData.type === 'playlist' || spData.type === 'album') {
            const allTracks = await spData.all_tracks();
            const tracks = [];
            for (const track of allTracks.slice(0, 50)) {
              const searchText = `${track.name} ${track.artists?.[0]?.name || ''}`;
              const ytData = ytSearch(searchText);
              if (ytData) {
                tracks.push({
                  title: track.name,
                  artist: track.artists?.map(a => a.name).join(', ') || 'Inconnu',
                  duration: formatDuration(ytData.duration),
                  url: ytData.webpage_url || `https://www.youtube.com/watch?v=${ytData.id}`,
                  thumbnail: track.thumbnail?.url || ytData.thumbnail || null,
                  source: 'spotify',
                });
              }
            }
            return tracks.length > 0 ? tracks : null;
          }
        }
      } catch (err) {
        console.error('Erreur Spotify :', err.message);
      }
      return null;
    }

    // ── Playlist YouTube ──
    const isPlaylist = isUrl && (query.includes('list=') || query.includes('/playlist'));
    if (isPlaylist) {
      const result = execFileSync(YOUTUBE_DL_PATH, [
        '--flat-playlist',
        '--dump-json',
        '--no-warnings',
        query
      ], {
        encoding: 'utf-8',
        timeout: 60_000,
        maxBuffer: 10 * 1024 * 1024,
      });

      const tracks = [];
      for (const line of result.trim().split('\n')) {
        if (!line.trim()) continue;
        try {
          const data = JSON.parse(line);
          tracks.push({
            title: data.title || 'Titre inconnu',
            artist: data.channel || data.uploader || 'Inconnu',
            duration: formatDuration(data.duration),
            url: data.url || data.webpage_url || `https://www.youtube.com/watch?v=${data.id}`,
            thumbnail: data.thumbnails?.[0]?.url || null,
            source: 'youtube',
          });
        } catch { /* skip malformed line */ }
      }
      return tracks.length > 0 ? tracks.slice(0, 50) : null;
    }

    // ── Vidéo YouTube (lien direct) ──
    if (isUrl) {
      const result = execFileSync(YOUTUBE_DL_PATH, [
        '--dump-json',
        '--no-playlist',
        '--no-warnings',
        query
      ], { encoding: 'utf-8', timeout: 30_000 });
      const data = JSON.parse(result);
      return {
        title: data.title || 'Titre inconnu',
        artist: data.channel || data.uploader || 'Inconnu',
        duration: formatDuration(data.duration),
        url: data.webpage_url || query,
        thumbnail: data.thumbnail || data.thumbnails?.[0]?.url || null,
        source: 'youtube',
      };
    }

    // ── Recherche texte ──
    const data = ytSearch(query);
    if (!data) return null;
    return {
      title: data.title || 'Titre inconnu',
      artist: data.channel || data.uploader || 'Inconnu',
      duration: formatDuration(data.duration),
      url: data.webpage_url || `https://www.youtube.com/watch?v=${data.id}`,
      thumbnail: data.thumbnail || data.thumbnails?.[0]?.url || null,
      source: 'youtube',
    };

  } catch (err) {
    console.error('Erreur resolveSong :', err.message);
    return null;
  }
}

// ── Jouer un morceau ───────────────────────────────────────────────────────────
async function playSong(guildId) {
  const queue = getQueue(guildId);
  if (!queue || queue.songs.length === 0) {
    if (queue) queue.playing = false;
    return;
  }

  const song = queue.songs.shift();
  queue.currentSong = song;
  queue.playing = true;

  try {
    if (!song || !song.url) {
      throw new Error('URL invalide ou introuvable');
    }

    console.log('Lecture :', song.title, '-', song.url);

    let resource;
    try {
      console.log('Tentative de lecture avec play-dl...');
      const stream = await play.stream(song.url);
      resource = createAudioResource(stream.stream, {
        inputType: stream.type,
        inlineVolume: true,
      });
    } catch (err) {
      console.warn(`[play-dl échoué] ${err.message}. Fallback vers yt-dlp...`);

      const ytdlArgs = [
        song.url,
        '-o', '-',
        '-q',
        '-f', 'bestaudio',
        '--no-warnings',
      ];
      const fs = require('fs');
      if (fs.existsSync('cookies.txt')) {
        ytdlArgs.push('--cookies', 'cookies.txt');
      }

      const ytdlProcess = spawn(YOUTUBE_DL_PATH, ytdlArgs, { stdio: ['ignore', 'pipe', 'pipe'] });

      ytdlProcess.stderr.on('data', data => {
        const msg = data.toString().trim();
        if (msg) console.warn(`[yt-dlp] ${msg}`);
      });

      ytdlProcess.on('error', processErr => {
        console.error('Erreur spawn yt-dlp :', processErr.message);
      });

      resource = createAudioResource(ytdlProcess.stdout, {
        inlineVolume: true,
      });
    }

    resource.volume.setVolume(queue.volume);
    queue.resource = resource;

    console.log('Resource créée, volume:', queue.volume);
    queue.player.play(resource);

    const volumePercent = Math.round(queue.volume * 100);
    const embed = new EmbedBuilder()
      .setTitle('🎶 Lecture en cours')
      .setDescription(`**[${song.title}](${song.url})**`)
      .addFields(
        { name: '👤 Artiste', value: song.artist || 'Inconnu', inline: true },
        { name: '⏱️ Durée', value: song.duration || '???', inline: true },
        { name: '🔊 Volume', value: `${volumePercent}%`, inline: true },
      )
      .setColor(0xff0000)
      .setTimestamp();

    if (song.thumbnail) embed.setThumbnail(song.thumbnail);

    queue.textChannel.send({ embeds: [embed] }).catch(() => {});
  } catch (err) {
    console.error('Erreur lecture :', err.message);
    queue.textChannel.send({
      content: `❌ Impossible de lire **${song?.title || 'inconnu'}** : ${err.message}`
    }).catch(() => {});

    if (queue.songs.length > 0) {
      await playSong(guildId);
    } else {
      queue.playing = false;
    }
  }
}

// ── Formater la durée ──────────────────────────────────────────────────────────
function formatDuration(seconds) {
  if (!seconds || isNaN(seconds)) return '???';
  seconds = Math.floor(seconds);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

// ── Commande slash ─────────────────────────────────────────────────────────────
const musiqueCommand = new SlashCommandBuilder()
  .setName('musique')
  .setDescription('Gère la musique du bot')
  .addSubcommand(sub =>
    sub.setName('play')
      .setDescription('Joue un morceau ou une playlist (lien YouTube ou recherche texte)')
      .addStringOption(opt =>
        opt.setName('lien')
          .setDescription('Lien YouTube / playlist OU nom de la musique à rechercher')
          .setRequired(true)
      )
  )
  .addSubcommand(sub =>
    sub.setName('pause')
      .setDescription('Met en pause / reprend la lecture')
  )
  .addSubcommand(sub =>
    sub.setName('stop')
      .setDescription('Arrête la musique et vide la file d\'attente')
  )
  .addSubcommand(sub =>
    sub.setName('skip')
      .setDescription('Passe au morceau suivant')
  )
  .addSubcommand(sub =>
    sub.setName('queue')
      .setDescription('Affiche la file d\'attente')
  )
  .addSubcommand(sub =>
    sub.setName('loop')
      .setDescription('Active / désactive la boucle sur le morceau actuel')
  )
  .addSubcommand(sub =>
    sub.setName('np')
      .setDescription('Affiche le morceau en cours de lecture')
  )
  .addSubcommand(sub =>
    sub.setName('volume')
      .setDescription('Règle le volume de la musique (0 à 100)')
      .addIntegerOption(opt =>
        opt.setName('niveau')
          .setDescription('Volume entre 0 et 100')
          .setRequired(true)
          .setMinValue(0)
          .setMaxValue(100)
      )
  );

// ── Handler ────────────────────────────────────────────────────────────────────
async function handleMusiqueCommand(interaction) {
  const subcommand = interaction.options.getSubcommand();
  const guildId = interaction.guildId;

  // ── PLAY ──
  if (subcommand === 'play') {
    const query = interaction.options.getString('lien');

    const voiceChannel = interaction.member?.voice?.channel;
    if (!voiceChannel) {
      return interaction.reply({
        content: '❌ Tu dois être dans un salon vocal pour jouer de la musique !',
        flags: MessageFlags.Ephemeral
      });
    }

    await interaction.deferReply();

    try {
      const result = await resolveSong(query);
      if (!result) {
        return interaction.editReply({ content: '❌ Aucun résultat trouvé pour ce lien ou cette recherche.' });
      }

      let queue = getQueue(guildId);
      if (!queue) {
        console.log('Je vais rejoindre le vocal');
        const connection = joinVoiceChannel({
          channelId: voiceChannel.id,
          guildId: guildId,
          adapterCreator: interaction.guild.voiceAdapterCreator,
        });

        try {
          await entersState(connection, VoiceConnectionStatus.Ready, 30_000);
          console.log('Connexion vocale prête');
        } catch (err) {
          console.error('Impossible de rejoindre le vocal en 30s :', err.message);
          connection.destroy();
          return interaction.editReply({ content: '❌ Impossible de se connecter au salon vocal.' });
        }

        queue = createQueue(guildId, connection, interaction.channel);
        console.log('Vocal rejoint');
      }

      // Playlist
      if (Array.isArray(result)) {
        queue.songs.push(...result);
        const embed = new EmbedBuilder()
          .setTitle('📋 Playlist ajoutée à la file d\'attente')
          .setDescription(`**${result.length} morceaux** ajoutés à la file d'attente.`)
          .setColor(0x5865f2)
          .setTimestamp();
        await interaction.editReply({ embeds: [embed] });

        if (!queue.playing) {
          await playSong(guildId);
        }
        return;
      }

      // Single track
      queue.songs.push(result);
      if (!queue.playing) {
        await interaction.editReply({ content: '🎵 C\'est parti !' });
        await playSong(guildId);
      } else {
        const embed = new EmbedBuilder()
          .setTitle('➕ Ajouté à la file d\'attente')
          .setDescription(`**[${result.title}](${result.url})**\n👤 ${result.artist} • ⏱️ ${result.duration}`)
          .setColor(0x5865f2)
          .setFooter({ text: `Position #${queue.songs.length} dans la file` })
          .setTimestamp();
        if (result.thumbnail) embed.setThumbnail(result.thumbnail);
        await interaction.editReply({ embeds: [embed] });
      }

    } catch (err) {
      console.error('Erreur /musique play :', err);
      return interaction.editReply({ content: `❌ Erreur : ${err.message}` });
    }
  }

  // ── PAUSE ──
  if (subcommand === 'pause') {
    const queue = getQueue(guildId);
    if (!queue || !queue.playing) {
      return interaction.reply({ content: '❌ Rien n\'est en cours de lecture.', flags: MessageFlags.Ephemeral });
    }

    if (queue.player.state.status === AudioPlayerStatus.Paused) {
      queue.player.unpause();
      return interaction.reply({ content: '▶️ Lecture reprise !' });
    } else {
      queue.player.pause();
      return interaction.reply({ content: '⏸️ Lecture mise en pause. Fais `/musique pause` pour reprendre.' });
    }
  }

  // ── STOP ──
  if (subcommand === 'stop') {
    const queue = getQueue(guildId);
    if (!queue) {
      return interaction.reply({ content: '❌ Il n\'y a pas de musique en cours.', flags: MessageFlags.Ephemeral });
    }

    destroyQueue(guildId);
    return interaction.reply({ content: '⏹️ Musique arrêtée et file d\'attente vidée. Le bot a quitté le vocal.' });
  }

  // ── SKIP ──
  if (subcommand === 'skip') {
    const queue = getQueue(guildId);
    if (!queue || !queue.playing) {
      return interaction.reply({ content: '❌ Rien à passer.', flags: MessageFlags.Ephemeral });
    }

    const skippedTitle = queue.currentSong?.title || 'Morceau inconnu';
    queue.player.stop();
    return interaction.reply({ content: `⏭️ **${skippedTitle}** passé !` });
  }

  // ── QUEUE ──
  if (subcommand === 'queue') {
    const queue = getQueue(guildId);
    if (!queue || (queue.songs.length === 0 && !queue.currentSong)) {
      return interaction.reply({ content: '📋 La file d\'attente est vide.', flags: MessageFlags.Ephemeral });
    }

    let description = '';
    if (queue.currentSong) {
      description += `🎶 **En cours :** [${queue.currentSong.title}](${queue.currentSong.url}) • ${queue.currentSong.duration}\n\n`;
    }

    if (queue.songs.length > 0) {
      description += '**File d\'attente :**\n';
      const display = queue.songs.slice(0, 15);
      description += display.map((s, i) => `\`${i + 1}.\` [${s.title}](${s.url}) • ${s.duration}`).join('\n');
      if (queue.songs.length > 15) {
        description += `\n\n_...et ${queue.songs.length - 15} autre(s) morceau(x)_`;
      }
    }

    const embed = new EmbedBuilder()
      .setTitle('📋 File d\'attente')
      .setDescription(description)
      .setColor(0x5865f2)
      .setFooter({ text: `${queue.songs.length} morceau(x) en attente • 🔊 Volume: ${Math.round(queue.volume * 100)}%${queue.loop ? ' • 🔁 Boucle activée' : ''}` })
      .setTimestamp();

    return interaction.reply({ embeds: [embed] });
  }

  // ── LOOP ──
  if (subcommand === 'loop') {
    const queue = getQueue(guildId);
    if (!queue) {
      return interaction.reply({ content: '❌ Il n\'y a pas de musique en cours.', flags: MessageFlags.Ephemeral });
    }

    queue.loop = !queue.loop;
    return interaction.reply({ content: queue.loop ? '🔁 Boucle **activée** sur le morceau actuel.' : '➡️ Boucle **désactivée**.' });
  }

  // ── NOW PLAYING ──
  if (subcommand === 'np') {
    const queue = getQueue(guildId);
    if (!queue || !queue.currentSong) {
      return interaction.reply({ content: '❌ Rien n\'est en cours de lecture.', flags: MessageFlags.Ephemeral });
    }

    const song = queue.currentSong;
    const embed = new EmbedBuilder()
      .setTitle('🎶 En cours de lecture')
      .setDescription(`**[${song.title}](${song.url})**`)
      .addFields(
        { name: '👤 Artiste', value: song.artist || 'Inconnu', inline: true },
        { name: '⏱️ Durée', value: song.duration || '???', inline: true },
        { name: '🔊 Volume', value: `${Math.round(queue.volume * 100)}%`, inline: true },
        { name: '🔁 Boucle', value: queue.loop ? 'Activée' : 'Désactivée', inline: true },
      )
      .setColor(0xff0000)
      .setTimestamp();
    if (song.thumbnail) embed.setThumbnail(song.thumbnail);

    return interaction.reply({ embeds: [embed] });
  }

  // ── VOLUME ──
  if (subcommand === 'volume') {
    const queue = getQueue(guildId);
    if (!queue) {
      return interaction.reply({ content: '❌ Il n\'y a pas de musique en cours.', flags: MessageFlags.Ephemeral });
    }

    const niveau = interaction.options.getInteger('niveau');
    queue.volume = niveau / 100;

    // Appliquer le volume en temps réel si un morceau joue
    if (queue.resource && queue.resource.volume) {
      queue.resource.volume.setVolume(queue.volume);
    }

    const emoji = niveau === 0 ? '🔇' : niveau < 30 ? '🔈' : niveau < 70 ? '🔉' : '🔊';
    return interaction.reply({ content: `${emoji} Volume réglé à **${niveau}%**` });
  }
}

module.exports = { musiqueCommand, handleMusiqueCommand };
