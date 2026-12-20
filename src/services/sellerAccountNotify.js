/**
 * Prévient le vendeur de chaque changement de statut de son compte :
 *   approved    – demande de boutique acceptée (première activation)
 *   reactivated – compte réactivé (abonnement renouvelé, code, décision de l'équipe)
 *   suspended   – compte suspendu (abonnement expiré, décision de l'équipe…), avec la raison
 *   rejected    – demande de boutique refusée, avec la raison
 *
 * Canaux : notification dans l'app vendeur (historique) + push, SMS si un numéro existe, e-mail si une
 * adresse existe. Chaque canal est facultatif : un échec n'empêche jamais le changement de statut.
 * Doublons évités : le même événement n'est pas renvoyé au même vendeur dans les 10 minutes.
 */
const SUPPORT_PHONE = process.env.SUPPORT_PHONE || "+227 87 72 75 01";
const SUPPORT_EMAIL = process.env.SUPPORT_EMAIL || "support@ihambaobab.com";
const DEDUPE_MS = 10 * 60 * 1000;

const SUBSCRIPTION_WORDS = /abonnement|subscription|expir|essai|trial|paiement|renouvel/i;

const clean = (s, max = 220) => String(s || "").replace(/\s+/g, " ").trim().slice(0, max);

/** Textes de chaque événement (titre, message app/e-mail, SMS court) */
function messages(event, { storeName, reason, productCount = 0, published = 0 }) {
  const shop = clean(storeName, 60) || "votre boutique";
  const why = clean(reason);
  const isSubscription = SUBSCRIPTION_WORDS.test(why);
  switch (event) {
    case "approved": {
      // Première validation : le message dépend des produits déjà ajoutés et publiés
      const welcome = `Bienvenue sur Ihambaobab ! « ${shop} » est maintenant active`;
      const sms0 = `Ihambaobab : votre boutique ${clean(shop, 30)} est validee. Bienvenue !`;
      if (published > 0) {
        const one = published === 1;
        return {
          title: "Votre boutique est validée 🎉",
          body: `${welcome} : ${one ? "votre produit est visible" : `vos ${published} produits sont visibles`} par les clients et ${one ? "peut" : "peuvent"} être commandé${one ? "" : "s"}. Votre badge « Vendeur officiel » est prêt : partagez-le sur WhatsApp et Facebook depuis « Mon badge ».`,
          sms: `${sms0} Vos produits sont visibles et peuvent etre commandes.`,
        };
      }
      if (productCount > 0) {
        return {
          title: "Votre boutique est validée 🎉",
          body: `${welcome}. ${productCount === 1 ? "Votre produit sera visible" : "Vos produits seront visibles"} par les clients dès ${productCount === 1 ? "sa" : "leur"} validation par notre équipe. Votre badge « Vendeur officiel » est prêt : partagez-le sur WhatsApp et Facebook depuis « Mon badge ».`,
          sms: `${sms0} Vos produits seront visibles des leur validation.`,
        };
      }
      return {
        title: "Votre boutique est validée 🎉",
        body: `${welcome}. Ajoutez vos premiers produits depuis l'app vendeur : dès leur publication, les clients pourront les voir et les commander. Votre badge « Vendeur officiel » est prêt : partagez-le sur WhatsApp et Facebook depuis « Mon badge ».`,
        sms: `${sms0} Ajoutez vos premiers produits dans l'app vendeur pour commencer a vendre.`,
      };
    }
    case "reactivated":
      return {
        title: "Votre boutique est réactivée",
        body: `« ${shop} » est de nouveau active : vos produits sont à nouveau visibles et vous pouvez recevoir des commandes.`,
        sms: `Ihambaobab : votre boutique ${shop} est de nouveau active. Vos produits sont visibles.`,
      };
    case "suspended":
      return isSubscription
        ? {
            title: "Boutique suspendue : abonnement",
            body: `« ${shop} » est suspendue. Raison : ${why || "abonnement expiré"}. Vos produits ne sont plus visibles. Renouvelez votre abonnement depuis l'app vendeur pour la réactiver.`,
            sms: `Ihambaobab : boutique ${clean(shop, 30)} suspendue (abonnement). Renouvelez-le dans l'app vendeur pour la reactiver. Aide : ${SUPPORT_PHONE}`,
          }
        : {
            title: "Votre boutique est suspendue",
            body: `« ${shop} » est suspendue${why ? `. Raison : ${why}` : ""}. Vos produits ne sont plus visibles. Contactez le support (${SUPPORT_PHONE} · ${SUPPORT_EMAIL}) pour en savoir plus ou la réactiver.`,
            sms: `Ihambaobab : votre boutique ${shop} est suspendue.${why ? ` Raison : ${clean(why, 80)}.` : ""} Contact : ${SUPPORT_PHONE}`,
          };
    case "changes_requested":
      return {
        title: "Quelques corrections avant la mise en ligne",
        body: `Merci pour votre demande pour « ${shop} » ! Avant de la mettre en ligne, notre équipe vous demande de corriger ceci${why ? ` : ${why}` : ""}. Ouvrez l'app vendeur, faites les corrections puis renvoyez votre boutique pour validation.`,
        sms: `Ihambaobab : corrections demandees pour ${clean(shop, 30)}.${why ? ` ${clean(why, 70)}.` : ""} Corrigez dans l'app vendeur puis renvoyez.`,
      };
    case "rejected":
      return {
        title: "Demande de boutique refusée",
        body: `Votre demande pour « ${shop} » n'a pas été acceptée${why ? `. Raison : ${why}` : ""}. Vous pouvez corriger ces points et refaire une demande, ou contacter le support (${SUPPORT_PHONE} · ${SUPPORT_EMAIL}).`,
        sms: `Ihambaobab : votre demande de boutique ${shop} est refusee.${why ? ` Raison : ${clean(why, 80)}.` : ""} Contact : ${SUPPORT_PHONE}`,
      };
    default:
      return null;
  }
}

