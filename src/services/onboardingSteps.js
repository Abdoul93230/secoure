/**
 * Mini-formulaires de la liste « Pour mettre votre boutique en ligne » (app vendeur et portail web).
 * Une route par étape, avec une validation simple et des messages clairs.
 * Les listes de choix sont servies ici : l'app et le web affichent exactement les mêmes.
 */
const fs = require("fs");

const CATEGORIES = [
  { value: "mode", label: "Mode & vêtements", icon: "shirt-outline", emoji: "👗" },
  { value: "beaute", label: "Beauté & soins", icon: "sparkles-outline", emoji: "💄" },
  { value: "alimentation", label: "Alimentation", icon: "basket-outline", emoji: "🛒" },
  { value: "electronique", label: "Électronique", icon: "phone-portrait-outline", emoji: "📱" },
  { value: "maison", label: "Maison & jardin", icon: "home-outline", emoji: "🏠" },
  { value: "bijoux", label: "Bijoux & accessoires", icon: "diamond-outline", emoji: "💍" },
  { value: "artisanat", label: "Artisanat", icon: "color-palette-outline", emoji: "🎨" },
  { value: "sports", label: "Sports & loisirs", icon: "football-outline", emoji: "⚽" },
  { value: "livres", label: "Livres & médias", icon: "book-outline", emoji: "📚" },
  { value: "services", label: "Services", icon: "construct-outline", emoji: "🛠️" },
];

const STORE_TYPES = [
  { value: "physique", label: "Boutique physique", desc: "Les clients viennent dans votre boutique", icon: "storefront-outline", emoji: "🏪" },
  { value: "enligne", label: "En ligne uniquement", desc: "Vous vendez sans boutique physique", icon: "globe-outline", emoji: "🌐" },
  { value: "hybride", label: "Les deux", desc: "Boutique physique et vente en ligne", icon: "swap-horizontal-outline", emoji: "🔄" },
];

const COUNTRIES = [
  { name: "Niger", flag: "🇳🇪", regions: ["Agadez", "Diffa", "Dosso", "Maradi", "Niamey", "Tahoua", "Tillabéri", "Zinder"] },
  { name: "Bénin", flag: "🇧🇯", regions: ["Alibori", "Atacora", "Atlantique", "Borgou", "Collines", "Couffo", "Donga", "Littoral (Cotonou)", "Mono", "Ouémé", "Plateau", "Zou"] },
  { name: "Burkina Faso", flag: "🇧🇫", regions: ["Boucle du Mouhoun", "Cascades", "Centre (Ouagadougou)", "Centre-Est", "Centre-Nord", "Centre-Ouest", "Centre-Sud", "Est", "Hauts-Bassins (Bobo-Dioulasso)", "Nord", "Plateau Central", "Sahel", "Sud-Ouest"] },
  { name: "Mali", flag: "🇲🇱", regions: ["Bamako", "Gao", "Kayes", "Kidal", "Koulikoro", "Mopti", "Ségou", "Sikasso"] },
  { name: "Sénégal", flag: "🇸🇳", regions: ["Dakar", "Diourbel", "Fatick", "Kaolack", "Kolda", "Louga", "Matam", "Saint-Louis", "Thiès", "Ziguinchor"] },
  { name: "Côte d'Ivoire", flag: "🇨🇮", regions: ["Abidjan", "Bas-Sassandra", "Comoé", "Lagunes", "Montagnes", "Savanes", "Yamoussoukro"] },
  { name: "Togo", flag: "🇹🇬", regions: ["Centrale", "Kara", "Maritime", "Plateaux", "Savanes"] },
  { name: "Guinée", flag: "🇬🇳", regions: ["Boké", "Conakry", "Faranah", "Kankan", "Kindia", "Labé", "Mamou", "Nzérékoré"] },
  { name: "Cameroun", flag: "🇨🇲", regions: ["Adamaoua", "Centre (Yaoundé)", "Est", "Extrême-Nord", "Littoral (Douala)", "Nord", "Ouest", "Sud"] },
  { name: "Mauritanie", flag: "🇲🇷", regions: ["Adrar", "Brakna", "Dakhlet Nouadhibou", "Gorgol", "Hodh Ech Chargui", "Nouakchott Nord", "Trarza"] },
  { name: "Ghana", flag: "🇬🇭", regions: ["Ashanti", "Central", "Eastern", "Greater Accra", "Northern", "Upper East", "Upper West", "Volta", "Western"] },
  { name: "Nigeria", flag: "🇳🇬", regions: ["Abuja (FCT)", "Kano", "Lagos", "Ogun", "Oyo", "Rivers"] },
  { name: "France", flag: "🇫🇷", regions: [] },
  { name: "Maroc", flag: "🇲🇦", regions: [] },
  { name: "Algérie", flag: "🇩🇿", regions: [] },
  { name: "États-Unis", flag: "🇺🇸", regions: [] },
];

const OPTIONS = { categories: CATEGORIES, storeTypes: STORE_TYPES, countries: COUNTRIES };

