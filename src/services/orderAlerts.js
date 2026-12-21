/**
 * Alertes « nouvelle commande » par e-mail et SMS (en plus du push et du temps réel déjà envoyés aux vendeurs).
 *
 *  - Équipe : un e-mail par commande confirmée (paiement à la livraison dès la création, paiement en ligne
 *    dès qu'iPay confirme). Commande « à confirmer par appel » signalée dans l'objet.
 *    Destinataires : ADMIN_NOTIFY_EMAIL (plusieurs adresses séparées par des virgules), sinon EMAIL_USER.
 *    Désactivable : ADMIN_ORDER_EMAIL=off
 *  - Vendeur : un e-mail s'il a une adresse (gratuit).
 *  - Vendeur : un SMS UNIQUEMENT s'il n'a pas l'app (aucun appareil enregistré pour le push), car c'est
 *    alors le seul moyen sûr de le prévenir. Les SMS coûtent : SELLER_ORDER_SMS=off pour les couper.
 *  - Relance : commande non prise en charge par un vendeur 30 min après l'alerte → un e-mail récapitulatif
 *    à l'équipe (une seule fois par commande). Aucun SMS.
 *
 * Ne bloque jamais une commande : toute erreur est seulement journalisée.
 */
const nodemailer = require("nodemailer");

const ADMIN_URL = (process.env.ADMIN_URL || "https://admin.ihambaobab.com").replace(/\/+$/, "");
const SELLER_PORTAL_URL = (process.env.SELLER_PORTAL_URL || "").replace(/\/+$/, "");
const UNHANDLED_AFTER_MIN = 30;

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fcfa = (n) => `${Math.round(Number(n) || 0).toLocaleString("fr-FR")} F`;
const isEmail = (e) => /^\S+@\S+\.\S+$/.test(String(e || ""));

let transport = null;
function mailer() {
  const user = process.env.EMAIL_USER || process.env.MAIL_USER;
  const pass = process.env.EMAIL_PASS || process.env.MAIL_PASS || process.env.EMAIL_PASSWORD;
  if (!user || !pass) return null;
  if (!transport) {
    transport = nodemailer.createTransport({ service: "gmail", auth: { user, pass }, tls: { rejectUnauthorized: false } });
  }
  return { transport, from: `"Ihambaobab" <${user}>`, user };
}

function adminRecipients(m) {
  const list = String(process.env.ADMIN_NOTIFY_EMAIL || m.user || "")
    .split(",")
    .map((e) => e.trim())
    .filter(isEmail);
  return [...new Set(list)];
}

async function send(to, subject, html) {
  const m = mailer();
  if (!m || !to || (Array.isArray(to) && !to.length)) return;
  await m.transport.sendMail({ from: m.from, to, subject, html });
}

const paymentLabel = (c) =>
  c.statusPayment === "payé par téléphone" ? "Paiement assisté par téléphone"
    : c.paymentDetails?.paymentDate || c.statusPayment === "payé" ? "Payé en ligne"
      : "Paiement à la livraison";

const wrap = (title, inner) => `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px">
<h2 style="color:#30A08B;margin:0 0 12px">${title}</h2>${inner}
<p style="color:#999;font-size:12px;margin-top:24px">Ihambaobab — alerte automatique</p></div>`;
const btn = (href, label) =>
  `<p style="margin-top:20px"><a href="${esc(href)}" style="background:#30A08B;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">${esc(label)}</a></p>`;
const rows = (pairs) =>
  `<table style="font-size:14px;line-height:1.7">${pairs
    .filter(([, v]) => v)
    .map(([k, v]) => `<tr><td style="color:#777;padding-right:12px;vertical-align:top">${esc(k)}</td><td>${v}</td></tr>`)
    .join("")}</table>`;

