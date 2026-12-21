const express = require('express');
const router = express.Router();
const bcrypt = require('bcrypt');
const fs = require('fs');
const cloudinary = require('../cloudinary');
const middelware = require('../auth/middelware');
const { 
  getSubscriptionStats,
  renewSubscription,
  changePlan,
  sendExpirationReminder,
  PLAN_DEFAULTS,
  createInitialSubscription
} = require('../controllers/subscriptionController');
const { PricingPlan, SellerRequest } = require('../Models');
const SubscriptionQueue = require('../models/Abonnements/SubscriptionQueue');
const { startTrialOnFirstApproval } = require('../services/sellerTrialStart');
const { suspendSellerProducts, restoreSellerProductsIfEligible } = require('../utils/sellerProductSync');
const { features } = require('process');

const findValidActivePlan = async (sellerId) => {
  return PricingPlan.findOne({
    storeId: sellerId,
    status: { $in: ['active', 'trial'] },
    endDate: { $gte: new Date() }
  }).sort({ createdAt: -1 });
};

// Middleware d'authentification admin (à adapter selon votre système)
const requireAdmin = (req, res, next) => {
  // Vérifier si l'utilisateur est admin
  // Cette logique dépend de votre système d'authentification
  const userRole = req.user?.role; // ou selon votre implémentation
  
  if (userRole !== 'admin') {
    return res.status(403).json({
      status: 'error',
      message: 'Accès non autorisé'
    });
  }
  
  next();
};

/**
 * 🆕 GESTION DE LA VALIDATION DES COMPTES VENDEURS
 */

/**
 * Lister les vendeurs en attente de validation
 */
// Nombre de demandes de boutique en attente de validation (badge du menu admin)
// Badge vendeur + parrainage (fiche vendeur dans l'admin)
router.get('/seller-badge/:id', requireAdmin, async (req, res) => {
  try {
    const mongoose = require('mongoose');
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ success: false, message: 'Boutique introuvable.' });
    const { badgeInfo } = require('./sellerRoutes');
    const referral = require('../services/sellerReferral');
    const data = await badgeInfo(req.params.id);
    if (!data) return res.status(404).json({ success: false, message: 'Boutique introuvable.' });
    const me = await SellerRequest.findById(req.params.id).select('referredBySeller referredByCode referredAt').lean();
    let referredBy = null;
    if (me?.referredBySeller) {
      const p = await SellerRequest.findById(me.referredBySeller).select('storeName').lean();
      referredBy = { id: me.referredBySeller, storeName: p?.storeName || null, code: me.referredByCode, at: me.referredAt };
    }
    res.json({ success: true, data: { ...data, referredBy, referred: await referral.listReferred(req.params.id) } });
  } catch (e) {
    res.status(500).json({ success: false, message: e.message });
  }
});

router.get('/pending-count', requireAdmin, async (req, res) => {
  try {
    // Boutiques envoyées pour validation (pas celles encore en préparation)
    const count = await SellerRequest.countDocuments({
      isvalid: false,
      trialStartsOnApproval: true,
      onboardingStatus: { $ne: 'preparing' },
      'accountReview.status': { $nin: ['rejected', 'changes_requested'] },
    });
    res.json({ status: 'success', count });
  } catch (error) {
    res.status(500).json({ status: 'error', message: error.message });
  }
});

router.get('/pending-validation', requireAdmin, async (req, res) => {
  try {
    const { page = 1, limit = 20, search = '' } = req.query;
    
    let query = { isvalid: false };
    
    // Recherche par nom/email/boutique
    if (search) {
      query.$or = [
        { name: new RegExp(search, 'i') },
        { email: new RegExp(search, 'i') },
        { storeName: new RegExp(search, 'i') },
        { phone: new RegExp(search, 'i') }
      ];
    }

    const pendingSellers = await SellerRequest.find(query)
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .select('name email storeName phone businessPhone ownerIdentity logo storeDescription category region city createdAt suspensionReason accountCreatedAt');

    const total = await SellerRequest.countDocuments(query);

    const sellersWithInfo = pendingSellers.map(seller => ({
      ...seller.toObject(),
      waitingDays: Math.floor((new Date() - new Date(seller.createdAt)) / (1000 * 60 * 60 * 24)),
      hasDocuments: !!(seller.ownerIdentity),
      hasLogo: !!(seller.logo),
      status: seller.suspensionReason ? 'suspended' : 'pending'
    }));

    res.json({
      status: 'success',
      data: {
        sellers: sellersWithInfo,
        pagination: {
          current: parseInt(page),
          total: Math.ceil(total / limit),
          count: pendingSellers.length,
          totalPending: total
        }
      }
    });

  } catch (error) {
    console.error('Erreur récupération vendeurs en attente:', error);
    res.status(500).json({
      status: 'error',
      message: 'Erreur lors de la récupération des vendeurs',
      error: error.message
    });
  }
});

/**
 * Valider un compte vendeur
 */
