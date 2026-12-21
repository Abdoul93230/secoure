/**
 * Prévient l'équipe à chaque nouvelle demande d'ouverture de boutique.
 *  - E-mail à ADMIN_NOTIFY_EMAIL (sinon à l'adresse d'envoi de la plateforme)
 *  - SMS à ADMIN_NOTIFY_PHONE (facultatif, plusieurs numéros séparés par des virgules)
 * Ne bloque jamais l'inscription : toute erreur est seulement journalisée.
 */
const nodemailer = require("nodemailer");

const ADMIN_URL = process.env.ADMIN_URL || "https://admin.ihambaobab.com";

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

async function sendEmail(seller) {
  const user = process.env.EMAIL_USER || process.env.MAIL_USER;
  const pass = process.env.EMAIL_PASS || process.env.MAIL_PASS || process.env.EMAIL_PASSWORD;
  const to = process.env.ADMIN_NOTIFY_EMAIL || user;
  if (!user || !pass || !to) return;
  const shop = seller.storeName || "Nouvelle boutique";
  const who = [seller.userName2, seller.name].filter(Boolean).join(" ");
  const where = [seller.city, seller.region].filter(Boolean).join(", ");
  const link = `${ADMIN_URL}/Admin/SellerDet/${seller._id}`;
  await nodemailer
    .createTransport({ service: "gmail", auth: { user, pass }, tls: { rejectUnauthorized: false } })
    .sendMail({
      from: `"Ihambaobab" <${user}>`,
      to,
      subject: `🆕 Nouvelle demande de boutique : ${shop}`,
      html: `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;padding:24px">
<h2 style="color:#30A08B;margin:0 0 12px">Nouvelle demande de boutique</h2>
<p><b>${esc(shop)}</b> attend une validation.</p>
<table style="font-size:14px;line-height:1.7">
<tr><td style="color:#777;padding-right:12px">Gérant</td><td>${esc(who)}</td></tr>
<tr><td style="color:#777;padding-right:12px">Contact</td><td>${esc(seller.phone || "")} ${esc(seller.email || "")}</td></tr>
<tr><td style="color:#777;padding-right:12px">Catégorie</td><td>${esc(seller.category || "")}</td></tr>
<tr><td style="color:#777;padding-right:12px">Localisation</td><td>${esc(where)}</td></tr>
<tr><td style="color:#777;padding-right:12px">Pièce d'identité</td><td>${seller.ownerIdentity ? "fournie" : "absente"}</td></tr>
</table>
<p style="margin-top:20px"><a href="${esc(link)}" style="background:#30A08B;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">Examiner la demande</a></p>
<p style="color:#999;font-size:12px">L'essai gratuit du vendeur démarrera le jour de la validation.</p>
</div>`,
    });
}

async function sendSms(seller) {
  const phones = String(process.env.ADMIN_NOTIFY_PHONE || "")
    .split(",")
    .map((p) => p.replace(/\s+/g, ""))
    .filter(Boolean);
  if (!phones.length) return;
  const sms = require("./lafricaMobileSmsService");
  // Guillemets droits : « » sortent de l'alphabet SMS standard et feraient facturer 2 à 3 SMS au lieu d'1
  const text = `Ihambaobab: nouvelle boutique "${seller.storeName || ""}" (${seller.phone || seller.email || ""}) a valider dans l'admin.`.slice(0, 160);
  for (const to of phones) await sms.sendSms({ to, text }).catch((e) => console.error("[signup-alert sms]", e?.message));
}

function notifyAdminsNewSeller(seller) {
  if (!seller) return;
  setImmediate(() => {
    sendEmail(seller).catch((e) => console.error("[signup-alert email]", e?.message));
    sendSms(seller).catch((e) => console.error("[signup-alert sms]", e?.message));
  });
}

module.exports = { notifyAdminsNewSeller };
