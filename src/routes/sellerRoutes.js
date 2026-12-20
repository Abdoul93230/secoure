const express = require('express');
const router = express.Router();
const rateLimit = require('express-rate-limit');
const sellerController = require('../storeController');
const {createSellerWithSubscription, createSellerQuick, loginWithSubscriptionCheck} = require('../controllers/enhancedSellerController');
const middelware = require('../auth/middelware');
const { sellerOrAdmin } = require('../auth/ownership');

// SÉCURITÉ : toute modification d'une boutique exige son jeton (ou celui d'un admin)
const ownStore = (pick) => sellerOrAdmin(pick);
const ownStoreOrAgent = (pick) => sellerOrAdmin(pick, { allowAgent: true });

const sellerAuthLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { success: false, message: "Trop de tentatives de connexion. Veuillez réessayer dans 15 minutes." },
});

// Seller CRUD
router.post('/createSeller', 
  middelware.uploadsecond.fields([
    { name: 'ownerIdentity', maxCount: 1 },
    { name: 'logo', maxCount: 1 },
  ]),
createSellerWithSubscription
);

// Inscription simplifiée : identifiant vérifié + nom de boutique + mot de passe, le reste dans l'app
const quickSignupLimiter = rateLimit({ windowMs: 60 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false,
  message: { success: false, message: "Trop de créations de compte. Réessayez dans une heure." } });
router.post('/createSellerQuick', quickSignupLimiter, createSellerQuick);

