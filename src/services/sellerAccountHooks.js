/**
 * Détecte TOUT changement du statut « compte actif » (isvalid) d'un vendeur, quel que soit le code qui le
 * modifie (admin, abonnement, code de réactivation, tâches automatiques…), et prévient le vendeur.
 *
 * Accroché au schéma SellerRequest : save, findOneAndUpdate / findByIdAndUpdate, updateOne, updateMany.
 * Ne charge pas les modèles au démarrage (évite une dépendance circulaire avec Models.js).
 */
const notify = (...args) => require("./sellerAccountNotify").notifySellerAccount(...args);

// Valeur de isvalid dans une mise à jour Mongoose ({ isvalid }, { $set: { isvalid } })
function isvalidIn(update) {
  if (!update) return undefined;
  if (Object.prototype.hasOwnProperty.call(update, "isvalid")) return !!update.isvalid;
  if (update.$set && Object.prototype.hasOwnProperty.call(update.$set, "isvalid")) return !!update.$set.isvalid;
  return undefined;
}
function reasonIn(update) {
  return update?.suspensionReason ?? update?.$set?.suspensionReason ?? undefined;
}

// Événement selon l'ancien et le nouvel état
function eventFor(prev, next) {
  if (prev.isvalid === next) return null;
  // Déjà validé un jour (date mémorisée, ou suspendu auparavant) : c'est une réactivation
  if (next) {
    if (prev.firstValidatedAt) return "reactivated";
    // Compte jamais validé dont l'essai attend la validation (ou vient d'être démarré par elle) :
    // c'est une acceptation, même si une tâche automatique l'avait suspendu pendant l'attente
    if (prev.trialStartsOnApproval || prev.trialStartedAt) return "approved";
    return prev.suspensionDate ? "reactivated" : "approved";
  }
  return "suspended";
}

async function fire(Model, id, event, reason) {
  if (!event) return;
  if (event === "suspended") {
    // Il était actif : on retient qu'il a déjà été validé (comptes antérieurs à ce système)
    await Model.collection.updateOne({ _id: id }, { $min: { firstValidatedAt: new Date() } }).catch(() => {});
  }
  if (event === "approved" || event === "reactivated") {
    // Essai gratuit : démarre à la première validation (sans effet s'il a déjà démarré)
    await require("./sellerTrialStart").startTrialOnFirstApproval(id).catch((e) => console.error("[trial]", e?.message));
    // Mémorise la première validation (pour distinguer « acceptée » de « réactivée ») et efface un refus
    await Model.collection.updateOne(
      { _id: id },
      { $set: { "accountReview.status": "approved", "accountReview.at": new Date() }, $min: { firstValidatedAt: new Date() } }
    ).catch(() => {});
  }
  setImmediate(() => notify(id, event, { reason }));
}

module.exports = function attachSellerAccountHooks(schema) {
  // ── Documents enregistrés avec .save() ──
  schema.pre("save", async function () {
    if (this.isNew || !this.isModified("isvalid")) return;
    const old = await this.constructor.collection.findOne({ _id: this._id }, { projection: { isvalid: 1, firstValidatedAt: 1, suspensionDate: 1, trialStartsOnApproval: 1, trialStartedAt: 1 } });
    this.$locals.accountPrev = old ? { isvalid: !!old.isvalid, firstValidatedAt: old.firstValidatedAt, suspensionDate: old.suspensionDate, trialStartsOnApproval: old.trialStartsOnApproval, trialStartedAt: old.trialStartedAt } : null;
  });
  schema.post("save", async function (doc) {
    const prev = doc.$locals?.accountPrev;
    if (!prev) return;
    doc.$locals.accountPrev = null;
    await fire(doc.constructor, doc._id, eventFor(prev, !!doc.isvalid), doc.suspensionReason);
  });

  // ── Mises à jour par requête ──
  async function before() {
    const next = isvalidIn(this.getUpdate());
    if (next === undefined) return;
    // Passe par Mongoose : le filtre est converti (ex. identifiant texte → ObjectId)
    const docs = await this.model.find(this.getFilter()).select("isvalid firstValidatedAt suspensionDate trialStartsOnApproval trialStartedAt").limit(500).lean();
    this._accountPrev = docs
      .filter((d) => !!d.isvalid !== next)
      .map((d) => ({ _id: d._id, isvalid: !!d.isvalid, firstValidatedAt: d.firstValidatedAt, suspensionDate: d.suspensionDate, trialStartsOnApproval: d.trialStartsOnApproval, trialStartedAt: d.trialStartedAt }));
    this._accountNext = next;
    this._accountReason = reasonIn(this.getUpdate());
  }
  async function after() {
    const changed = this._accountPrev;
    if (!changed?.length) return;
    this._accountPrev = null;
    for (const prev of changed) {
      // Vérifie l'état réel après la mise à jour (le filtre a pu ne rien modifier)
      const now = await this.model.collection.findOne({ _id: prev._id }, { projection: { isvalid: 1, suspensionReason: 1 } });
      if (!now || !!now.isvalid !== this._accountNext) continue;
      await fire(this.model, prev._id, eventFor(prev, !!now.isvalid), this._accountReason ?? now.suspensionReason);
    }
  }
  for (const op of ["findOneAndUpdate", "updateOne", "updateMany"]) {
    schema.pre(op, before);
    schema.post(op, after);
  }
};

module.exports.eventFor = eventFor;
module.exports.isvalidIn = isvalidIn;
