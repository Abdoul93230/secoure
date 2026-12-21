/**
 * convertir_bp_5f_totaux.js
 * Complète convertir_bp_5f.js : chez les clients dont le solde a été
 * multiplié par 4, les points « utilisés » et « expirés » sont encore en
 * anciens points (20 F). On les multiplie aussi par 4 pour que
 * gagnés = solde + utilisés + expirés.
 * Le total qui sert au niveau (totalEarned) ne change pas.
 *
 * Usage (dans le conteneur) :
 *   node scripts/convertir_bp_5f_totaux.js             → simulation
 *   node scripts/convertir_bp_5f_totaux.js --appliquer → applique
 * Sûr à relancer : chaque client n'est traité qu'une fois.
 */
require("dotenv").config();
const mongoose = require("mongoose");

const FACTEUR = 4;
const APPLIQUER = process.argv.includes("--appliquer");

async function main() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI manquant");
  await mongoose.connect(process.env.MONGODB_URI);
  const db = mongoose.connection.db;
  const T = db.collection("pointstransactions");
  const W = db.collection("pointswallets");
  console.log(APPLIQUER ? "\n=== APPLICATION ===" : "\n=== SIMULATION (rien n'est écrit, ajoutez --appliquer) ===");

  const convertis = await T.find({ idempotencyKey: { $regex: "^CONVERSION_BP_20F_5F_" } })
    .project({ userId: 1, createdAt: 1 }).toArray();
  if (!convertis.length) { console.log("\nAucun client converti : rien à faire.\n"); return; }

  let faits = 0, aFaire = 0;
  for (const c of convertis) {
    const w = await W.findOne({ userId: String(c.userId) });
    if (!w) continue;
    if (w.conversionTotauxBp) { faits++; continue; }
    aFaire++;
    // Les dépenses/expirations faites APRÈS la conversion sont déjà en nouveaux points
    const apres = await T.find({ userId: String(c.userId), createdAt: { $gt: c.createdAt }, type: { $in: ["REDEMPTION", "EXPIRY"] } })
      .project({ type: 1, delta: 1 }).toArray();
    const spentApres = apres.reduce((s, t) => s + (t.type === "REDEMPTION" ? -t.delta : 0), 0);
    const expApres = apres.filter((t) => t.type === "EXPIRY").reduce((s, t) => s - t.delta, 0);
    const spent = w.totalSpent || 0, exp = w.totalExpired || 0;
    const newSpent = Math.max(0, (spent - spentApres) * FACTEUR + spentApres);
    const newExp = Math.max(0, (exp - expApres) * FACTEUR + expApres);
    console.log(`  ${c.userId} : solde ${w.balance} · utilisés ${spent} → ${newSpent} · expirés ${exp} → ${newExp} · gagnés affichés ${w.balance + newSpent + newExp} (niveau : ${w.totalEarned}, inchangé)`);
    if (APPLIQUER) {
      await W.updateOne({ _id: w._id, conversionTotauxBp: { $exists: false } },
        { $set: { totalSpent: newSpent, totalExpired: newExp, conversionTotauxBp: new Date() } });
    }
  }
  console.log(`\n${aFaire} client(s) ${APPLIQUER ? "corrigé(s)" : "à corriger"}, ${faits} déjà fait(s).\n`);
}

main()
  .catch((e) => { console.error("\n❌", e.message, "\n"); process.exitCode = 1; })
  .finally(() => mongoose.disconnect());