// Réinitialisation du mot de passe d'un vendeur par l'équipe
// Corps : { password? (sinon généré), sendSms? (envoie le mot de passe par SMS au numéro du vendeur) }
// Le vendeur est toujours prévenu dans l'app que son mot de passe a changé ; SMS seulement si sendSms.
router.post('/reset-password/:sellerId', requireAdmin, async (req, res) => {
  try {
    const seller = await SellerRequest.findById(req.params.sellerId, { phone: 1, storeName: 1, name: 1, email: 1, expoPushTokens: 1 }).lean();
    if (!seller) return res.status(404).json({ status: 'error', message: 'Vendeur non trouvé' });

    let password = String(req.body?.password || '').trim();
    const generated = !password;
    if (generated) {
      // 8 caractères faciles à dicter au téléphone (pas de 0/O ni 1/l)
      const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
      password = Array.from(require('crypto').randomBytes(8), (b) => alphabet[b % alphabet.length]).join('');
    }
    if (password.length < 6) {
      return res.status(400).json({ status: 'error', message: 'Le mot de passe doit contenir au moins 6 caractères.' });
    }

    await SellerRequest.collection.updateOne(
      { _id: seller._id },
      { $set: { password: await bcrypt.hash(password, 10), passwordChangedAt: new Date(), passwordResetBy: String(req.user?.id || req.user?._id || 'admin') } }
    );

    const shop = seller.storeName || seller.name || 'votre boutique';
    const sendSms = !!req.body?.sendSms && !!seller.phone;
    // Notification de sécurité (sans le mot de passe), dans l'app et par e-mail
    try {
      const { sendExpoPushToSellers } = require('../utils/expoNotifications');
      await sendExpoPushToSellers([seller._id], seller.expoPushTokens || [], {
        title: 'Mot de passe modifié',
        body: `Le mot de passe de « ${shop} » a été modifié par l'équipe Ihambaobab. Si vous n'êtes pas à l'origine de cette demande, contactez le support.`,
        data: { type: 'account_password_reset' },
      });
    } catch (e) { console.error('⚠️ Réinit. mot de passe (push) :', e.message); }

    // SMS uniquement si l'admin a coché l'envoi (jamais d'SMS sinon)
    let smsSent = false;
    if (sendSms) {
      try {
        const text = `Ihambaobab : votre nouveau mot de passe vendeur est ${password} . Changez-le apres connexion. Ne le communiquez a personne.`;
        await require('../services/lafricaMobileSmsService').sendSms({ to: seller.phone, text });
        smsSent = sendSms;
      } catch (e) { console.error('⚠️ Réinit. mot de passe (SMS) :', e.message); }
    }

    res.json({
      status: 'success',
      message: sendSms
        ? (smsSent ? 'Mot de passe changé et envoyé par SMS au vendeur.' : "Mot de passe changé, mais le SMS n'a pas pu partir : communiquez-le au vendeur.")
        : 'Mot de passe changé. Communiquez-le au vendeur.',
      // Affiché une seule fois à l'admin (jamais stocké en clair)
      password: generated || !smsSent ? password : undefined,
      smsSent,
    });
  } catch (error) {
    console.error('Erreur réinitialisation mot de passe vendeur:', error);
    res.status(500).json({ status: 'error', message: 'Erreur lors du changement de mot de passe' });
  }
});

// Refus d'une demande de création de boutique (raison obligatoire, envoyée au vendeur)
router.post('/reject-seller/:sellerId', requireAdmin, async (req, res) => {
  try {
    const reason = String(req.body?.reason || '').trim().slice(0, 500);
    if (reason.length < 5) {
      return res.status(400).json({ status: 'error', message: 'Indiquez les corrections à faire (au moins 5 caractères).' });
    }
    const seller = await SellerRequest.findById(req.params.sellerId, { isvalid: 1, firstValidatedAt: 1 }).lean();
    if (!seller) return res.status(404).json({ status: 'error', message: 'Vendeur non trouvé' });
    if (seller.isvalid || seller.firstValidatedAt) {
      return res.status(409).json({ status: 'error', message: 'Cette boutique a déjà été validée : utilisez « Suspendre » à la place.' });
    }
    // Inscription simplifiée : le vendeur repasse en préparation avec le motif et garde l'accès à l'app
    // pour corriger puis renvoyer. (Pour écarter définitivement un compte : « Suspendre ».)
    await require('../services/sellerOnboarding').requestChanges(seller._id, reason, String(req.user?.id || req.user?._id || 'admin'));
    await SellerRequest.collection.updateOne(
      { _id: seller._id, suspensionReason: { $regex: /^Demande refusée/ } },
      { $set: { suspensionReason: null, suspensionDate: null } }
    );
    await require('../services/sellerAccountNotify').notifySellerAccount(seller._id, 'changes_requested', { reason });
    res.json({ status: 'success', message: 'Corrections demandées. Le vendeur a été prévenu et peut corriger puis renvoyer sa boutique.' });
  } catch (error) {
    console.error('Erreur refus vendeur:', error);
    res.status(500).json({ status: 'error', message: 'Erreur lors du refus' });
  }
});

