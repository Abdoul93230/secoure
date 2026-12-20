/**
 * Inscription vendeur simplifiée (scénario « Ouvrez votre boutique en 1 minute »).
 *
 *  1. Création du compte : identifiant vérifié (téléphone OU e-mail) + nom de boutique + mot de passe.
 *  2. Le vendeur entre tout de suite dans l'app en mode « préparation » (onboardingStatus: "preparing") :
 *     il complète son profil et ajoute ses produits, qui restent invisibles des clients.
 *  3. Liste « Pour mettre votre boutique en ligne » ; quand elle est complète il l'envoie
 *     (onboardingStatus: "submitted") et l'équipe est prévenue.
 *  4. L'équipe valide : la boutique et ses produits passent en ligne, l'essai gratuit démarre.
 *     Ou elle demande des corrections : retour en préparation avec le motif.
 */
const { AUTO_SUSPENSION_REASONS } = require("./sellerTrialStart");

// Indicatif → pays (mêmes noms que les listes pays des formulaires)
const DIAL_TO_COUNTRY = {
  "+227": "Niger", "+229": "Bénin", "+226": "Burkina Faso", "+223": "Mali", "+221": "Sénégal",
  "+225": "Côte d'Ivoire", "+228": "Togo", "+224": "Guinée", "+237": "Cameroun", "+222": "Mauritanie",
  "+233": "Ghana", "+234": "Nigeria", "+33": "France", "+212": "Maroc", "+213": "Algérie", "+1": "États-Unis",
};

function countryFromPhone(phone) {
  const p = String(phone || "");
  const dial = Object.keys(DIAL_TO_COUNTRY).sort((a, b) => b.length - a.length).find((d) => p.startsWith(d));
  return dial ? DIAL_TO_COUNTRY[dial] : null;
}

const get = (s, k) => (s && typeof s.get === "function" ? s.get(k) : s?.[k]);

// Bloqué par l'équipe (raison renseignée qui ne vient pas d'une tâche automatique)
function isAdminBlocked(seller) {
  const reason = get(seller, "suspensionReason");
  return !!reason && !AUTO_SUSPENSION_REASONS.includes(reason);
}

/**
 * Compte jamais validé qui peut utiliser l'app en mode préparation.
 * (Inscription simplifiée, ou ancien dossier en attente : il peut déjà préparer ses produits.)
 */
function isPreparationAccount(seller) {
  if (!seller || get(seller, "isvalid")) return false;
  if (!get(seller, "trialStartsOnApproval")) return false;
  return !isAdminBlocked(seller);
}

// Statut d'inscription : preparing | submitted | live
function onboardingStatusOf(seller) {
  if (get(seller, "isvalid")) return "live";
  const st = get(seller, "onboardingStatus");
  if (st) return st;
  // Ancien dossier (formulaire complet) : déjà envoyé
  return get(seller, "ownerIdentity") ? "submitted" : "preparing";
}

/**
 * Liste « Pour mettre votre boutique en ligne ».
 * @returns {{ status, items, ready, done, total, productCount, reviewNote }}
 */
async function getChecklist(seller) {
  const { Produit } = require("../Models");
  const id = get(seller, "_id");
  const productCount = await Produit.countDocuments({ Clefournisseur: id, isDeleted: { $ne: true } });
  const name = String(get(seller, "name") || "").trim();
  const firstName = String(get(seller, "userName2") || "").trim();
  const items = [
    { key: "identity", label: "Votre nom et prénom", required: true, done: name.length >= 2 && firstName.length >= 2 },
    { key: "activity", label: "Catégorie et type de boutique", required: true, done: !!get(seller, "category") && !!get(seller, "storeType") },
    { key: "location", label: "Pays et ville de la boutique", required: true, done: !!get(seller, "region") && !!get(seller, "city") },
    { key: "document", label: "Pièce d'identité", required: true, done: !!get(seller, "ownerIdentity") },
    { key: "product", label: "Au moins 1 produit", required: true, done: productCount > 0 },
    { key: "logo", label: "Logo de la boutique", required: false, done: !!get(seller, "logo") },
  ];
  const required = items.filter((i) => i.required);
  const review = get(seller, "accountReview") || {};
  return {
    status: onboardingStatusOf(seller),
    items,
    ready: required.every((i) => i.done),
    done: required.filter((i) => i.done).length,
    total: required.length,
    productCount,
    reviewNote: review.status === "changes_requested" ? review.reason || null : null,
  };
}