/** E-mail équipe pour une nouvelle commande */
async function emailAdmins(order, stores) {
  if (String(process.env.ADMIN_ORDER_EMAIL || "").toLowerCase() === "off") return;
  const m = mailer();
  if (!m) return;
  const ld = order.livraisonDetails || {};
  const toCall = order.phoneConfirmation === "pending";
  const articles = (order.nbrProduits || []).reduce((n, l) => n + (Number(l.quantite) || 1), 0);
  const subject = `${toCall ? "📞 À confirmer par appel — " : "🛍️ "}Commande ${order.reference} · ${fcfa(order.prixTotal ?? order.prix)}`;
  const html = wrap(
    toCall ? "Nouvelle commande à confirmer par appel" : "Nouvelle commande",
    `${toCall ? `<p style="background:#FFF7ED;color:#9A3412;padding:10px;border-radius:8px">Le code SMS n'est pas arrivé chez le client : appelez-le pour confirmer avant la préparation.</p>` : ""}
${rows([
  ["Référence", `<b>${esc(order.reference)}</b>`],
  ["Montant", `<b>${esc(fcfa(order.prixTotal ?? order.prix))}</b> (${articles} article${articles > 1 ? "s" : ""})`],
  ["Paiement", esc(paymentLabel(order))],
  ["Boutique(s)", stores.map((s) => `${esc(s.storeName)} — ${esc(fcfa(s.amount))}${s.hasApp ? "" : " <span style=\"color:#B17236\">(sans l'app : prévenue par SMS)</span>"}`).join("<br>")],
  ["Client", `${esc(ld.customerName || "")}${order.isGuestOrder ? " (sans compte)" : ""}`],
  ["Téléphone", esc(ld.numero || "")],
  ["Livraison", esc([ld.quartier, ld.region].filter(Boolean).join(", "))],
])}
${btn(`${ADMIN_URL}/Admin/AodersDet/${order._id}`, "Voir la commande")}`
  );
  await send(adminRecipients(m), subject, html);
}

/** E-mail au vendeur (s'il a une adresse) */
async function emailSeller(order, seller, g) {
  if (!isEmail(seller.email)) return;
  const articleLabel = g.articles > 1 ? `${g.articles} articles` : "1 article";
  const html = wrap(
    "Vous avez une nouvelle commande 🎉",
    `<p>Bonjour ${esc(seller.name || seller.storeName || "")},</p>
<p>Une commande vient d'arriver pour <b>${esc(seller.storeName || "votre boutique")}</b>.</p>
${rows([
  ["Référence", `<b>${esc(order.reference)}</b>`],
  ["Vos articles", `${esc(articleLabel)} — <b>${esc(fcfa(g.amount))}</b>`],
  ["Paiement", esc(paymentLabel(order))],
])}
<p>Validez vos articles au plus vite pour que la commande parte en livraison.</p>
${SELLER_PORTAL_URL ? btn(SELLER_PORTAL_URL, "Ouvrir mon espace vendeur") : "<p>Ouvrez l'app <b>Ihambaobab Pro</b> ou votre espace vendeur.</p>"}`
  );
  await send(seller.email, `🛍️ Nouvelle commande ${order.reference} — ${articleLabel}`, html);
}

/** SMS au vendeur sans l'app (seul moyen sûr de le prévenir) */
async function smsSellerWithoutApp(order, seller, g) {
  if (String(process.env.SELLER_ORDER_SMS || "").toLowerCase() === "off") return;
  if ((seller.expoPushTokens || []).length) return; // l'app le prévient déjà gratuitement
  const to = String(seller.phone || "").replace(/\s+/g, "");
  if (!to) return;
  const sms = require("./lafricaMobileSmsService");
  // Espaces ordinaires uniquement : l'espace fine de toLocaleString sort de l'alphabet SMS standard
  // et ferait facturer 2 SMS au lieu d'1 (limite de 70 caractères au lieu de 160)
  const montant = fcfa(g.amount).replace(/\s/g, " ");
  const text = `Ihambaobab: nouvelle commande ${order.reference}, ${g.articles} article(s), ${montant}. Validez-la dans votre espace vendeur.`.slice(0, 160);
  await sms.sendSms({ to, text });
}

/**
 * Appelé une fois par commande, après le push aux vendeurs.
 * @param order  commande (lean)
 * @param bySeller Map sellerId → { articles, amount }
 * @param sellers  vendeurs (lean) : storeName name email phone expoPushTokens
 */
function onNewOrder(order, bySeller, sellers) {
  setImmediate(async () => {
    const byId = new Map(sellers.map((s) => [String(s._id), s]));
    const stores = [];
    for (const [sid, g] of bySeller) {
      const seller = byId.get(sid);
      if (!seller) continue;
      stores.push({ storeName: seller.storeName || "Boutique", amount: g.amount, hasApp: (seller.expoPushTokens || []).length > 0 });
      emailSeller(order, seller, g).catch((e) => console.error("[order-alert email vendeur]", e?.message));
      smsSellerWithoutApp(order, seller, g).catch((e) => console.error("[order-alert sms vendeur]", e?.message));
    }
    emailAdmins(order, stores).catch((e) => console.error("[order-alert email équipe]", e?.message));
  });
}

/**
 * Relance : commandes dont au moins un article n'est pas validé par son vendeur
 * 30 min après l'alerte (et depuis moins de 24 h) → un seul e-mail récapitulatif à l'équipe.
 */
async function alertUnhandledOrders() {
  const { Commande, Produit, SellerRequest } = require("../Models");
  const now = Date.now();
  const filter = {
    sellerNotifiedAt: { $lte: new Date(now - UNHANDLED_AFTER_MIN * 60000), $gte: new Date(now - 24 * 3600000) },
    unhandledAlertAt: null,
    etatTraitement: "traitement",
    isDemo: { $ne: true },
    "nbrProduits.isValideSeller": false,
  };
  const orders = await Commande.find(filter, { reference: 1, nbrProduits: 1, prixTotal: 1, prix: 1, sellerNotifiedAt: 1 }).limit(50).lean();
  if (!orders.length) return 0;

  // Réservation : une commande n'est relancée qu'une fois, même avec plusieurs serveurs
  const claimed = [];
  for (const o of orders) {
    const r = await Commande.updateOne({ _id: o._id, unhandledAlertAt: null }, { $set: { unhandledAlertAt: new Date() } });
    if (r.modifiedCount) claimed.push(o);
  }
  if (!claimed.length) return 0;

  const pendingIds = claimed.flatMap((o) => o.nbrProduits.filter((l) => !l.isValideSeller).map((l) => l.produit));
  const produits = await Produit.find({ _id: { $in: pendingIds } }, { Clefournisseur: 1 }).lean();
  const sellerOf = new Map(produits.map((p) => [String(p._id), String(p.Clefournisseur || "")]));
  const sellers = await SellerRequest.find({ _id: { $in: [...new Set(produits.map((p) => p.Clefournisseur).filter(Boolean))] } }, { storeName: 1, phone: 1 }).lean();
  const sellerById = new Map(sellers.map((s) => [String(s._id), s]));

  const items = claimed.map((o) => {
    const late = [...new Set(o.nbrProduits.filter((l) => !l.isValideSeller).map((l) => sellerOf.get(String(l.produit))).filter(Boolean))]
      .map((sid) => sellerById.get(sid))
      .filter(Boolean);
    const minutes = Math.round((now - new Date(o.sellerNotifiedAt).getTime()) / 60000);
    return `<li style="margin-bottom:8px"><a href="${esc(`${ADMIN_URL}/Admin/AodersDet/${o._id}`)}"><b>${esc(o.reference)}</b></a> · ${esc(fcfa(o.prixTotal ?? o.prix))} · il y a ${minutes} min<br>
<span style="color:#555">En attente de : ${late.map((s) => `${esc(s.storeName)}${s.phone ? ` (${esc(s.phone)})` : ""}`).join(", ") || "vendeur inconnu"}</span></li>`;
  });

  const m = mailer();
  if (m) {
    await send(
      adminRecipients(m),
      `⚠️ ${claimed.length} commande${claimed.length > 1 ? "s" : ""} non prise${claimed.length > 1 ? "s" : ""} en charge par le vendeur`,
      wrap("Commandes en attente du vendeur", `<p>Ces commandes n'ont pas été validées par leur boutique ${UNHANDLED_AFTER_MIN} minutes après l'alerte. Un appel au vendeur peut éviter une commande perdue.</p><ul style="padding-left:18px">${items.join("")}</ul>`)
    );
  }
  return claimed.length;
}

module.exports = { onNewOrder, alertUnhandledOrders };
