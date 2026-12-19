/**
 * Essai gratuit vendeur : il démarre à la PREMIÈRE validation du compte par l'équipe,
 * pas à l'inscription. Sinon les jours d'attente de validation sont pris sur l'essai,
 * et un dossier en attente plus longtemps que l'essai ne peut même plus être validé.
 *
 * - À l'inscription, le vendeur reçoit trialStartsOnApproval: true (l'essai est créé
 *   mais ses dates seront recalées).
 * - Tant que ce drapeau est présent, les tâches automatiques ne font pas expirer
 *   l'essai et ne suspendent pas le compte (il est « en attente », pas « expiré »).
 * - À la première validation (quel que soit le chemin), startTrialOnFirstApproval()
 *   recale l'essai : il commence ce jour-là, pour sa durée normale, puis le drapeau est retiré.
 *
 * Les modèles sont chargés à l'appel (pas de dépendance circulaire avec Models.js).
 */
const DAY = 24 * 60 * 60 * 1000;

// Raisons posées par les tâches automatiques (pas par un membre de l'équipe)
const AUTO_SUSPENSION_REASONS = [
  "Aucun abonnement actif valide détecté",
  "Abonnement expiré",
  "Abonnement expiré - période de grâce terminée (48h)",
  "Abonnement expiré depuis plus de 48 heures",
];

function models() {
  const { SellerRequest, PricingPlan } = require("../Models");
  const SubscriptionQueue = require("../models/Abonnements/SubscriptionQueue");
  return { SellerRequest, PricingPlan, SubscriptionQueue };
}

/**
 * Recale l'essai au jour de la première validation. Sans effet si le vendeur n'attend pas
 * de démarrage d'essai (drapeau absent) — donc sans risque d'être appelé plusieurs fois.
 * @returns le plan d'essai recalé, ou null
 */
async function startTrialOnFirstApproval(sellerId) {
  const { SellerRequest, PricingPlan, SubscriptionQueue } = models();
  const seller = await SellerRequest.collection.findOne(
    { _id: new (require("mongoose").Types.ObjectId)(String(sellerId)) },
    { projection: { trialStartsOnApproval: 1 } }
  );
  if (!seller?.trialStartsOnApproval) return null;

  const now = new Date();
  const markDone = (extra = {}) =>
    SellerRequest.collection.updateOne(
      { _id: seller._id },
      { $unset: { trialStartsOnApproval: "" }, $set: { trialStartedAt: now, ...extra } }
    );

  // Un abonnement payé existe déjà : on ne touche à rien
  const paid = await PricingPlan.exists({ storeId: seller._id, subscriptionType: { $nin: ["trial", null] } });
  if (paid) {
    await markDone();
    return null;
  }

  const plan = await PricingPlan.findOne({
    storeId: seller._id,
    $or: [{ subscriptionType: "trial" }, { isTrialPeriod: true }, { status: "trial" }],
  }).sort({ createdAt: -1 });
  if (!plan) {
    await markDone();
    return null;
  }

  // Même durée que l'essai prévu (en mois, 1 par défaut)
  const span = plan.endDate && plan.startDate ? new Date(plan.endDate) - new Date(plan.startDate) : 30 * DAY;
  const months = Math.max(1, Math.round(span / (30 * DAY)));
  const endDate = new Date(now);
  endDate.setMonth(endDate.getMonth() + months);

  await PricingPlan.collection.updateOne(
    { _id: plan._id },
    {
      $set: { status: "trial", startDate: now, endDate, trialEndDate: endDate, isTrialPeriod: true, trialStartedOnApprovalAt: now },
      $unset: { expiredAt: "" },
    }
  );
  await SubscriptionQueue.collection.updateOne(
    { storeId: seller._id },
    {
      $set: { activeSubscriptionId: plan._id, accountStatus: "trial", lastUpdated: now, lastStatusChange: now },
      $unset: { gracePeriodEnd: "", suspendedAt: "" },
    }
  );
  await markDone({ trialEndsAt: endDate, subscriptionStatus: "trial", subscriptionId: plan._id });

  console.log(`🎁 Essai ${plan.planType} démarré à la validation pour ${seller._id} (jusqu'au ${endDate.toISOString().slice(0, 10)})`);
  return { ...plan.toObject(), status: "trial", startDate: now, endDate };
}

// Identifiants (texte) des vendeurs dont l'essai n'a pas encore démarré, parmi ceux donnés
async function pendingTrialSellerIds(ids) {
  const list = [...new Set((ids || []).filter(Boolean).map(String))];
  if (!list.length) return new Set();
  const { SellerRequest } = models();
  const docs = await SellerRequest.find({ _id: { $in: list }, trialStartsOnApproval: true }).select("_id").lean();
  return new Set(docs.map((d) => String(d._id)));
}

/**
 * Comptes inscrits avant ce système et encore en attente : on leur pose le drapeau pour
 * qu'ils profitent aussi de l'essai complet à leur validation. Prudent : uniquement les
 * comptes jamais validés, non refusés, sans suspension par l'équipe et sans produit publié.
 * Idempotent (peut tourner à chaque démarrage).
 */
async function backfillPendingTrials() {
  const { SellerRequest } = models();
  const { Produit } = require("../Models");
  const candidates = await SellerRequest.find({
    isvalid: false,
    trialStartsOnApproval: { $ne: true },
    trialStartedAt: { $exists: false },
    firstValidatedAt: { $exists: false },
    validatedAt: { $exists: false },
    reactivatedAt: { $in: [null] },
    "accountReview.status": { $ne: "rejected" },
    $or: [{ suspensionReason: { $in: [null, ""] } }, { suspensionReason: { $in: AUTO_SUSPENSION_REASONS } }],
  })
    .select("_id")
    .limit(2000)
    .lean();

  let flagged = 0;
  for (const c of candidates) {
    const published = await Produit.exists({ Clefournisseur: c._id, isPublished: "Published" });
    if (published) continue;
    await SellerRequest.collection.updateOne({ _id: c._id }, { $set: { trialStartsOnApproval: true } });
    flagged++;
  }
  if (flagged) console.log(`🎁 ${flagged} compte(s) en attente : essai reporté à la validation`);
  return flagged;
}

module.exports = { startTrialOnFirstApproval, pendingTrialSellerIds, backfillPendingTrials, AUTO_SUSPENSION_REASONS };