// Liste « Pour mettre votre boutique en ligne » et envoi pour validation
router.get('/seller/onboarding/:id', ownStore((req) => req.params.id), async (req, res) => {
  try {
    const { SellerRequest } = require('../Models');
    const seller = await SellerRequest.findById(req.params.id).lean();
    if (!seller) return res.status(404).json({ success: false, message: 'Boutique introuvable.' });
    res.json({ success: true, data: await require('../services/onboardingSteps').stateOf(seller._id) });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});
// Mini-formulaires de la liste : identité, activité, localisation, pièce d'identité, logo
const sendStep = (res, r) => (r.ok
  ? res.json({ success: true, data: r.data })
  : res.status(r.status || 400).json({ success: false, message: r.message, field: r.field }));

router.post('/seller/onboarding/:id/step/:step', ownStore((req) => req.params.id), express.json(), async (req, res) => {
  try {
    sendStep(res, await require('../services/onboardingSteps').saveStep(req.params.id, req.params.step, req.body));
  } catch (e) {
    console.error('étape onboarding:', e);
    res.status(500).json({ success: false, message: 'Enregistrement impossible. Réessayez.' });
  }
});

const onboardingUpload = (req, res, next) => middelware.uploadsecond.single('file')(req, res, (err) => {
  if (err) return res.status(400).json({ success: false, message: err.message || 'Fichier refusé.' });
  next();
});
for (const kind of ['document', 'logo']) {
  router.post(`/seller/onboarding/:id/${kind}`, ownStore((req) => req.params.id), onboardingUpload, async (req, res) => {
    try {
      sendStep(res, await require('../services/onboardingSteps').saveFile(req.params.id, kind, req.file));
    } catch (e) {
      console.error(`fichier onboarding (${kind}):`, e);
      res.status(500).json({ success: false, message: 'Envoi impossible. Réessayez.' });
    }
  });
}

router.post('/seller/onboarding/:id/submit', ownStore((req) => req.params.id), async (req, res) => {
  try {
    const r = await require('../services/sellerOnboarding').submitForReview(req.params.id);
    if (!r.ok) return res.status(r.code === 'NOT_FOUND' ? 404 : 400).json({ success: false, ...r });
    res.json({
      success: true,
      message: r.already ? 'Votre boutique est déjà en cours de validation.' : 'Boutique envoyée ! Notre équipe la vérifie (24 à 48 h ouvrées en général).',
      data: (await require('../services/onboardingSteps').stateOf(req.params.id)) || r.checklist,
    });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

router.get('/getSeller/:Id', sellerController.getSeller);
router.get('/getSellerClients/:Id', sellerController.getSellerClients);
router.get('/getSellerByName/:name', middelware.authAdmin, sellerController.getSellerByName);
router.get('/getSellerByNameClients/:name', sellerController.getSellerByNameClients);
// Liste complète des vendeurs (y compris non validés) : réservée à l'admin
router.get('/getSellers/', middelware.authAdmin, sellerController.getSellers);
router.get('/getSellersClients/', sellerController.getSellersClients);
router.put('/updateSeller/:id',
  ownStore((req) => req.params.id),
  middelware.uploadsecond.fields([
    { name: 'ownerIdentity', maxCount: 1 },
    { name: 'logo', maxCount: 1 },
  ]),
  sellerController.updateSeller
);
router.delete('/deleteSeller/:id', middelware.authAdmin, sellerController.deleteSeller);

// Seller search
router.get('/findSellerByName/:name', middelware.authAdmin, sellerController.findSellerByName);

// Seller authentication and verification
router.post('/SellerLogin', sellerAuthLimiter, loginWithSubscriptionCheck);
router.get('/Sellerverify/:id', middelware.authSeller, sellerController.verifyToken);

// Seller validation
router.put('/validerDemandeVendeur/:id', middelware.authAdmin, sellerController.validerDemandeVendeur);

// Seller image management
router.put('/setImage/:id', ownStore((req) => req.params.id), middelware.upload.single('image'), sellerController.setImage);

// Seller orders
router.get('/seller-orders/:Id', ownStoreOrAgent((req) => req.params.Id), sellerController.seller_orders);
// Commande d'invité en attente d'appel de l'équipe : pas de préparation avant confirmation
const notAwaitingCall = async (req, res, next) => {
  try {
    const { Commande } = require('../Models');
    const c = await Commande.findById(req.params.orderId, { phoneConfirmation: 1 }).lean();
    if (c?.phoneConfirmation === 'pending') {
      return res.status(409).json({ success: false, code: 'CALL_CONFIRMATION_PENDING', message: "Commande en attente de confirmation par appel de l'équipe Ihambaobab. Ne la préparez pas encore." });
    }
    return next();
  } catch {
    return next();
  }
};
router.put('/seller-orders/:orderId/validate/:sellerId', ownStoreOrAgent((req) => req.params.sellerId), notAwaitingCall, sellerController.validate_seller_products);
// 🔥 NOUVEAU: Validation individuelle par produit
router.put('/seller-orders/:orderId/validate-product/:sellerId/:productId', ownStoreOrAgent((req) => req.params.sellerId), notAwaitingCall, sellerController.validate_individual_product);
router.put('/seller-orders/:orderId/toggle-product/:sellerId/:productId/:productIndex', ownStoreOrAgent((req) => req.params.sellerId), notAwaitingCall, sellerController.toggle_product_validation);

// Pricing plans
router.post('/pricing-plans', middelware.authAdmin, sellerController.createPricingPlan);
router.get('/pricing-plans/:planId', sellerController.getPricingPlan);
router.get('/stores/:storeId/pricing-plan', sellerController.getStorePlan);
router.put('/pricing-plans/:planId', middelware.authAdmin, sellerController.updatePricingPlan);
router.delete('/pricing-plans/:planId', middelware.authAdmin, sellerController.deletePricingPlan);
router.get('/pricing-plans', sellerController.listPricingPlans);

// Routes pour le système de commission
router.get('/seller-info/:sellerId', ownStoreOrAgent((req) => req.params.sellerId), sellerController.getSellerInfo);
router.get('/pricing-plan/:planId', sellerController.getPricingPlanById);

// Push notifications — enregistrement du token Expo
router.post('/seller-push-token', middelware.authSeller, sellerController.saveSellerPushToken);

// Notifications vendeur — historique + mark-read
router.get('/seller-notifications/:sellerId',  middelware.authSeller, sellerController.getSellerNotifications);
router.put('/seller-notifications/:sellerId/read', middelware.authSeller, sellerController.markSellerNotificationsRead);

// ─── Badge « Vendeur officiel » et parrainage entre vendeurs ────────────────
const badgeLimiter = rateLimit({ windowMs: 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false });

async function badgeInfo(sellerId) {
  const { SellerRequest } = require('../Models');
  const referral = require('../services/sellerReferral');
  const seller = await SellerRequest.findById(sellerId).select('storeName isvalid sellerRefCode').lean();
  if (!seller) return null;
  const code = await referral.ensureRefCode(seller);
  const shareUrl = referral.storeUrl(seller.storeName, code);
  const isLive = !!seller.isvalid;
  return {
    isLive,
    code,
    shareUrl,
    playStoreUrl: referral.playStoreUrl(code),
    shareText: `Ma boutique « ${seller.storeName} » est sur Ihambaobab ! Visitez-la ici : ${shareUrl}\n\nVous êtes commerçant ? Ouvrez la vôtre en 1 minute avec mon code vendeur ${code}.`,
    images: isLive ? {
      square: `/badge/seller/${seller._id}/square.png`,
      story: `/badge/seller/${seller._id}/story.png`,
    } : null,
    referrals: await referral.referralStats(seller._id),
  };
}

// Image du badge (publique : uniquement pour une boutique en ligne). ?dl=1 = téléchargement
router.get('/badge/seller/:id/:format.png', badgeLimiter, async (req, res) => {
  try {
    const mongoose = require('mongoose');
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).end();
    const format = req.params.format === 'story' ? 'story' : 'square';
    const { SellerRequest } = require('../Models');
    const referral = require('../services/sellerReferral');
    const seller = await SellerRequest.findById(req.params.id)
      .select('storeName logo isvalid createdAt trialStartedAt sellerRefCode').lean();
    if (!seller || !seller.isvalid) return res.status(404).json({ success: false, message: 'Badge disponible quand la boutique est en ligne.' });
    const code = await referral.ensureRefCode(seller);
    const png = await require('../services/sellerBadge').renderBadge(seller, format, code, referral.storeUrl(seller.storeName, code));
    res.set('Content-Type', 'image/png');
    res.set('Cache-Control', 'public, max-age=3600');
    if (req.query.dl) {
      const safe = String(seller.storeName || 'boutique').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '-').replace(/-+/g, '-').slice(0, 40);
      res.set('Content-Disposition', `attachment; filename="badge-ihambaobab-${safe}-${format}.png"`);
      try {
        const { AppEvent } = require('../models/AppEvent');
        const src = ['app', 'web', 'admin'].includes(req.query.src) ? req.query.src : null;
        AppEvent.create({ name: 'badge_download', visitorKey: String(seller._id), userId: String(seller._id), platform: src === 'app' ? 'android' : 'web', source: src, day: referral.niameyDay() }).catch(() => {});
      } catch { /* mesure facultative */ }
    }
    res.send(png);
  } catch (e) {
    console.error('badge vendeur:', e);
    res.status(500).json({ success: false, message: 'Badge indisponible pour le moment.' });
  }
});

// Infos du badge pour l'espace vendeur (code, lien, compteur de parrainage)
router.get('/seller/badge/:id', ownStore((req) => req.params.id), async (req, res) => {
  try {
    const data = await badgeInfo(req.params.id);
    if (!data) return res.status(404).json({ success: false, message: 'Boutique introuvable.' });
    res.json({ success: true, data });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

// Mesure d'un partage (WhatsApp, Facebook…)
router.post('/seller/badge/:id/share', ownStore((req) => req.params.id), express.json(), async (req, res) => {
  try {
    const { AppEvent } = require('../models/AppEvent');
    const channel = String(req.body?.channel || '').replace(/[^\w-]/g, '').slice(0, 20) || null;
    const platform = ['android', 'ios', 'web'].includes(req.body?.platform) ? req.body.platform : 'web';
    await AppEvent.create({ name: 'badge_share', visitorKey: String(req.params.id), userId: String(req.params.id), platform, source: channel, day: require('../services/sellerReferral').niameyDay() });
    res.json({ success: true });
  } catch {
    res.json({ success: false });
  }
});


module.exports = router;
module.exports.badgeInfo = badgeInfo;