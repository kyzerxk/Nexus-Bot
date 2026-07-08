/**
 * ============================================================
 *  PALADIUM - BASE DE DONNÉES DES CRAFTS
 * ============================================================
 *  Source : wiki.paladium-pvp.fr (mis à jour 16/11/2025)
 *
 *  ⚠️ IMPORTANT :
 *  Le wiki affiche la plupart des crafts sous forme d'IMAGES
 *  (grille de craft screenshotée), donc impossible à lire
 *  automatiquement. Ce fichier contient :
 *
 *    ✅ REMPLI  -> recettes confirmées en texte sur le wiki
 *    ⬜ À REMPLIR -> structure prête, ingredients: [] vide,
 *                   il ne te reste qu'à recopier les quantités
 *                   depuis les images du wiki
 *
 *  Format d'une entrée :
 *  'id-item': {
 *    nom: 'Nom affiché',
 *    id: 1234,            // ID Paladium (utile pour /craft par id)
 *    machine: 'Table de craft' | 'Grinder' | 'Alchemy Creator' | etc.
 *    quantite_obtenue: 1, // combien le craft donne (souvent 1, parfois plus)
 *    ingredients: [
 *      { item: 'lingot-paladium', quantite: 2 },
 *      { item: 'stick-paladium', quantite: 1 },
 *    ]
 *  },
 *
 *  ASTUCE : les "item" dans ingredients pointent vers la clé
 *  d'un autre objet de ce fichier (ou une ressource brute si
 *  elle n'a pas de craft, ex: 'lingot-titane').
 *  Ça permet à ton bot de calculer récursivement les ressources
 *  de base (ex: /craft epee-paladium 5 -> remonte jusqu'aux lingots).
 * ============================================================
 */

const { italic } = require("discord.js");

