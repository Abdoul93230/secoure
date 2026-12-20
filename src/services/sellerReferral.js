/**
 * Parrainage entre vendeurs.
 * - Chaque boutique a un code (ex. AICHA27), imprimé sur son badge et présent dans le lien partagé (?sref=).
 * - Une boutique inscrite avec ce code est reliée à son parrain (referredBySeller).
 * - Le compteur ne prend en compte que les boutiques filleules validées par l'équipe.
 */
const crypto = require("crypto");

const SITE_URL = () => (process.env.SITE_URL || "https://ihambaobab.com").replace(/\/+$/, "");
const PLAY_STORE_ID = "com.ihambaobab.seller";

// Jour AAAA-MM-JJ à l'heure de Niamey (UTC+1), comme /api/events
const niameyDay = () => new Date(Date.now() + 3600e3).toISOString().slice(0, 10);

const normalizeCode = (v) => String(v || "").trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);

const lettersOf = (name) => String(name || "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toUpperCase().replace(/[^A-Z]/g, "");

function candidateCode(storeName) {
  const base = (lettersOf(storeName).slice(0, 5) || "IHAM").padEnd(3, "X");
  const digits = String(crypto.randomInt(10, 1000));
  return `${base}${digits}`;
}

/** Code de la boutique, créé au premier besoin */
async function ensureRefCode(sellerOrId) {
  const { SellerRequest } = require("../Models");
  const seller = sellerOrId && sellerOrId._id
    ? sellerOrId
    : await SellerRequest.findById(sellerOrId).select("storeName sellerRefCode").lean();
  if (!seller) return null;
  if (seller.sellerRefCode) return seller.sellerRefCode;

  for (let i = 0; i < 8; i++) {
    const code = candidateCode(seller.storeName);
    const taken = await SellerRequest.exists({ sellerRefCode: code });
    if (taken) continue;
    try {
      const r = await SellerRequest.updateOne(
        { _id: seller._id, $or: [{ sellerRefCode: { $exists: false } }, { sellerRefCode: null }, { sellerRefCode: "" }] },
        { $set: { sellerRefCode: code } }
      );
      if (r.modifiedCount) return code;
      // Créé entre-temps par une autre requête
      const fresh = await SellerRequest.findById(seller._id).select("sellerRefCode").lean();
      if (fresh?.sellerRefCode) return fresh.sellerRefCode;
    } catch (e) {
      if (e?.code !== 11000) throw e; // collision : on retente
    }
  }
  return null;
}

/**
 * À l'inscription : relie la nouvelle boutique à son parrain.
 * Silencieux si le code est absent, inconnu ou celui de la boutique elle-même.
 */
async function attachReferrer(newSellerId, rawCode) {
  const code = normalizeCode(rawCode);
  if (!code || !newSellerId) return null;
  const { SellerRequest } = require("../Models");
  const parrain = await SellerRequest.findOne({ sellerRefCode: code }).select("_id").lean();
  if (!parrain || String(parrain._id) === String(newSellerId)) return null;
  await SellerRequest.updateOne(
    { _id: newSellerId, referredBySeller: { $exists: false } },
    { $set: { referredBySeller: parrain._id, referredByCode: code, referredAt: new Date() } }
  );
  try {
    const { AppEvent } = require("../models/AppEvent");
    await AppEvent.create({
      name: "seller_signup", visitorKey: String(newSellerId), userId: String(newSellerId),
      platform: "web", source: "parrainage_vendeur", day: niameyDay(),
    });
  } catch { /* la mesure ne doit jamais bloquer l'inscription */ }
  return parrain._id;
}

/** Une filleule compte quand elle a été validée au moins une fois */
const countedFilter = (parrainId) => ({
  referredBySeller: parrainId,
  $or: [{ isvalid: true }, { trialStartedAt: { $exists: true, $ne: null } }],
});

async function referralStats(sellerId) {
  const { SellerRequest } = require("../Models");
  const mongoose = require("mongoose");
  const id = new mongoose.Types.ObjectId(String(sellerId));
  const [validated, total] = await Promise.all([
    SellerRequest.countDocuments(countedFilter(id)),
    SellerRequest.countDocuments({ referredBySeller: id }),
  ]);
  return { validated, pending: Math.max(0, total - validated), total };
}

async function listReferred(sellerId, limit = 50) {
  const { SellerRequest } = require("../Models");
  const rows = await SellerRequest.find({ referredBySeller: sellerId })
    .select("storeName isvalid trialStartedAt referredAt createdAt")
    .sort({ referredAt: -1, createdAt: -1 }).limit(limit).lean();
  return rows.map((r) => ({
    id: r._id,
    storeName: r.storeName,
    validated: !!(r.isvalid || r.trialStartedAt),
    at: r.referredAt || r.createdAt,
  }));
}

const storeUrl = (storeName, code) =>
  `${SITE_URL()}/boutique/${encodeURIComponent(storeName || "")}${code ? `?sref=${encodeURIComponent(code)}` : ""}`;

const playStoreUrl = (code) =>
  `https://play.google.com/store/apps/details?id=${PLAY_STORE_ID}${code ? `&referrer=${encodeURIComponent(`sref=${code}`)}` : ""}`;

module.exports = {
  niameyDay, normalizeCode, ensureRefCode, attachReferrer, referralStats, listReferred, storeUrl, playStoreUrl, countedFilter,
};
