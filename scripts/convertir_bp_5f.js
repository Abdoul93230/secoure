/**
 * convertir_bp_5f.js
 * Passe le Baobab Point de 20 F à 5 F et applique les nouveaux réglages
 * de gamification. Les soldes existants sont multipliés par 4 pour que
 * personne ne perde de valeur.
 *
 * Usage (dans le conteneur) :
 *   node scripts/convertir_bp_5f.js            → simulation, rien n'est écrit
 *   node scripts/convertir_bp_5f.js --appliquer → applique
 *
 * Sûr à relancer : chaque solde n'est converti qu'une fois (clé unique par
 * utilisateur) et le script refuse de convertir si le point ne vaut plus 20 F.
 */
require("dotenv").config();
const mongoose = require("mongoose");
const PointsWallet = require("../src/models/PointsWallet");
const PointsTransaction = require("../src/models/PointsTransaction");
const GamificationConfig = require("../src/models/GamificationConfig");

const ANCIEN_TAUX = 20;
const NOUVEAU_TAUX = 5;
const FACTEUR = ANCIEN_TAUX / NOUVEAU_TAUX; // 4
const APPLIQUER = process.argv.includes("--appliquer");
const CLE = (userId) => `CONVERSION_BP_20F_5F_${userId}`;

// Nouveaux réglages (chemins dans le document GamificationConfig)
const REGLAGES = {
  "redemption.pointsToFcfaRate": NOUVEAU_TAUX,
  "redemption.maxPercentPerOrder": 15,
  "earning.fcfaPerPoint": 500,
  "modules.POINTS_PURCHASE.config.ratePerThousand": 2,
  "modules.POINTS_PURCHASE.config.multiplierArbre": 1.1,
  "modules.POINTS_PURCHASE.config.multiplierGrandBaobab": 1.2,
  "modules.DAILY_CHECKIN.config.pointsPerDay": 1,
  "modules.DAILY_CHECKIN.config.bonus7d": 10,
  "modules.DAILY_CHECKIN.config.bonus30d": 25,
  "modules.REVIEW_POINTS.config.textOnly": 2,
  "modules.REVIEW_POINTS.config.withPhoto": 5,
  "modules.FIRST_ORDER_BONUS.config.points": 50,
  "modules.REFERRAL.config.pointsParrain": 40,
  "modules.REFERRAL.config.pointsFilleul": 20,
  "modules.REFERRAL.config.tiers": [
    { minReferrals: 1, maxReferrals: 4, bonusPerReferral: 0 },
    { minReferrals: 5, maxReferrals: 19, bonusPerReferral: 10 },
    { minReferrals: 20, maxReferrals: null, bonusPerReferral: 20 },
  ],
};