router.post('/validate-seller/:sellerId', requireAdmin, async (req, res) => {
  try {
    const { sellerId } = req.params;
    const { validationNotes, sendNotification = true } = req.body;

    const seller = await SellerRequest.findById(sellerId);
    if (!seller) {
      return res.status(404).json({
        status: 'error',
        message: 'Vendeur non trouvé'
      });
    }

    if (seller.isvalid) {
      return res.status(400).json({
        status: 'error',
        message: 'Ce vendeur est déjà validé'
      });
    }

    // Première validation : l'essai gratuit démarre maintenant (même si l'attente a dépassé sa durée)
    const onboarding = require('../services/sellerOnboarding');
    // Pas de première validation tant que le vendeur n'a pas envoyé sa boutique
    const blocked = await onboarding.approvalBlockReason(seller);
    if (blocked) return res.status(409).json({ status: 'error', code: 'NOT_SUBMITTED', message: blocked });
    const firstApproval = await onboarding.isFirstApproval(sellerId);
    await startTrialOnFirstApproval(sellerId);

    const activePlan = await findValidActivePlan(sellerId);
    if (!activePlan) {
      return res.status(403).json({
        status: 'error',
        message: 'Activation impossible: aucun abonnement actif valide pour ce vendeur'
      });
    }
    // Les produits préparés passent en ligne avec la boutique (avant l'activation : le message
    // de bienvenue annonce alors les produits visibles)
    if (firstApproval && req.body?.publishProducts !== false) await onboarding.publishPreparedProducts(sellerId);

    // Valider le compte
    await SellerRequest.findByIdAndUpdate(sellerId, {
      isvalid: true,
      subscriptionStatus: activePlan.status,
      validatedAt: new Date(),
      validatedBy: req.user?.id, // ID de l'admin qui valide
      validationNotes,
      suspensionReason: null // Supprimer toute suspension
    });

    // Envoyer notification si demandé
    if (sendNotification) {
      // TODO: Implémenter l'envoi d'email de validation
      console.log(`📧 Email de validation à envoyer à ${seller.email}`);
    }

    res.json({
      status: 'success',
      message: `Compte de ${seller.storeName} validé avec succès`,
      data: {
        sellerId,
        validatedAt: new Date(),
        storeName: seller.storeName
      }
    });

  } catch (error) {
    console.error('Erreur validation vendeur:', error);
    res.status(500).json({
      status: 'error',
      message: 'Erreur lors de la validation',
      error: error.message
    });
  }
});

/**
 * Suspendre un compte vendeur
 */
router.post('/suspend-seller/:sellerId', requireAdmin, async (req, res) => {
  try {
    const { sellerId } = req.params;
    const { reason, sendNotification = true } = req.body;

    if (!reason || reason.trim().length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'La raison de la suspension est obligatoire'
      });
    }

    const seller = await SellerRequest.findById(sellerId);
    if (!seller) {
      return res.status(404).json({
        status: 'error',
        message: 'Vendeur non trouvé'
      });
    }

    // Suspendre le compte
    await SellerRequest.findByIdAndUpdate(sellerId, {
      isvalid: false,
      subscriptionStatus: 'suspended',
      suspensionReason: reason,
      suspensionDate: new Date(),
      suspendedBy: req.user?.id
    });

    await suspendSellerProducts(sellerId, 'admin_suspension');

    // Notifier le vendeur en temps réel via Socket.IO
    const io = req?.app?.get?.('io');
    if (io) {
      io.to(`seller:${sellerId}`).emit('account_suspended', {
        suspensionReason: reason,
        isAdminBlock: true,
        suspendedAt: new Date()
      });
    }

    // Envoyer notification si demandé
    if (sendNotification) {
      console.log(`📧 Email de suspension à envoyer à ${seller.email}: ${reason}`);
    }

    res.json({
      status: 'success',
      message: `Compte de ${seller.storeName} suspendu`,
      data: {
        sellerId,
        reason,
        suspendedAt: new Date()
      }
    });

  } catch (error) {
    console.error('Erreur suspension vendeur:', error);
    res.status(500).json({
      status: 'error',
      message: 'Erreur lors de la suspension',
      error: error.message
    });
  }
});

/**
 * Réactiver un compte suspendu
 */