function emailHtml(title, body) {
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  return `<!DOCTYPE html><html lang="fr"><body style="margin:0;background:#F6F8F7;font-family:Arial,sans-serif;color:#17231F">
<div style="max-width:520px;margin:24px auto;background:#fff;border-radius:14px;padding:28px">
<div style="font-size:20px;font-weight:bold"><span style="color:#30A08B">Iham</span><span style="color:#B2905F">baobab</span></div>
<h2 style="font-size:20px;margin:20px 0 10px">${esc(title)}</h2>
<p style="font-size:15px;line-height:22px;color:#3B4A45">${esc(body)}</p>
<p style="font-size:13px;color:#7A8A85;margin-top:24px">Support : ${esc(SUPPORT_PHONE)} · ${esc(SUPPORT_EMAIL)}</p>
</div></body></html>`;
}

async function sendEmail(to, title, body) {
  const user = process.env.EMAIL_USER || process.env.MAIL_USER;
  const pass = process.env.EMAIL_PASS || process.env.MAIL_PASS || process.env.EMAIL_PASSWORD;
  if (!to || !user || !pass) return false;
  const nodemailer = require("nodemailer");
  const transporter = nodemailer.createTransport({ service: "gmail", auth: { user, pass }, tls: { rejectUnauthorized: false } });
  await transporter.sendMail({ from: `"Ihambaobab" <${user}>`, to, subject: title, text: body, html: emailHtml(title, body) });
  return true;
}

/**
 * @param {string} sellerId
 * @param {"approved"|"reactivated"|"suspended"|"rejected"|"changes_requested"} event
 * @param {{reason?: string}} [opts]
 */
async function notifySellerAccount(sellerId, event, { reason } = {}) {
  try {
    const { SellerRequest } = require("../Models");
    const seller = await SellerRequest.findById(sellerId, {
      storeName: 1, name: 1, phone: 1, email: 1, expoPushTokens: 1, suspensionReason: 1, accountNotice: 1,
    }).lean();
    if (!seller) return;

    // Même événement déjà envoyé il y a moins de 10 minutes : on n'insiste pas
    const last = seller.accountNotice;
    if (last?.event === event && last?.at && Date.now() - new Date(last.at).getTime() < DEDUPE_MS) return;
    await SellerRequest.collection.updateOne(
      { _id: seller._id },
      { $set: { accountNotice: { event, at: new Date(), reason: clean(reason || seller.suspensionReason) || null } } }
    );

    // Nombre de produits du vendeur (message de bienvenue adapté s'il n'en a encore aucun)
    let productCount = 0, published = 0;
    if (event === "approved") {
      try {
        const { Produit } = require("../Models");
        const mine = { Clefournisseur: seller._id, isDeleted: { $ne: true } };
        [productCount, published] = await Promise.all([
          Produit.countDocuments(mine),
          Produit.countDocuments({ ...mine, isPublished: "Published" }),
        ]);
      } catch { /* message sans produits par défaut */ }
    }
    const msg = messages(event, { storeName: seller.storeName || seller.name, reason: reason ?? seller.suspensionReason, productCount, published });
    if (!msg) return;
    const sent = [];

    // 1) Historique dans l'app vendeur + notification push
    try {
      const { sendExpoPushToSellers } = require("../utils/expoNotifications");
      await sendExpoPushToSellers([seller._id], seller.expoPushTokens || [], {
        title: msg.title, body: msg.body, data: { type: `account_${event}`, reason: clean(reason) || null },
      });
      sent.push("app");
    } catch (e) { console.error("⚠️ Statut vendeur (push) :", e.message); }

    // 2) SMS
    if (seller.phone) {
      try {
        await require("./lafricaMobileSmsService").sendSms({ to: seller.phone, text: msg.sms.length > 160 ? msg.sms.slice(0, 157) + "..." : msg.sms });
        sent.push("sms");
      } catch (e) { console.error("⚠️ Statut vendeur (SMS) :", e.message); }
    }

    // 3) E-mail
    if (seller.email) {
      try { if (await sendEmail(seller.email, msg.title, msg.body)) sent.push("email"); }
      catch (e) { console.error("⚠️ Statut vendeur (e-mail) :", e.message); }
    }
    console.log(`📣 Compte vendeur ${seller._id} : ${event} → ${sent.join(", ") || "aucun canal"}`);
  } catch (e) {
    console.error("⚠️ Notification statut vendeur :", e.message);
  }
}

module.exports = { notifySellerAccount, messages };