const clean = (v, max = 60) => String(v ?? "").trim().replace(/\s+/g, " ").slice(0, max);
const capitalize = (s) => s.replace(/(^|[\s'-])(\p{L})/gu, (m, sep, ch) => sep + ch.toUpperCase());

/** Valeurs actuelles, pour préremplir les mini-formulaires */
function valuesOf(seller) {
  return {
    name: seller.name || "",
    userName2: seller.userName2 || "",
    category: seller.category || "",
    storeType: seller.storeType || "",
    region: seller.region || "",
    city: seller.city || "",
    hasDocument: !!seller.ownerIdentity,
    documentIsPdf: /\.pdf($|\?)/i.test(String(seller.ownerIdentity || "")),
    logo: seller.logo || "",
    storeName: seller.storeName || "",
  };
}

async function stateOf(sellerId) {
  const { SellerRequest } = require("../Models");
  const seller = await SellerRequest.findById(sellerId).lean();
  if (!seller) return null;
  const checklist = await require("./sellerOnboarding").getChecklist(seller);
  return { ...checklist, values: valuesOf(seller), options: OPTIONS };
}

const fail = (message, field) => ({ ok: false, status: 400, message, field });

/** Vérifie et prépare la mise à jour d'une étape texte */
function buildUpdate(step, body = {}) {
  if (step === "identity") {
    const name = capitalize(clean(body.name, 50));
    const userName2 = capitalize(clean(body.userName2, 50));
    if (name.length < 2) return fail("Indiquez votre nom (2 lettres minimum).", "name");
    if (userName2.length < 2) return fail("Indiquez votre prénom (2 lettres minimum).", "userName2");
    if (!/\p{L}/u.test(name) || !/\p{L}/u.test(userName2)) return fail("Le nom et le prénom doivent contenir des lettres.");
    return { ok: true, set: { name, userName2 } };
  }
  if (step === "activity") {
    const category = clean(body.category, 30);
    const storeType = clean(body.storeType, 30);
    if (!CATEGORIES.some((c) => c.value === category)) return fail("Choisissez une catégorie.", "category");
    if (!STORE_TYPES.some((t) => t.value === storeType)) return fail("Choisissez le type de boutique.", "storeType");
    return { ok: true, set: { category, storeType } };
  }
  if (step === "location") {
    const region = clean(body.region, 40); // convention : region = pays
    const city = clean(body.city, 60); // city = région / ville
    const country = COUNTRIES.find((c) => c.name === region);
    if (!country) return fail("Choisissez votre pays.", "region");
    if (city.length < 2) return fail("Indiquez votre région ou votre ville.", "city");
    if (country.regions.length && !country.regions.includes(city)) return fail("Choisissez une région dans la liste.", "city");
    return { ok: true, set: { region, city } };
  }
  return fail("Étape inconnue.");
}

async function saveStep(sellerId, step, body) {
  const { SellerRequest } = require("../Models");
  const seller = await SellerRequest.findById(sellerId).select("isvalid").lean();
  if (!seller) return { ok: false, status: 404, message: "Boutique introuvable." };
  if (seller.isvalid) return { ok: false, status: 409, message: "Votre boutique est en ligne : modifiez ces informations dans « Paramètres du compte »." };
  const r = buildUpdate(step, body);
  if (!r.ok) return r;
  await SellerRequest.updateOne({ _id: sellerId }, { $set: r.set });
  return { ok: true, data: await stateOf(sellerId) };
}

const unlink = (f) => { try { if (f?.path) fs.unlinkSync(f.path); } catch { /* déjà supprimé */ } };

/** Pièce d'identité (image ou PDF) ou logo (image) */
async function saveFile(sellerId, kind, file) {
  const { SellerRequest } = require("../Models");
  const cloudinary = require("../cloudinary");
  if (!file) return fail(kind === "document" ? "Ajoutez une photo de votre pièce d'identité." : "Ajoutez une image.");
  const isDoc = kind === "document";
  const allowed = isDoc ? ["image/jpeg", "image/png", "image/webp", "application/pdf"] : ["image/jpeg", "image/png", "image/webp"];
  const max = (isDoc ? 8 : 5) * 1024 * 1024;
  if (!allowed.includes(file.mimetype)) { unlink(file); return fail(isDoc ? "Format accepté : photo (JPG, PNG) ou PDF." : "Format accepté : JPG ou PNG."); }
  if (file.size > max) { unlink(file); return fail(`Fichier trop lourd (${isDoc ? 8 : 5} Mo maximum).`); }

  const seller = await SellerRequest.findById(sellerId).select("isvalid ownerIdentity logo").lean();
  if (!seller) { unlink(file); return { ok: false, status: 404, message: "Boutique introuvable." }; }
  if (seller.isvalid && isDoc) { unlink(file); return { ok: false, status: 409, message: "Votre boutique est en ligne : la pièce d'identité se modifie avec l'équipe." }; }

  let url;
  try {
    const up = await cloudinary.uploader.upload(file.path, isDoc
      ? { folder: "seller-documents", resource_type: "auto" }
      : { folder: "seller-logos" });
    url = up.secure_url;
  } catch (e) {
    unlink(file);
    return { ok: false, status: 502, message: "Envoi du fichier impossible. Réessayez." };
  }
  unlink(file);
  await SellerRequest.updateOne({ _id: sellerId }, { $set: isDoc ? { ownerIdentity: url } : { logo: url } });
  return { ok: true, data: await stateOf(sellerId) };
}

module.exports = { OPTIONS, stateOf, saveStep, saveFile, buildUpdate, valuesOf };