const get = (o, path) => path.split(".").reduce((a, k) => (a == null ? a : a[k]), o);
const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error("MONGODB_URI manquant");
  await mongoose.connect(uri);
  console.log(APPLIQUER ? "\n=== APPLICATION ===" : "\n=== SIMULATION (rien n'est écrit, ajoutez --appliquer) ===");

  // S'assurer que le document de config existe (crée les valeurs par défaut sinon)
  await GamificationConfig.getConfig();
  const col = GamificationConfig.collection;
  const cfg = await col.findOne({ key: "main" });
  const tauxActuel = get(cfg, "redemption.pointsToFcfaRate") ?? ANCIEN_TAUX;

  // 1. Réglages : avant → après
  console.log("\nRéglages :");
  for (const [path, val] of Object.entries(REGLAGES)) {
    const avant = get(cfg, path);
    const a = JSON.stringify(avant), b = JSON.stringify(val);
    console.log(`  ${a === b ? "  " : "→ "}${path} : ${a ?? "(défaut)"}${a === b ? "" : ` → ${b}`}`);
  }

  // 2. Soldes à convertir
  const wallets = await PointsWallet.find({ balance: { $gt: 0 } }).select("userId balance").lean();
  const dejaFaits = new Set(
    (await PointsTransaction.find({ idempotencyKey: { $regex: "^CONVERSION_BP_20F_5F_" } }).select("userId").lean())
      .map((t) => String(t.userId))
  );
  const aConvertir = wallets.filter((w) => !dejaFaits.has(String(w.userId)));
  const totalAvant = aConvertir.reduce((s, w) => s + w.balance, 0);
  console.log(`\nSoldes : ${wallets.length} clients ont des points, ${aConvertir.length} à convertir (${dejaFaits.size} déjà faits).`);
  console.log(`  Total à convertir : ${fmt(totalAvant)} BP → ${fmt(totalAvant * FACTEUR)} BP`);
  console.log(`  Valeur pour les clients : ${fmt(totalAvant * ANCIEN_TAUX)} F avant = ${fmt(totalAvant * FACTEUR * NOUVEAU_TAUX)} F après (inchangée)`);

  // 3. Commandes en cours qui ont utilisé des points : un remboursement après
  //    conversion rendrait l'ancien nombre de points, qui vaut 4 fois moins.
  const Commande = mongoose.connection.collection("commandes");
  const ouvertes = await Commande.find({
    pointsUsed: { $gt: 0 },
    etatTraitement: { $nin: ["livré", "livraison reçu", "Traité", "annulé"] },
    releasedOnExpiry: { $exists: false },
  }).project({ reference: 1, pointsUsed: 1, etatTraitement: 1, date: 1 }).toArray();
  if (ouvertes.length) {
    console.log(`\n⚠️  ${ouvertes.length} commande(s) en cours ont utilisé des points :`);
    for (const o of ouvertes) console.log(`  ${o.reference} — ${o.pointsUsed} BP — ${o.etatTraitement}`);
    console.log("  Attendez qu'elles soient livrées ou annulées avant d'appliquer.");
  } else {
    console.log("\nAucune commande en cours avec des points : OK.");
  }

  if (!APPLIQUER) {
    console.log("\nSimulation terminée. Relancez avec --appliquer pour exécuter.\n");
    return;
  }
  if (ouvertes.length && !process.argv.includes("--ignorer-commandes-en-cours")) {
    throw new Error("Commandes en cours avec des points : arrêt (voir la liste ci-dessus).");
  }
  if (tauxActuel !== ANCIEN_TAUX && tauxActuel !== NOUVEAU_TAUX) {
    throw new Error(`Le point vaut ${tauxActuel} F, ni 20 ni 5 : arrêt, à vérifier à la main.`);
  }
  if (tauxActuel === NOUVEAU_TAUX && aConvertir.length && dejaFaits.size === 0) {
    throw new Error("Le point vaut déjà 5 F mais aucun solde n'a été converti par ce script : arrêt, à vérifier à la main.");
  }

  // 4. Réglages d'abord : si le script s'arrête au milieu, les clients
  //    non encore convertis voient leurs points valoir moins un court instant,
  //    jamais plus.
  // Un module absent du document est créé en entier (valeurs par défaut
  // complètes + nouveaux réglages), sinon il lui manquerait des champs.
  const defauts = new GamificationConfig().toObject().modules || {};
  const aEcrire = {};
  const modulesCrees = {};
  for (const [path, val] of Object.entries(REGLAGES)) {
    const m = path.match(/^modules\.(\w+)\.config\.(\w+)$/);
    if (m && !get(cfg, `modules.${m[1]}`)) {
      const key = m[1];
      if (!modulesCrees[key]) {
        const d = defauts[key] || { enabled: true, config: {} };
        modulesCrees[key] = { enabled: d.enabled !== false, config: { ...(d.config || {}) } };
      }
      modulesCrees[key].config[m[2]] = val;
    } else {
      aEcrire[path] = val;
    }
  }
  for (const [key, mod] of Object.entries(modulesCrees)) aEcrire[`modules.${key}`] = mod;
  await col.updateOne({ key: "main" }, { $set: aEcrire });
  console.log("\n✅ Réglages enregistrés (pris en compte par le serveur en moins d'une minute).");

  // 5. Conversion des soldes, une transaction par client
  let ok = 0, ko = 0;
  for (const w of aConvertir) {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const existe = await PointsTransaction.findOne({ idempotencyKey: CLE(w.userId) }).session(session);
        if (existe) return;
        // Relire le solde dans la transaction (il a pu bouger depuis la liste)
        const wallet = await PointsWallet.findOne({ userId: w.userId }).session(session);
        if (!wallet || wallet.balance <= 0) return;
        const ajout = wallet.balance * (FACTEUR - 1);
        const avant = wallet.balance;
        // totalEarned ne bouge pas : les niveaux restent ceux d'aujourd'hui
        wallet.balance = avant + ajout;
        await wallet.save({ session });
        const expiresAt = new Date();
        expiresAt.setMonth(expiresAt.getMonth() + 12);
        await PointsTransaction.create([{
          userId: String(w.userId),
          type: "ADMIN_CREDIT",
          delta: ajout,
          balanceBefore: avant,
          balanceAfter: avant + ajout,
          reason: `Nouvelle valeur du point (1 BP = ${NOUVEAU_TAUX} F) : votre solde est multiplié par ${FACTEUR}, sa valeur ne change pas`,
          idempotencyKey: CLE(w.userId),
          adminId: "conversion-bp-5f",
          expiresAt,
          metadata: { conversion: true, ancienTaux: ANCIEN_TAUX, nouveauTaux: NOUVEAU_TAUX, soldeAvant: avant },
        }], { session });
      });
      ok++;
    } catch (e) {
      ko++;
      console.error(`  ❌ ${w.userId} : ${e.message}`);
    } finally {
      await session.endSession();
    }
  }
  console.log(`✅ Soldes convertis : ${ok}${ko ? ` — ❌ échecs : ${ko} (relancez le script, il reprendra où il s'est arrêté)` : ""}\n`);
}

main()
  .catch((e) => { console.error("\n❌", e.message, "\n"); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