router.post('/reactivate-seller/:sellerId', requireAdmin, async (req, res) => {
  try {
    const { sellerId } = req.params;
    const { reactivationNotes } = req.body;

    const seller = await SellerRequest.findById(sellerId);
    if (!seller) {
      return res.status(404).json({
        status: 'error',
        message: 'Vendeur non trouvé'
      });
    }

    if (seller.isvalid && !seller.suspensionReason) {
      return res.status(400).json({
        status: 'error',
        message: 'Ce compte est déjà actif'
      });
    }

    await startTrialOnFirstApproval(sellerId); // compte jamais validé : l'essai démarre maintenant

    const activePlan = await PricingPlan.findOne({
      storeId: sellerId,
      status: { $in: ['active', 'trial'] },
      endDate: { $gte: new Date() }
    }).sort({ createdAt: -1 });

    if (!activePlan) {
      return res.status(403).json({
        status: 'error',
        message: 'Réactivation impossible: aucun abonnement actif valide pour ce vendeur'
      });
    }

    // Réactiver le compte
    await SellerRequest.findByIdAndUpdate(sellerId, {
      isvalid: true,
      subscriptionStatus: activePlan.status,
      suspensionReason: null,
      suspensionDate: null,
      reactivatedAt: new Date(),
      reactivatedBy: req.user?.id,
      reactivationNotes
    });

    await restoreSellerProductsIfEligible(sellerId);

    // Notifier le vendeur en temps réel via Socket.IO
    const io = req?.app?.get?.('io');
    if (io) {
      io.to(`seller:${sellerId}`).emit('account_reactivated', {
        reactivatedAt: new Date()
      });
    }

    res.json({
      status: 'success',
      message: `Compte de ${seller.storeName} réactivé avec succès`,
      data: {
        sellerId,
        reactivatedAt: new Date(),
        storeName: seller.storeName
      }
    });

  } catch (error) {
    console.error('Erreur réactivation vendeur:', error);
    res.status(500).json({
      status: 'error',
      message: 'Erreur lors de la réactivation',
      error: error.message
    });
  }
});

/**
 * Dashboard - Statistiques générales
 */
router.get('/dashboard-stats', requireAdmin, async (req, res) => {
  try {
    const { days = 30 } = req.query;
    const stats = await getSubscriptionStats(days);
    
    res.json({
      status: 'success',
      data: stats
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Erreur lors du calcul des statistiques',
      error: error.message
    });
  }
});

/**
 * Gestion des abonnements - Liste avec filtres
 */
router.get('/subscriptions', requireAdmin, async (req, res) => {
  try {
    const { status, plan, search, expiring } = req.query;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    // Construction de la requête de filtrage
    let query = {};
    
    if (status && status !== 'all') {
      query.status = status;
    }
    
    if (plan && plan !== 'all') {
      query.planType = plan;
    }
    
    if (expiring === 'true') {
      const in7Days = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      query.endDate = { $gte: new Date(), $lte: in7Days };
      query.status = 'active';
    }

    // Pipeline d'agrégation pour joindre les données du vendeur
    const pipeline = [
      { $match: query },
      {
        $lookup: {
          from: 'sellerrequests',
          localField: 'storeId',
          foreignField: '_id',
          as: 'seller'
        }
      },
      { $unwind: '$seller' },
      {
        $match: search ? {
          $or: [
            { 'seller.storeName': { $regex: search, $options: 'i' } },
            { 'seller.email': { $regex: search, $options: 'i' } },
            { 'seller.name': { $regex: search, $options: 'i' } }
          ]
        } : {}
      },
      { $sort: { createdAt: -1 } },
      { $skip: skip },
      { $limit: limit },
      {
        $project: {
          _id: 1,
          planType: 1,
          status: 1,
          startDate: 1,
          endDate: 1,
          price: 1,
          commission: 1,
          storeName: '$seller.storeName',
          ownerName: '$seller.name',
          ownerEmail: '$seller.email',
          features: 1,
          createdAt: 1
        }
      }
    ];

    const subscriptions = await PricingPlan.aggregate(pipeline);
    const total = await PricingPlan.countDocuments(query);

    res.json({
      status: 'success',
      data: {
        subscriptions,
        pagination: {
          page,
          limit,
          total,
          pages: Math.ceil(total / limit)
        }
      }
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Erreur lors de la récupération des abonnements',
      error: error.message
    });
  }
});

/**
 * Modifier le statut d'un abonnement
 */
router.put('/subscriptions/:id/status', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    
    if (!['active', 'suspended', 'expired'].includes(status)) {
      return res.status(400).json({
        status: 'error',
        message: 'Statut invalide'
      });
    }

    const subscription = await PricingPlan.findByIdAndUpdate(
      id,
      { status, statusChangedAt: new Date() },
      { new: true }
    );

    if (!subscription) {
      return res.status(404).json({
        status: 'error',
        message: 'Abonnement non trouvé'
      });
    }

    if (status === 'active' && new Date(subscription.endDate) < new Date()) {
      return res.status(400).json({
        status: 'error',
        message: 'Impossible d\'activer un abonnement expiré'
      });
    }

    // Mettre à jour le statut du vendeur correspondant
    await SellerRequest.findByIdAndUpdate(subscription.storeId, {
      subscriptionStatus: status,
      isvalid: status === 'active',
      suspensionReason: status === 'active' ? null : 'Suspension definie par administration',
      suspensionDate: status === 'active' ? null : new Date()
    });

    if (status === 'active') {
      await restoreSellerProductsIfEligible(subscription.storeId);
    } else {
      await suspendSellerProducts(subscription.storeId, `admin_subscription_${status}`);
    }

    res.json({
      status: 'success',
      message: 'Statut mis à jour avec succès',
      data: subscription
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Erreur lors de la modification du statut',
      error: error.message
    });
  }
});