const CRAFTS = {

  // ============================================================
  // 1. RESSOURCES DE BASE (pas de craft, juste minées/récoltées)
  //    Sert de "feuilles" pour le calcul récursif.
  // ============================================================
  'sand': {nom: 'Sable'},
  'tnt': {nom: 'TNT'},
  'gunpowder': {nom: 'Gunpowder'},
  'obsidan': {nom: 'Obsidian'},
  'string': {nom: 'ficelle'},
  'diamond': {nom: 'Diamand'},
  'flint': {nom: 'Flint'},
  'flint-and-steel': {nom: 'Flint and steel'},
  'red-mushroom': {nom: 'Champignon rouge'},
  'brown-mushroom': {nom: 'Champignon marron'},
  'mushroom-stew': {nom: 'Soupe de champignon', ingredients: [{ item: 'red-musheroom', quantite: 1 },{ item: 'brown-musheroom', quantite: 1 }]},
  'nether-wart': {nom: 'Nether wart', ingredients: [] },
  'ghast-tear': {nom: 'L\'arme de ghast', ingredients: [] },
  'sugar': {nom: 'Sucre', ingredients: [] },
  'blaze-rod': {nom: 'batton de blaze', ingredients: [] },
  'blaze-powder': {nom: 'poudre de blaze', ingredients: [{ item: 'blaze-rod', quantite: 1 },] },
  'melon': {nom: 'pasteque', ingredients: [] },
  'wood': {nom: 'buche', ingredients: [] },
  'planks': {nom: 'planche', ingredients: [{item: 'wood',quantite: [1]}] },
  'stick': { nom: 'stick', machine: 'Minage', ingredients: [{ item: 'planks', quantite: 0.25 },] },
  'gold-ingot': { nom: 'Lingot d\'or', machine: 'Minage', ingredients: [] },
  'iron-ingot': { nom: 'Lingot de fer', machine: 'Minage', ingredients: [] },
  'amethyst-ingot': { nom: 'Lingot d\'améthyste', machine: 'Minage', ingredients: [] },
  'titane-ingot': { nom: 'Lingot de titane', machine: 'Minage', ingredients: [] },
  'paladium-ingot': { nom: 'Lingot de paladium', machine: 'Minage', ingredients: [] },
  'endium-ingot': { nom: 'Lingot d\'endium', machine: 'Minage', ingredients: [{ item: 'fragment-endium', quantite: 9 },] },
  'endium-fragment': { nom: 'Fragment d\'endium', machine: 'Minage', ingredients: [{ item: 'lingot-endium',},] },
  'findium': { nom: 'Findium', machine: 'Minage', ingredients: [] },
  'obsidienne': { nom: 'Obsidienne', machine: 'Minage/Vanilla', ingredients: [] },
  'poudre-blaze': { nom: 'Poudre de blaze', machine: 'Vanilla', ingredients: [] },
  'redstone': { nom: 'Redstone', machine: 'Vanilla', ingredients: [] },
  'piston': { nom: 'Piston', machine: 'Vanilla', ingredients: [] },
  'bloc-slime': { nom: 'Bloc de slime', machine: 'Vanilla', ingredients: [{ item: 'Slimball', quantite: 9 },] },
  'distributeur': { nom: 'Distributeur', machine: 'Vanilla', ingredients: [] },
  'slimeball': { nom: 'Slimeball', machine: 'Vanilla/Drop', ingredients: [] },
  'slimepad': { nom: 'Slimepad', machine: 'Vanilla/Drop', ingredients: [{ item: 'Slimball',},] },
  'lava-bucket': { nom: 'Seau de lave', machine: 'Vanilla', ingredients: [] },
  'water-bucket': { nom: 'Seau d\'eau', machine: 'Vanilla', ingredients: [] },
  'findium-bloc': { nom: 'Bloc de findium', machine: 'Table de craft (9 lingots)', ingredients: [{ item: 'findium', quantite: 9 }] },
  'paladium-bloc': { nom: 'Bloc de paladium', machine: 'Table de craft (9 lingots)', ingredients: [{ item: 'paladium-ingot', quantite: 9 },] },
  'tiante-bloc': { nom: 'Bloc de titane', machine:  'Table de craft (9 lingots)', ingredients: [{ item: 'titane-ingot', quantite: 9 },] },
  'amethyst-bloc': { nom: 'Bloc d\'améthyste', machine: 'Table de craft (9 lingots)', ingredients: [{ item: 'amethyst-ingot', quantite: 9 }] },
  'gold-bloc': { nom: 'Bloc d\'or', machine: 'Table de craft (9 lingots)', ingredients: [{ item: 'gold-ingot', quantite: 9 }] },
  'iron-bloc': { nom: 'Bloc de fer', machine: 'Table de craft (9 lingots)', ingredients: [{ item: 'iron-ingot', quantite: 9 }] },
  'epee-paladium': { nom: 'Épée en paladium', machine: 'Table de craft', ingredients: [{ item: 'stick-paladium',},{ item: 'paladium-ingot', quantite: 2 },] },
  'epee-titane': { nom: 'Épée en titane', machine: 'Table de craft', ingredients: [{ item: 'stick-titane',},{ item: 'titane-ingot', quantite: 2 },] },
  'epee-amethyst': { nom: 'Épée en amethyste', machine: 'Table de craft', ingredients: [{ item: 'stick-amethyste',},{ item: 'amethyst-ingot', quantite: 2 },] },
  'paladium-hammer': { nom: 'Paladium hammer', ingredients: [{ item: 'paladium-ingot', quantite: 6 },{item: 'stick', quantite: [1]},]},

  // ============================================================
  // 2. LES STICKS (Java | Pour les crafts) — ⬜ À REMPLIR
  // ============================================================
  'stick-amethyste': {
    nom: 'Stick en améthyste', id: 4666, machine: 'Table de craft',
    quantite_obtenue: 1,
    ingredients: [{ item: 'amethyste-ingot', quantite: 2 },]
  },
  'stick-titane': {
    nom: 'Stick en titane', id: 4665, machine: 'Table de craft',
    quantite_obtenue: 1,
    ingredients: [{ item: 'titane-ingot', quantite: 2 },]
  },
  'stick-paladium': {
    nom: 'Stick en paladium', id: 4664, machine: 'Table de craft',
    quantite_obtenue: 1,
    ingredients: [{ item: 'paladium-ingot', quantite: 2 },]
  },

  // ============================================================
  // 3. LES ORBES — ⬜ À REMPLIR
  // ============================================================
  'heal-orb': { nom: 'heal orb', id: 4622, machine: 'Table de craft', ingredients: [{item: 'paladium-ingot', quantite: 4 },{item: 'melon', quantite: [1]},] },
  'jump-orb': { nom: 'Jump orb', id: 4623, machine: 'Table de craft', ingredients: [{item: 'paladium-ingot', quantite: 4 },{item: 'nether-wart', quantite: [1]},] },
  'knockback-orb': { nom: 'Knockback orb', id: 4624, machine: 'Table de craft', ingredients: [{item: 'paladium-ingot', quantite: 4 },{item: 'ghast-tear', quantite: [1]},] },
  'speed-orb': { nom: 'Speed orb', id: 4625, machine: 'Table de craft', ingredients: [{item: 'paladium-ingot', quantite: 4 },{item: 'sugar', quantite: [1]},] },
  'strength-orb': { nom: 'Strength orb', id: 4626, machine: 'Table de craft', ingredients: [{item: 'paladium-ingot', quantite: 4 },{item: 'blaze-powder', quantite: [1]},] },

  // ============================================================
  // 4. MINERAIS COMPRESSÉS — ⬜ À REMPLIR
  // ============================================================
  'compressed-amethyst': { nom: 'Améthyste compressé', id: 4621, machine: 'Table de craft', ingredients: [{item: 'amethyst-bloc', quantite: [8]}, {item: 'amethyst-ingot', quantite: [1]},] },
  'compressed-titane': { nom: 'Titane compressé', id: 4620, machine: 'Table de craft', ingredients: [{item: 'titane-bloc', quantite: [8]}, {item: 'titane-ingot', quantite: [1]},] },
  'compressed-paladium': { nom: 'Paladium compressé', id: 4619, machine: 'Table de craft', ingredients: [{item: 'paladium-bloc', quantite: [8]}, {item: 'paladium-ingot', quantite: [1]},] },
  'compressed-endium': { nom: 'Endium compressé', id: 4618, machine: 'Table de craft', ingredients: [] },

  // ============================================================
  // 5. LES MODIFIEURS — ⬜ À REMPLIR
  // ============================================================
  'smelt-modifier': { nom: 'Smelt modifier', id: 4756, machine: 'Table de craft', ingredients: [{item: 'paladium-ingot', quantite: 4 },{item: 'blaze-rod', quantite: [1]},] },
  'fortune-modifier': { nom: 'Fortune modifier', id: 4757, machine: 'Table de craft', ingredients: [{item: 'paladium-ingot', quantite: 4 },{item: 'gold-bloc', quantite: [1]},] },
  'speed-modifier': { nom: 'Speed modifier', id: 4758, machine: 'Table de craft', ingredients: [{item: 'paladium-ingot', quantite: 4 },{item: 'speed-orb', quantite: [1]},] },
  'more-upgrade-modifier': { nom: 'More upgarde modifier', id: 4763, machine: 'Table de craft', ingredients: [{item: 'compressed-paladium', quantite: 4 },{item: 'paladium-hammer', quantite: 1 }] },
  'damage-modifier': { nom: 'Damage modifier', id: 4759, machine: 'Table de craft', ingredients: [{item: 'mushroom-stew', quantite: 1},{item: 'paladium-ingot', quantite: 4 }] },
  'flame-modifier': { nom: 'Flame modifier', id: 4760, machine: 'Table de craft', ingredients: [{item: 'paladium-ingot', quantite: 4 },{item: 'flint-and-steal'}] },

  // ============================================================
  // 6. AUTRES (Pour les crafts) — ⬜ À REMPLIR
  // ============================================================
  'paladium-core': { nom: 'Cœur en paladium', id: 4675, machine: 'Table de craft', ingredients: [{item: 'paladium-ingot', quantite: 5},{item: 'titane-ingot', quantite: 5}] },
  'diamond-string': { nom: 'Ficelle diamantée', id: 4676, machine: 'Table de craft', ingredients: [{item: 'diamond', quantite: 3},{item: 'string', quantite: 6}] },

  // ============================================================
  // 7. OBJETS À BASE D'OBSIDIENNE (Java | Pour la construction)
  //    Tous les noms/IDs sont confirmés. Crafts en images ⬜
  // ============================================================
  'obsidian-trapdoor': {
    nom: 'Trappe en obsidienne', id: 528, machine: 'Table de craft',
    quantite_obtenue: 2, // confirmé : "le craft en donne 2"
    ingredients: []
  },
  'obsidian-door': { nom: 'Porte en obsidienne', id: 4657, machine: 'Table de craft', ingredients: [{name: 'obsidian', quantite: 6}] },
  'hardened-obsidian': {
    nom: 'Obsidienne Renforcée', id: 562, machine: 'Table de craft',
    quantite_obtenue: 4, // confirmé : "donne 4"
    note: 'Réversible : même craft en inversé redonne de l\'obsidienne normale.',
    ingredients: [{name: 'obsidian', quantite: 4}]
  },
  'obsidian-stairs': { nom: 'Escaliers en obsidienne', id: 529, quantite_obtenue: 3, machine: 'Table de craft', ingredients: [] },
  'obsidian-slab': { nom: 'Dalle en obsidienne', id: 530, quantite_obtenue: 6, machine: 'Table de craft', ingredients: [] },
  'hardened-obsidian-stairs': {
    nom: 'Escaliers en obsidienne renforcée', id: 531, quantite_obtenue: 6,
    machine: 'Table de craft', note: 'Craft à base d\'obsidienne renforcée.',
    ingredients: [{name: 'obsidian', quantite: 6}]
  },
  'hardened-obsidian-slab': {
    nom: 'Dalle en obsidienne renforcée', id: 532, quantite_obtenue: 3,
    machine: 'Table de craft', note: 'Craft à base d\'obsidienne renforcée.',
    ingredients: [{name: 'hardened-obsidian', quantite: 3}]
  },
  'big-obsidian': {
    nom: 'Obsidienne Compacte (big obsidian)', id: 2971, quantite_obtenue: 4,
    machine: 'Table de craft',
    note: 'Replace une obsidienne lors de sa destruction.',
    ingredients: [{name: 'obsidian', quantite: 8},{name: 'paladium-core', quantite: 8}]
  },
  'lava-obsidian': {
    nom: 'Obsidienne de Lave (lava obsidian)', id: 2972, machine: 'Table de craft',
    note: 'Fait apparaître une source de lave après destruction.',
    ingredients: [{name: 'obsidian', quantite: 1},{name: 'lava-bucket', quantite: 1}]
  },
  'sulfuric-obsidian': {
    nom: 'Obsidienne Sulfurique (sulfuric obsidian)', id: 2973, machine: 'Table de craft',
    note: 'Fait apparaître une source de sulfuric water après destruction.',
    ingredients: [{name: 'sulfuric-water', quantite: 1},{name: 'obsidian', quantite: 1}]
  },
  'boom-obsidian': {
    nom: 'Boom Obsidienne (boom obsidian)', id: 2974, machine: 'Table de craft',
    note: 'Génère une explosion qui affecte uniquement les personnes présentes dans la zone.',
    ingredients: [{name: 'gunpowder'},{name: 'obsidian'}]
  },
  'mega-boom-obsidian': {
    nom: 'Mega Boom Obsidienne (mega boom obsidian)', id: 2975, machine: 'Table de craft',
    note: 'Génère une grosse explosion (personnes présentes uniquement).',
    ingredients: [{name: 'tnt', quantite: 3},{name: 'gunpowder'},{name: 'obsidian'},{name: 'sand', quantite: 12}]
  },
  'spike-obsidian': {
    nom: 'Spike Obsidienne (spike obsidian)',
    id: '2976 / 2976:1 / 2976:2 / 2976:3 / 2976:4 / 2976:5 / 2976:6',
    machine: 'Table de craft',
    note: 'Fait apparaître un spike après destruction. Le type de spike obtenu dépend du spike utilisé dans le craft (bois, fer, or, diamant, améthyste, titane, paladium = les 7 variantes d\'ID).',
    ingredients: [
    {name: 'obsidian'},
    {name: 'paladium-spike'}
    ]
  },
  'slime-obsidian': {
    nom: 'Slime Obsidienne (slime obsidian)', id: 2977, quantite_obtenue: 2,
    machine: 'Table de craft',
    note: 'Fait apparaître des slimepads aléatoirement dans un rayon de 3 blocs après destruction. N\'importe quel type de slime convient.',
    ingredients: []
  },
  'poison-obsidian': {
    nom: 'Obsidienne Empoisonnée (poison obsidian)', id: 2978, quantite_obtenue: 8,
    machine: 'Table de craft',
    note: 'Poison II pendant 8s dans un rayon de 7 blocs après destruction. Utilise une Potion explosive de poison (33s).',
    ingredients: [
      { item: 'potion-explosive-poison-33s', quantite: 1 }
    ]
  },
  'wither-obsidian': {
    nom: 'Wither Obsidienne (wither obsidian)', id: 2979, quantite_obtenue: 2,
    machine: 'Table de craft',
    note: 'Emprisonne un wither dans une prison d\'obsidienne incassable à la TNT après destruction.',
    ingredients: []
  },
  'redstone-obsidian': {
    nom: 'Obsidienne en Redstone (redstone obsidian)', id: 2980, machine: 'Table de craft',
    note: 'Transmet un courant de redstone.',
    ingredients: []
  },
  'anti-aggro-obsidian': {
    nom: 'Obsidienne Anti Aggro (anti aggro obsidian)', id: 2981, quantite_obtenue: 8,
    machine: 'Table de craft',
    note: 'Tout wither cassant cette obsidienne perd son aggro.',
    ingredients: []
  },
  'frozen-obsidian': {
    nom: 'Obsidienne Gelée (frozen obsidian)', id: 2982, machine: 'Table de craft',
    note: 'Gèle les entités proches pendant 4 secondes lors de sa destruction.',
    ingredients: []
  },
  'knockback-obsidian': {
    nom: 'KnockBack Obsidienne (knockback obsidian)', id: 2983, machine: 'Table de craft',
    note: 'Propulse en arrière les entités proches lors de sa destruction.',
    ingredients: []
  },

  // ============================================================
  // 8. LES SPIKES (Java | Pour la construction, section 2)
  //    Noms/IDs/dégâts confirmés. Crafts en images ⬜
  // ============================================================
  'wood-spike': {
    nom: 'Spike en bois', id: 547, machine: 'Table de craft',
    degats: '2 (sans armure)',
    note: 'Détruit les items lancés sur le spike.',
    ingredients: []
  },
  'iron-spike': {
    nom: 'Spike en fer', id: 548, machine: 'Table de craft',
    degats: '4.5 (sans armure)',
    ingredients: []
  },
  'gold-spike': {
    nom: 'Spike en or', id: 549, machine: 'Table de craft',
    degats: '6.5 (sans armure)',
    ingredients: []
  },
  'diamond-spike': {
    nom: 'Spike en diamant', id: 550, machine: 'Table de craft',
    degats: '10 (sans armure)',
    ingredients: []
  },
  'amethyst-spike': {
    nom: 'Spike en améthyste', id: 551, machine: 'Table de craft',
    degats: '10 (sans armure)',
    ingredients: []
  },
  'titane-spike': {
    nom: 'Spike en titane', id: 552, machine: 'Table de craft',
    degats: '12 (sans armure)',
    ingredients: []
  },
  'paladium-spike': {
    nom: 'Spike en paladium', id: 553, machine: 'Table de craft',
    degats: '14 (sans armure)',
    ingredients: []
  },

  // ============================================================
  // 9. LES SOURCES (section 3) — ⬜ À REMPLIR
  // ============================================================
  'sulfuric-water': {
    nom: 'Fake Water (sulfuric water)', id: 4644, machine: 'Table de craft',
    degats: '2 (sans armure)',
    ingredients: []
  },
  'angelic-water': {
    nom: 'Angelic Water', id: 4645, machine: 'Table de craft',
    note: 'Régénère 0.5 toutes les secondes. Utilise une potion de régénération (45s).',
    ingredients: [
      { item: 'potion-regeneration-45s', quantite: 1 }
    ]
  },

  // ============================================================
  // 10. BLOCS DE DÉCO À BASE DE MINERAIS (section 4) — ⬜
  // ============================================================
  'paladium-slab': { nom: 'Dalle en paladium', id: 535, quantite_obtenue: 6, machine: 'Table de craft', ingredients: [] },
  'paladium-stairs': { nom: 'Escalier en paladium', id: 536, quantite_obtenue: 4, machine: 'Table de craft', ingredients: [] },
  'titane-slab': { nom: 'Dalle en titane', id: 537, quantite_obtenue: 6, machine: 'Table de craft', ingredients: [] },
  'titane-stairs': { nom: 'Escalier en titane', id: 538, quantite_obtenue: 4, machine: 'Table de craft', ingredients: [] },
  'amethyst-slab': { nom: 'Dalle en améthyste', id: 539, quantite_obtenue: 6, machine: 'Table de craft', ingredients: [] },
  'amethyst-stairs': { nom: 'Escalier en améthyste', id: 540, quantite_obtenue: 4, machine: 'Table de craft', ingredients: [] },

  // ============================================================
  // 11. LES ENCLUMES (ANVILS) — confirmées dans l'autocrafter,
  //     mais crafts précis en images ⬜
  //     (Enclume basique vanilla -> améthyste -> titane -> paladium)
  // ============================================================
  'enclume': {
    nom: 'Enclume (basique)', machine: 'Table de craft',
    note: 'Existe aussi en version améthyste, titane et paladium (upgrades).',
    ingredients: []
  },
  'enclume-amethyste': {
    nom: 'Enclume en améthyste', machine: 'Table de craft',
    ingredients: [
      // ⬜ probablement : 1 enclume basique + lingots/blocs d'améthyste
    ]
  },
  'enclume-titane': {
    nom: 'Enclume en titane', machine: 'Table de craft',
    ingredients: [
      // ⬜ probablement : 1 enclume en améthyste + lingots/blocs de titane
    ]
  },
  'enclume-paladium': {
    nom: 'Enclume en paladium', machine: 'Table de craft',
    ingredients: [
      // ⬜ probablement : 1 enclume en titane + lingots/blocs de paladium
    ]
  },

  // ============================================================
  // 12. MACHINES — ✅ recettes confirmées en texte sur le wiki
  // ============================================================
  'alchemy-creator': {
    nom: 'Alchemy Creator (table d\'alchimiste)',
    machine: 'Table de craft',
    note: 'Permet de créer des potions et flèches spéciales.',
    ingredients: [
      { item: 'poudre-blaze', quantite: 2 },
      { item: 'paladium-core', quantite: 1 },
      { item: 'compressed-paladium', quantite: 1 },
      { item: 'lingot-titane', quantite: 5 },
    ]
  },
  'drawbridge': {
    nom: 'Drawbridge',
    machine: 'Table de craft',
    note: 'Permet de construire un pont avec le matériau de votre choix via redstone.',
    ingredients: [
      { item: 'piston', quantite: 2 },
      { item: 'bloc-slime', quantite: 2 },
      { item: 'distributeur', quantite: 1 },
      { item: 'redstone', quantite: 3 },
    ]
  },
  'grinder': {
    nom: 'Grinder',
    machine: 'Structure (26 blocs + source de lave)',
    note: 'Structure complexe, pas une machine 1 bloc. Permet de forger têtes d\'armes/outils/blocs/lingots en paladium via patterns.',
    ingredients: [
      { item: 'lingot-paladium', quantite: 126 },
      { item: 'lingot-titane', quantite: 40 },
      { item: 'seau-lave', quantite: 1 },
    ]
  },

  // ============================================================
  // 13. PALAMACHINE - les "sticks" spéciaux & rings ✅
  //     (différents des sticks bruts de la section 2)
  // ============================================================
  'unclaim-finder-titane': {
    nom: 'Unclaim Finder (sauteur 25 blocs)',
    machine: 'Palamachine',
    note: 'Permet de sauter 25 blocs depuis le sol. Durée d\'utilisation non-enchanté : 16 fois.',
    ingredients: [
      { item: 'epee-titane', quantite: 1 },
      { item: 'stick-amethyste', quantite: 2 },
      { item: 'paladium-spike', quantite: 2 },
    ],
    reparation: [
      { item: 'bloc-amethyste', quantite: 1 },
      { item: 'stick-amethyste', quantite: 2 },
      { item: 'paladium-spike', quantite: 1 },
    ]
  },
  'heal-stick': {
    nom: 'Heal Stick',
    machine: 'Palamachine',
    note: 'Donne Speed III pendant 3 secondes. Durée non-enchanté : 15 fois.',
    ingredients: [
      { item: 'stick-paladium', quantite: 2 },
      { item: 'paladium-bloc', quantite: 2 },
      { item: 'heal-orb', quantite: 1 },
    ],
    reparation: [
      { item: 'paladium-bloc', quantite: 2 },
      { item: 'titane-bloc', quantite: 2 },
    ]
  },
  'speed-stick': {
    nom: 'Speed Stick',
    machine: 'Palamachine',
    note: 'Durée non-enchanté : 15 fois.',
    ingredients: [
      { item: 'stick-amethyste', quantite: 1 },
      { item: 'stick-titane', quantite: 1 },
      { item: 'compressed-amethyst', quantite: 1 },
      { item: 'compressed-titane', quantite: 1 },
      { item: 'speed-orb', quantite: 1 },
    ],
    reparation: [
      { item: 'titane-bloc', quantite: 2 },
      { item: 'paladium-ingot', quantite: 1 },
      { item: 'compressed-amethyst', quantite: 1 },
    ]
  },
  'strength-stick': {
    nom: 'Strength Stick',
    machine: 'Palamachine',
    note: 'Donne Strength III pendant 3 secondes. Durée non-enchanté : 15 fois.',
    ingredients: [
      { item: 'strength-orb', quantite: 1 },
      { item: 'stick-paladium', quantite: 1 },
      { item: 'stick-titane', quantite: 1 },
      { item: 'paladium-bloc', quantite: 2 },
    ],
    reparation: [
      { item: 'bloc-paladium', quantite: 2 },
      { item: 'bloc-titane', quantite: 2 },
    ]
  },
  'jump-stick': {
    nom: 'Jump Stick (sauteur 5 blocs)',
    machine: 'Palamachine',
    note: 'Permet de sauter 5 blocs depuis le sol. Durée non-enchanté : 15 fois.',
    ingredients: [
      { item: 'stick-titane', quantite: 2 },
      { item: 'slimepad', quantite: 2 },
      { item: 'jump-orb', quantite: 1 },
    ],
    reparation: [
      { item: 'stick-titane', quantite: 2 },
      { item: 'slimepad', quantite: 1 },
      { item: 'lingot-paladium', quantite: 1 },
    ]
  },
  'shockwave-stick': {
    nom: 'Shockwave Stick',
    machine: 'Palamachine',
    note: 'Onde de choc qui repousse/propulse les ennemis sur 4 blocs de hauteur, infligeant 1 point de dégât (armure non prise en compte). Durée non-enchanté : 8 fois.',
    ingredients: [
      { item: 'heal-stick', quantite: 1 },
      { item: 'strength-stick', quantite: 1 },
      { item: 'speed-stick', quantite: 1 },
      { item: 'bloc-paladium', quantite: 1 },
      { item: 'findium', quantite: 1 },
    ],
    reparation: [
      { item: 'bloc-paladium', quantite: 4 },
    ]
  },
  'super-jump-stick': {
    nom: 'Super Jump Stick (sauteur 25 blocs - variante)',
    machine: 'Palamachine',
    note: 'Permet de sauter 25 blocs depuis le sol. Durée non-enchanté : 8 fois.',
    ingredients: [
      { item: 'jump-stick', quantite: 2 },
      { item: 'bloc-paladium', quantite: 2 },
      { item: 'jump-orb', quantite: 1 },
    ],
    reparation: [
      { item: 'slimepad', quantite: 1 },
      { item: 'paladium-core', quantite: 2 },
      { item: 'heal-stick', quantite: 1 },
    ]
  },
  'ring-paladium': {
    nom: 'Ring (réparation paladium)',
    machine: 'Palamachine',
    note: 'Placé dans un coffre en paladium : répare armure ET outils. Non-enchanté : rend jusqu\'à 1000 de durabilité (existe aussi en versions qui rendent 400 et 3200, ainsi qu\'une version endium qui répare aussi outils via coffre endium).',
    ingredients: [
      { item: 'lingot-paladium', quantite: 4 },
      { item: 'bloc-paladium', quantite: 1 },
    ],
    reparation: [
      { item: 'lingot-paladium', quantite: 4 },
    ]
  },

  // ============================================================
  // ⬜ ZONE LIBRE : armes, armures, outils, machines restantes
  // (Java | Les armes, Les outils, Les armures, Les machines,
  //  Les stockages, Pour le pillage...) — à remplir au fur et
  // à mesure, même format que ci-dessus.
  // ============================================================

};

module.exports = CRAFTS;
