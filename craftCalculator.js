/**
 * ============================================================
 *  PALADIUM - CALCULATEUR DE CRAFT
 * ============================================================
 *  Calcule récursivement les ressources de base nécessaires
 *  pour crafter X fois un item, à partir de crafts.js
 *
 *  Usage dans ton bot Discord (discord.js) :
 *
 *    const { calculerRessources, formatResultat } = require('./craftCalculator');
 *
 *    // dans ta commande /craft item quantite
 *    const resultat = calculerRessources('epee-paladium', 5);
 *    const message = formatResultat(resultat);
 *    interaction.reply(message);
 * ============================================================
 */

const CRAFTS = require('./crafts.js');

/**
 * Calcule les ressources de base nécessaires pour craft `quantite` fois `itemId`.
 * Descend récursivement jusqu'aux items qui n'ont pas d'ingredients (ressources brutes).
 *
 * @param {string} itemId - clé de l'item dans CRAFTS
 * @param {number} quantite - combien d'exemplaires on veut
 * @param {Object} accumulateur - usage interne (récursivité), ne pas fournir
 * @returns {Object} { ok: bool, item, quantite, ressourcesBrutes: {id: qty}, intermediaires: {id: qty}, erreurs: [] }
 */
function calculerRessources(itemId, quantite = 1, accumulateur = null) {
  const estAppelRacine = accumulateur === null;
  const acc = accumulateur || {
    ressourcesBrutes: {},   // items sans craft (feuilles)
    intermediaires: {},     // items avec craft, comptés au passage (utile pour tableaux)
    erreurs: [],
  };

  const item = CRAFTS[itemId];

  if (!item) {
    acc.erreurs.push(`Item inconnu : "${itemId}". Vérifie l'orthographe ou ajoute-le dans crafts.js.`);
    if (estAppelRacine) return { ok: false, item: itemId, quantite, ...acc };
    return acc;
  }

  // Pas d'ingrédients = ressource brute (feuille de l'arbre)
  if (!item.ingredients || item.ingredients.length === 0) {
    acc.ressourcesBrutes[itemId] = (acc.ressourcesBrutes[itemId] || 0) + quantite;
    if (estAppelRacine) {
      return { ok: true, item: itemId, quantite, ...acc };
    }
    return acc;
  }

  // Combien de "lots" de craft faut-il pour obtenir `quantite` exemplaires ?
  // (gère les crafts qui donnent plus d'1 item, ex: dalle en obsidienne = 6)
  const parLot = item.quantite_obtenue || 1;
  const nbLots = Math.ceil(quantite / parLot);

  // On note cet item intermédiaire (utile pour faire un tableau récapitulatif)
  acc.intermediaires[itemId] = (acc.intermediaires[itemId] || 0) + quantite;

  for (const ing of item.ingredients) {
    if (!ing.item) continue; // entrée vide / pas encore remplie
    calculerRessources(ing.item, ing.quantite * nbLots, acc);
  }

  if (estAppelRacine) {
    return { ok: acc.erreurs.length === 0, item: itemId, quantite, ...acc };
  }
  return acc;
}

/**
 * Formatte le résultat de calculerRessources() en texte lisible pour Discord.
 */
function formatResultat(resultat) {
  if (!resultat.ok && Object.keys(resultat.ressourcesBrutes).length === 0) {
    return `❌ ${resultat.erreurs.join('\n')}`;
  }

  const itemInfo = CRAFTS[resultat.item];
  const nomItem = itemInfo ? itemInfo.nom : resultat.item;

  let msg = `🛠️ **Craft : ${nomItem} x${resultat.quantite}**\n\n`;

  const cles = Object.keys(resultat.ressourcesBrutes);
  if (cles.length === 0) {
    msg += `_Aucune ressource brute trouvée — recettes pas encore remplies dans crafts.js._\n`;
  } else {
    msg += `**Ressources brutes nécessaires :**\n`;
    for (const cle of cles) {
      const info = CRAFTS[cle];
      const nom = info ? info.nom : cle;
      msg += `• ${resultat.ressourcesBrutes[cle]}x ${nom}\n`;
    }
  }

  if (resultat.erreurs.length > 0) {
    msg += `\n⚠️ **Attention, recettes incomplètes ou manquantes :**\n`;
    msg += resultat.erreurs.map(e => `• ${e}`).join('\n');
  }

  return msg;
}

/**
 * Recherche d'items par nom partiel (pratique pour l'autocomplete Discord).
 */
function rechercherItem(recherche) {
  const r = recherche.toLowerCase();
  return Object.entries(CRAFTS)
    .filter(([id, data]) =>
      id.toLowerCase().includes(r) ||
      (data.nom && data.nom.toLowerCase().includes(r))
    )
    .map(([id, data]) => ({ id, nom: data.nom }));
}

module.exports = { calculerRessources, formatResultat, rechercherItem, CRAFTS };

// ============================================================
// Exemple de test rapide (lance avec : node craftCalculator.js)
// ============================================================
if (require.main === module) {
  console.log('--- Test : Alchemy Creator x1 ---');
  console.log(formatResultat(calculerRessources('alchemy-creator', 1)));

  console.log('\n--- Test : Grinder x1 ---');
  console.log(formatResultat(calculerRessources('grinder', 1)));

  console.log('\n--- Test : Shockwave Stick x2 (chaîne récursive complète) ---');
  console.log(formatResultat(calculerRessources('shockwave-stick', 2)));

  console.log('\n--- Test : item inconnu ---');
  console.log(formatResultat(calculerRessources('item-qui-existe-pas', 1)));
}