/**
 * Envoyer un rappel manuel de renouvellement
 */
router.post('/subscriptions/:id/remind', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    
    const subscription = await PricingPlan.findById(id).populate('storeId');
    if (!subscription) {
      return res.status(404).json({
        status: 'error',
        message: 'Abonnement non trouvé'
      });
    }

    const daysUntilExpiry = Math.ceil((new Date(subscription.endDate) - new Date()) / (1000 * 60 * 60 * 24));
    await sendExpirationReminder(subscription, Math.max(daysUntilExpiry, 1));

    res.json({
      status: 'success',
      message: 'Rappel envoyé avec succès'
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Erreur lors de l\'envoi du rappel',
      error: error.message
    });
  }
});

/**
 * Configuration des plans - Lire les templates
 */
router.get('/plan-templates', requireAdmin, async (req, res) => {
  try {
    // Retourner les plans par défaut avec les statistiques d'utilisation
    const plansWithStats = await Promise.all(
      Object.entries(PLAN_DEFAULTS).map(async ([name, config]) => {
        const subscriberCount = await PricingPlan.countDocuments({ 
          planType: name, 
          status: 'active' 
        });
        
        return {
          id: name.toLowerCase(),
          name,
          ...config,
          subscriberCount
        };
      })
    );

    res.json({
      status: 'success',
      data: { plans: plansWithStats }
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Erreur lors de la récupération des plans',
      error: error.message
    });
  }
});

/**
 * Configuration des plans - Créer un nouveau plan template
 */
router.post('/plan-templates', requireAdmin, async (req, res) => {
  try {
    const planData = req.body;
    
    // Validation basique
    if (!planData.name || !planData.price || !planData.commission) {
      return res.status(400).json({
        status: 'error',
        message: 'Données de plan incomplètes'
      });
    }

    // Dans un vrai système, vous stockeriez ceci dans une base de données
    // Pour l'instant, on simule une sauvegarde réussie
    console.log('Nouveau plan créé:', planData);

    res.json({
      status: 'success',
      message: 'Plan créé avec succès',
      data: { id: Date.now().toString(), ...planData }
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Erreur lors de la création du plan',
      error: error.message
    });
  }
});

/**
 * Configuration des plans - Modifier un plan template
 */
router.put('/plan-templates/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const planData = req.body;
    
    // Dans un vrai système, vous modifieriez le plan dans la base de données
    console.log('Plan modifié:', id, planData);

    res.json({
      status: 'success',
      message: 'Plan mis à jour avec succès',
      data: { id, ...planData }
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Erreur lors de la modification du plan',
      error: error.message
    });
  }
});

/**
 * Configuration des plans - Supprimer un plan template
 */
router.delete('/plan-templates/:id', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    
    // Vérifier s'il y a des abonnements actifs avec ce plan
    const activeSubscriptions = await PricingPlan.countDocuments({
      planType: id,
      status: 'active'
    });

    if (activeSubscriptions > 0) {
      return res.status(400).json({
        status: 'error',
        message: `Impossible de supprimer: ${activeSubscriptions} abonnements actifs utilisent ce plan`
      });
    }

    // Dans un vrai système, vous supprimeriez le plan de la base de données
    console.log('Plan supprimé:', id);

    res.json({
      status: 'success',
      message: 'Plan supprimé avec succès'
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Erreur lors de la suppression du plan',
      error: error.message
    });
  }
});

/**
 * Renouveler manuellement un abonnement (pour le support)
 */
router.post('/subscriptions/:id/renew', requireAdmin, async (req, res) => {
  try {
    const { id } = req.params;
    const { billingCycle = 'monthly' } = req.body;
    
    const renewedSubscription = await renewSubscription(id, billingCycle);
    
    res.json({
      status: 'success',
      message: 'Abonnement renouvelé avec succès',
      data: renewedSubscription
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Erreur lors du renouvellement',
      error: error.message
    });
  }
});

/**
 * Changer le plan d'un vendeur
 */
router.put('/subscriptions/:id/plan', requireAdmin, async (req, res) => {
  try {
    const subscription = await PricingPlan.findById(req.params.id);
    if (!subscription) {
      return res.status(404).json({
        status: 'error',
        message: 'Abonnement non trouvé'
      });
    }

    const { newPlanType } = req.body;
    const updatedSubscription = await changePlan(subscription.storeId, newPlanType);
    
    res.json({
      status: 'success',
      message: 'Plan modifié avec succès',
      data: updatedSubscription
    });
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Erreur lors du changement de plan',
      error: error.message
    });
  }
});

