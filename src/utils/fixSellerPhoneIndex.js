/**
 * Remplace l'ancien index unique `phone_1` des vendeurs par un index unique partiel :
 * le téléphone n'est unique que s'il est renseigné.
 *
 * Pourquoi : avec l'inscription par e-mail, un vendeur peut n'avoir aucun téléphone (phone = null).
 * L'ancien index unique comptait tous ces « null » comme la même valeur : dès qu'un vendeur sans
 * téléphone existait, le suivant était refusé (E11000 duplicate key phone: null).
 *
 * Idempotent, exécuté au démarrage. Ordre sûr : le nouvel index est créé AVANT de supprimer
 * l'ancien ; si de vrais doublons de téléphone empêchent sa création, rien n'est modifié.
 */
const NEW_INDEX = "phone_unique_si_renseigne";

async function fixSellerPhoneIndex(SellerRequest) {
  const coll = SellerRequest.collection;
  try {
    const indexes = await coll.indexes();
    const legacy = indexes.find((i) => i.name === "phone_1" && !i.partialFilterExpression);
    if (!indexes.some((i) => i.name === NEW_INDEX)) {
      await coll.createIndex(
        { phone: 1 },
        { unique: true, name: NEW_INDEX, partialFilterExpression: { phone: { $gt: "" } } }
      );
      console.log(`✅ Vendeurs : index « ${NEW_INDEX} » créé`);
    }
    if (legacy) {
      await coll.dropIndex("phone_1");
      console.log("✅ Vendeurs : ancien index phone_1 supprimé (inscription sans téléphone possible)");
    }
  } catch (err) {
    // Ex. deux vendeurs avec le même téléphone : l'ancien index est conservé, à corriger à la main
    console.error("⚠️ Vendeurs : index téléphone non migré —", err.message);
  }
}

module.exports = fixSellerPhoneIndex;
