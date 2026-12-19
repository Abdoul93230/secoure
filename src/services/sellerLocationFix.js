/**
 * Convention commune (inscription web, paramètres, admin, origine des produits) :
 *   region = pays, city = région / ville.
 * L'app vendeur enregistrait l'inverse (city = pays, region = région) jusqu'au 2026-12-19.
 * On remet ces fiches dans le bon sens : uniquement quand `city` est un nom de pays
 * et que `region` n'en est pas un. Idempotent.
 */
const COUNTRIES = [
  "Niger", "Bénin", "Burkina Faso", "Mali", "Sénégal", "Côte d'Ivoire", "Togo", "Guinée",
  "Cameroun", "Mauritanie", "Ghana", "Nigeria", "France", "Maroc", "Algérie", "États-Unis",
];

async function fixSwappedSellerLocations() {
  const { SellerRequest } = require("../Models");
  const docs = await SellerRequest.collection
    .find({ city: { $in: COUNTRIES }, region: { $nin: COUNTRIES } }, { projection: { city: 1, region: 1 } })
    .limit(5000)
    .toArray();
  for (const d of docs) {
    await SellerRequest.collection.updateOne(
      { _id: d._id, city: d.city },
      { $set: { region: d.city, city: d.region || "" } }
    );
  }
  if (docs.length) console.log(`📍 ${docs.length} fiche(s) vendeur : pays et région remis dans le bon champ`);
  return docs.length;
}

module.exports = { fixSwappedSellerLocations, COUNTRIES };