/**
 * Export des données d'abonnement
 */
router.get('/subscriptions/export', requireAdmin, async (req, res) => {
  try {
    const { format = 'json' } = req.query;
    
    const subscriptions = await PricingPlan.aggregate([
      {
        $lookup: {
          from: 'sellerrequests',
          localField: 'storeId',
          foreignField: '_id',
          as: 'seller'
        }
      },
      { $unwind: '$seller' },
      {
        $project: {
          planType: 1,
          status: 1,
          startDate: 1,
          endDate: 1,
          'price.monthly': 1,
          commission: 1,
          storeName: '$seller.storeName',
          ownerEmail: '$seller.email',
          createdAt: 1
        }
      }
    ]);

    if (format === 'csv') {
      // Conversion en CSV (vous pourriez utiliser une bibliothèque comme csv-writer)
      const csv = subscriptions.map(sub => 
        Object.values(sub).join(',')
      ).join('\n');
      
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', 'attachment; filename=subscriptions.csv');
      res.send(csv);
    } else {
      res.json({
        status: 'success',
        data: subscriptions
      });
    }
  } catch (error) {
    res.status(500).json({
      status: 'error',
      message: 'Erreur lors de l\'export',
      error: error.message
    });
  }
});

// ── Gestion modules & quota SMS par vendeur ───────────────────────────────────