/**
 * Envoi de la boutique pour validation.
 * @returns {{ ok: true, checklist } | { ok: false, code, message, checklist? }}
 */
async function submitForReview(sellerId) {
  const { SellerRequest } = require("../Models");
  const seller = await SellerRequest.findById(sellerId);
  if (!seller) return { ok: false, code: "NOT_FOUND", message: "Boutique introuvable." };
  if (seller.isvalid) return { ok: false, code: "ALREADY_LIVE", message: "Votre boutique est déjà en ligne." };
  if (!isPreparationAccount(seller)) return { ok: false, code: "NOT_ALLOWED", message: "Ce compte ne peut pas être envoyé pour validation. Contactez le support." };

  const checklist = await getChecklist(seller);
  if (checklist.status === "submitted") return { ok: true, already: true, checklist };
  if (!checklist.ready) {
    const missing = checklist.items.filter((i) => i.required && !i.done).map((i) => i.label);
    return { ok: false, code: "INCOMPLETE", message: `Il reste à compléter : ${missing.join(", ")}.`, checklist };
  }

  const now = new Date();
  await SellerRequest.collection.updateOne(
    { _id: seller._id },
    { $set: { onboardingStatus: "submitted", onboardingSubmittedAt: now, "accountReview.status": "submitted", "accountReview.at": now } }
  );
  require("./adminSignupAlert").notifyAdminsNewSeller(seller.toObject());
  const fresh = await SellerRequest.findById(seller._id).lean();
  return { ok: true, checklist: await getChecklist(fresh) };
}

/**
 * L'équipe demande des corrections : retour en préparation avec le motif (le vendeur garde l'accès).
 */
async function requestChanges(sellerId, reason, adminId) {
  const { SellerRequest } = require("../Models");
  const now = new Date();
  await SellerRequest.collection.updateOne(
    { _id: new (require("mongoose").Types.ObjectId)(String(sellerId)) },
    {
      $set: {
        onboardingStatus: "preparing",
        accountReview: { status: "changes_requested", reason, at: now, by: adminId || null },
      },
    }
  );
}

// Première validation de la boutique ? (essai pas encore démarré)
async function isFirstApproval(sellerId) {
  const { SellerRequest } = require("../Models");
  const s = await SellerRequest.findById(sellerId).select("isvalid trialStartsOnApproval").lean();
  return !!s && !s.isvalid && !!s.trialStartsOnApproval;
}

/**
 * À la première validation : les produits préparés (en attente) passent en ligne avec la boutique.
 * L'équipe les a vus dans le dossier ; elle peut toujours en dépublier un ensuite.
 */
async function publishPreparedProducts(sellerId) {
  const { Produit } = require("../Models");
  const r = await Produit.updateMany(
    { Clefournisseur: sellerId, isDeleted: { $ne: true }, isPublished: "Attente" },
    { $set: { isPublished: "Published", isValidated: true, comments: "Publié avec la validation de la boutique" } }
  );
  return r.modifiedCount || 0;
}

/**
 * Première validation impossible tant que le vendeur n'a pas envoyé sa boutique
 * (liste incomplète). Renvoie un message à afficher à l'admin, ou null si la validation est possible.
 */
async function approvalBlockReason(seller) {
  if (!seller || get(seller, "isvalid")) return null;
  if (!(await isFirstApproval(get(seller, "_id")))) return null; // réactivation : pas concernée
  if (onboardingStatusOf(seller) !== "preparing") return null;
  return "Le vendeur n'a pas encore envoyé sa boutique pour validation : sa liste « Pour mettre en ligne » n'est pas terminée. Vous pourrez la valider dès qu'il l'aura envoyée.";
}

module.exports = {
  approvalBlockReason,
  isFirstApproval,
  publishPreparedProducts,
  DIAL_TO_COUNTRY,
  countryFromPhone,
  isAdminBlocked,
  isPreparationAccount,
  onboardingStatusOf,
  getChecklist,
  submitForReview,
  requestChanges,
};