// GET /api/adminSeller/:sellerId/modules — état actuel des modules + quota SMS
router.get('/:sellerId/modules', async (req, res) => {
  try {
    const seller = await SellerRequest.findById(req.params.sellerId)
      .select('storeName modules moduleGrants smsQuota subscriptionStatus subscription subscriptionId')
      .lean();
    if (!seller) return res.status(404).json({ status: 'error', message: 'Vendeur introuvable' });
    const { accessForSeller } = require('../services/moduleAccess');
    const access = await accessForSeller(seller);
    return res.json({
      status: 'success',
      data: {
        ...seller,
        modules: Object.fromEntries(Object.keys(access.details).map((k) => [k, seller.modules?.[k] !== false])),
        moduleGrants: seller.moduleGrants || [],
        planType: access.planType,
        effective: access.modules,
        details: access.details,
      },
    });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

// PATCH /api/adminSeller/:sellerId/modules — activer/désactiver modules + fixer quota SMS
// Body: { modules: { bilanJournalier: true, carnetCreances: false, ... }, smsQuota: { mensuel: 50 } }
router.patch('/:sellerId/modules', async (req, res) => {
  try {
    const { modules, moduleGrants, smsQuota } = req.body;
    const update = {};

    const MODULE_KEYS = ['bilanJournalier', 'alertesStock', 'performanceProduits', 'carnetCreances', 'rapportPeriodique'];
    if (modules && typeof modules === 'object') {
      for (const key of MODULE_KEYS) {
        if (modules[key] !== undefined) {
          update[`modules.${key}`] = Boolean(modules[key]);
        }
      }
    }
    // Modules offerts hors plan
    if (Array.isArray(moduleGrants)) {
      update.moduleGrants = [...new Set(moduleGrants.filter((k) => MODULE_KEYS.includes(k)))];
    }

    if (smsQuota?.mensuel !== undefined) {
      const newMensuel = Math.max(0, Number(smsQuota.mensuel));
      update['smsQuota.mensuel'] = newMensuel;
      // Reset du compteur si le quota change
      update['smsQuota.utilise'] = 0;
      update['smsQuota.resetDate'] = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1);
    }

    if (Object.keys(update).length === 0) {
      return res.status(400).json({ status: 'error', message: 'Aucune mise à jour fournie' });
    }

    const seller = await SellerRequest.findByIdAndUpdate(
      req.params.sellerId,
      { $set: update },
      { new: true }
    ).select('storeName modules moduleGrants smsQuota');

    if (!seller) return res.status(404).json({ status: 'error', message: 'Vendeur introuvable' });

    return res.json({ status: 'success', data: seller });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

// POST /api/adminSeller/:sellerId/modules/reset-sms — remettre le compteur SMS à 0
router.post('/:sellerId/modules/reset-sms', async (req, res) => {
  try {
    const seller = await SellerRequest.findByIdAndUpdate(
      req.params.sellerId,
      { $set: { 'smsQuota.utilise': 0, 'smsQuota.resetDate': new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1) } },
      { new: true }
    ).select('storeName smsQuota');
    if (!seller) return res.status(404).json({ status: 'error', message: 'Vendeur introuvable' });
    return res.json({ status: 'success', data: seller });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

/**
 * 🆕 CRÉATION DIRECTE D'UN VENDEUR PAR L'ADMIN
 * Permet à l'admin de créer un compte vendeur directement avec un mot de passe par défaut.
 * Le compte est immédiatement validé (isvalid = true) et opérationnel.
 * Le vendeur peut se connecter avec son email ou son téléphone et le mot de passe défini.
 */
router.post(
  '/create-seller',
  requireAdmin,
  middelware.uploadsecond.fields([
    { name: 'logo', maxCount: 1 },
    { name: 'ownerIdentity', maxCount: 1 },
  ]),
  async (req, res) => {
    const warnings = []; // problèmes non bloquants à afficher à l'admin
    try {
      let {
        name,
        userName2,
        email,
        phone,
        password,
        storeName,
        storeDescription,
        category,
        storeType,
        businessProfile,
        city,
        region,
        address,
        planType,
        trialMonths,
        shippingOriginZoneId,
      } = req.body;

      // Nettoyage et validation de base
      name = name ? String(name).trim() : '';
      userName2 = userName2 ? String(userName2).trim() : '';
      storeName = storeName ? String(storeName).trim() : '';
      password = password ? String(password).trim() : '';

      const errors = [];
      if (!name || name.length < 3) errors.push('Le nom doit contenir au moins 3 caractères.');
      if (!userName2 || userName2.length < 2) errors.push('Le prénom doit contenir au moins 2 caractères.');
      if (!storeName || storeName.length < 2) errors.push('Le nom de la boutique doit contenir au moins 2 caractères.');
      if (!password || password.length < 6) errors.push('Le mot de passe par défaut doit contenir au moins 6 caractères.');

      // Au moins un identifiant (email ou phone) requis
      let cleanEmail = email ? String(email).trim().toLowerCase() : null;
      let cleanPhone = phone ? String(phone).replace(/\s+/g, '').trim() : null;

      if (!cleanEmail && !cleanPhone) {
        errors.push("Au moins un moyen de connexion est requis (email ou numéro de téléphone).");
      }

      if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        errors.push("L'adresse email saisie est invalide.");
      }

      if (cleanPhone) {
        // Normalisation au format international (+...)
        if (!cleanPhone.startsWith('+')) {
          if (cleanPhone.startsWith('227') || cleanPhone.startsWith('229')) {
            cleanPhone = '+' + cleanPhone;
          } else if (/^\d{8}$/.test(cleanPhone)) {
            cleanPhone = '+227' + cleanPhone;
          } else {
            cleanPhone = '+' + cleanPhone;
          }
        }
        if (!/^\+[1-9]\d{7,14}$/.test(cleanPhone)) {
          errors.push("Le numéro de téléphone doit être au format international (ex: +22787727501).");
        }
      }

      if (errors.length > 0) {
        return res.status(400).json({
          status: 'error',
          code: 'VALIDATION_ERROR',
          message: errors.join(' '),
          errors,
        });
      }

      // Vérification des doublons (storeName, email, phone)
      const duplicateConditions = [{ storeName }];
      if (cleanEmail) duplicateConditions.push({ email: cleanEmail });
      if (cleanPhone) duplicateConditions.push({ phone: cleanPhone });

      const existingSeller = await SellerRequest.findOne({ $or: duplicateConditions });
      if (existingSeller) {
        let field = 'storeName';
        let msg = 'Ce nom de boutique est déjà utilisé.';
        if (cleanEmail && existingSeller.email === cleanEmail) {
          field = 'email';
          msg = 'Cette adresse email est déjà associée à un compte vendeur.';
        } else if (cleanPhone && existingSeller.phone === cleanPhone) {
          field = 'phone';
          msg = 'Ce numéro de téléphone est déjà associé à un compte vendeur.';
        }
        return res.status(409).json({
          status: 'error',
          code: 'DUPLICATE_ENTRY',
          error: { field, message: msg },
          message: msg,
        });
      }

      // Gestion des fichiers (logo et pièce d'identité)
      let logoUrl = null;
      let ownerIdentityUrl = 'ADMIN_CREATED_VERIFIED'; // Satisfait le required: true du schéma Mongoose

      if (req.files?.logo?.[0]?.path) {
        try {
          const uploadRes = await cloudinary.uploader.upload(req.files.logo[0].path, { folder: 'seller-logos' });
          logoUrl = uploadRes.secure_url;
          try { fs.unlinkSync(req.files.logo[0].path); } catch (_) {}
        } catch (uploadErr) {
          console.error("Erreur upload logo admin:", uploadErr);
          warnings.push("Le logo n'a pas pu être enregistré : ajoutez-le depuis la fiche du vendeur.");
        }
      }

      if (req.files?.ownerIdentity?.[0]?.path) {
        try {
          const uploadRes = await cloudinary.uploader.upload(req.files.ownerIdentity[0].path, { folder: 'seller-documents' });
          ownerIdentityUrl = uploadRes.secure_url;
          try { fs.unlinkSync(req.files.ownerIdentity[0].path); } catch (_) {}
        } catch (uploadErr) {
          console.error("Erreur upload ownerIdentity admin:", uploadErr);
          warnings.push("La pièce d'identité n'a pas pu être enregistrée.");
        }
      }

      // Hachage du mot de passe
      const hashedPassword = await bcrypt.hash(password, 10);

      const resolvedCategory = category && String(category).trim() ? String(category).trim() : 'autre';
      const resolvedStoreType = ['physique', 'enligne', 'hybride'].includes(storeType) ? storeType : 'hybride';
      const resolvedProfile = ['commercant', 'createur', 'hybride'].includes(businessProfile) ? businessProfile : 'hybride';
      const resolvedPlan = ['Starter', 'Pro', 'Business'].includes(planType) ? planType : 'Starter';

      // Création du compte vendeur
      const newSeller = new SellerRequest({
        name,
        userName2,
        ...(cleanEmail ? { email: cleanEmail } : {}),
        ...(cleanPhone ? { phone: cleanPhone } : {}),
        password: hashedPassword,
        storeName,
        storeDescription: storeDescription && String(storeDescription).trim()
          ? String(storeDescription).trim()
          : `Boutique officielle ${storeName}`,
        category: resolvedCategory,
        storeType: resolvedStoreType,
        businessProfile: resolvedProfile,
        city: city && String(city).trim() ? String(city).trim() : 'Niger',
        region: region && String(region).trim() ? String(region).trim() : 'Niamey',
        address: address && String(address).trim() ? String(address).trim() : '',
        ownerIdentity: ownerIdentityUrl,
        ...(logoUrl ? { logo: logoUrl } : {}),
        ...(shippingOriginZoneId ? { shippingOriginZoneId } : {}),
        // ⚡ Immédiatement validé et actif
        isvalid: true,
        validatedAt: new Date(),
        validatedBy: req.user?.id || req.user?._id,
        validationNotes: "Compte créé et validé directement par l'administrateur",
        subscriptionStatus: 'trial',
        suspensionReason: null,
        onboardingCompleted: true,
        accountCreatedAt: new Date(),
        modules: {
          bilanJournalier: true,
          alertesStock: true,
          performanceProduits: true,
          carnetCreances: true,
          rapportPeriodique: true,
        },
      });

      const savedSeller = await newSeller.save();

      // Initialisation de l'abonnement complet (PricingPlan + SubscriptionQueue + History)
      try {
        const subResult = await createInitialSubscription(savedSeller._id, resolvedPlan);

        // Assurer que le compte reste validé (createInitialSubscription met isvalid: false par défaut)
        await SellerRequest.findByIdAndUpdate(savedSeller._id, {
          isvalid: true,
          subscriptionStatus: 'trial',
          suspensionReason: null,
          subscriptionId: subResult.subscription._id,
          trialEndsAt: subResult.subscription.endDate,
        });

        await SubscriptionQueue.findOneAndUpdate(
          { storeId: savedSeller._id },
          { accountStatus: 'trial', lastUpdated: new Date() }
        );
      } catch (subErr) {
        console.error("Avertissement initialisation abonnement:", subErr);
        // Sans abonnement actif, la boutique n'apparaît pas aux clients
        warnings.push("L'abonnement d'essai n'a pas pu être créé : la boutique restera invisible aux clients tant qu'un abonnement n'est pas activé (onglet Abonnements).");
      }

      return res.status(201).json({
        status: 'success',
        message: `Compte vendeur "${savedSeller.storeName}" créé et activé avec succès !`,
        warnings,
        data: {
          seller: {
            id: savedSeller._id,
            name: savedSeller.name,
            userName2: savedSeller.userName2,
            storeName: savedSeller.storeName,
            email: savedSeller.email || null,
            phone: savedSeller.phone || null,
            category: savedSeller.category,
            storeType: savedSeller.storeType,
            businessProfile: savedSeller.businessProfile,
            city: savedSeller.city,
            region: savedSeller.region,
            logo: savedSeller.logo || null,
            isvalid: true,
            subscriptionStatus: 'trial',
            planType: resolvedPlan,
          },
          credentials: {
            identifier: savedSeller.email || savedSeller.phone,
            email: savedSeller.email || null,
            phone: savedSeller.phone || null,
            defaultPassword: password,
          },
        },
      });
    } catch (err) {
      console.error("Erreur création vendeur par admin:", err);
      if (err.code === 11000) {
        const field = Object.keys(err.keyPattern || {})[0] || 'champ';
        const labels = { email: 'Cette adresse email', phone: 'Ce numéro de téléphone', storeName: 'Ce nom de boutique' };
        return res.status(409).json({
          status: 'error',
          code: 'DUPLICATE_ENTRY',
          error: { field },
          message: `${labels[field] || `Ce ${field}`} est déjà utilisé par un autre vendeur.`,
        });
      }
      return res.status(500).json({
        status: 'error',
        message: "Erreur serveur lors de la création du vendeur: " + err.message,
      });
    } finally {
      // Fichiers temporaires de multer : supprimés aussi quand la création est refusée
      for (const f of [...(req.files?.logo || []), ...(req.files?.ownerIdentity || [])]) {
        fs.unlink(f.path, () => {});
      }
    }
  }
);

module.exports = router;