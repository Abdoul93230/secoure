const { SellerRequest, PricingPlan } = require("../Models");
const { createSubscriptionForSeller, createInitialSubscription, getSellerCompleteStatus } = require('./subscriptionController');
const { isSubscriptionRelatedSuspension } = require('../routes/sellerSubscriptionRoutes');
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const privateKeSeller = require("../auth/clefSeller");
const fs = require("fs");

// ─── Validation du verifiedToken émis par registerOtp ────────────────────────
const validateVerifiedToken = (token) => {
  try {
    const payload = jwt.verify(token, privateKeSeller);
    if (payload.purpose !== 'register_verified') return null;
    return payload; // { identifier, method, purpose }
  } catch {
    return null;
  }
};

// Configuration Cloudinary (déjà présente dans votre code)
const cloudinary = require('../cloudinary');

/**
 * Créer un vendeur avec abonnement automatique
 * Version améliorée de votre fonction existante
 */
// const createSellerWithSubscription = async (req, res) => {
//   try {
//     // Récupération et validation des données (votre code existant)
//     let {
//       email,
//       emailp,
//       name,
//       userName2,
//       phone,
//       storeName,
//       storeDescription,
//       category,
//       storeType,
//       region,
//       city,
//       address,
//       postalCode,
//       businessPhone,
//       whatsapp,
//       facebook,
//       instagram,
//       website,
//       openingHours,
//       minimumOrder,
//       password,
//       planType = 'Starter' // Plan par défaut
//     } = req.body;
//     planType=planType[0];
    

//     // Validations (votre code existant)
//     const requiredFields = {
//       email: "L'email est requis",
//       name: "Le nom est requis",
//       userName2: "Le prénom est requis",
//       phone: "Le numéro de téléphone est requis",
//       storeName: "Le nom de la boutique est requis",
//       storeDescription: "La description de la boutique est requise",
//       category: "La catégorie est requise",
//       storeType: "Le type de boutique est requis",
//       region: "La région est requise",
//       city: "La ville est requise",
//       address: "L'adresse est requise",
//       businessPhone: "Le téléphone professionnel est requis",
//       password: "Le mot de passe est requis",
//     };

//     const missingFields = Object.entries(requiredFields)
//       .filter(([field]) => !req.body[field])
//       .map(([field, message]) => ({ field, message }));

//     if (missingFields.length > 0) {
//       return res.status(400).json({
//         status: "error",
//         code: "MISSING_FIELDS",
//         errors: missingFields,
//       });
//     }

//     // Vérifications d'unicité (votre code existant)
//     const existingSeller = await SellerRequest.findOne({
//       $or: [{ email }, { phone }, { storeName }],
//     });

//     if (existingSeller) {
//       return res.status(409).json({
//         status: "error",
//         code: "DUPLICATE_ENTRY",
//         error: {
//           field: existingSeller.email === email ? "email" : 
//                  existingSeller.phone === phone ? "phone" : "storeName",
//           message: existingSeller.email === email ? "Cette adresse e-mail est déjà utilisée" :
//                    existingSeller.phone === phone ? "Ce numero de telephone est déjà utilisée" :
//                    "Ce nom de boutique est déjà utilisé",
//         },
//       });
//     }

//     // Validation du type de plan
//     if (!['Starter', 'Pro', 'Business'].includes(planType)) {
//       return res.status(400).json({
//         status: "error",
//         code: "INVALID_PLAN_TYPE",
//         error: {
//           field: "planType",
//           message: "Type de plan invalide. Plans disponibles: Starter, Pro, Business"
//         }
//       });
//     }

//     // Validation des fichiers (votre code existant)
//     if (!req.files?.ownerIdentity) {
//       return res.status(400).json({
//         status: "error",
//         code: "MISSING_FILES",
//         error: {
//           field: "ownerIdentity",
//           message: "La pièce d'identité est requise",
//         },
//       });
//     }

//     // Upload des fichiers (votre code existant)
//     let ownerIdentityUrl = null;
//     let logoUrl = null;

//     try {
//       if (req.files.ownerIdentity) {
//         const ownerIdentityResult = await cloudinary.uploader.upload(
//           req.files.ownerIdentity[0].path,
//           { folder: "seller-documents" }
//         );
//         ownerIdentityUrl = ownerIdentityResult.secure_url;
//       }

//       if (req.files.logo) {
//         const logoResult = await cloudinary.uploader.upload(
//           req.files.logo[0].path,
//           { folder: "seller-logos" }
//         );
//         logoUrl = logoResult.secure_url;
//       }
//     } catch (uploadError) {
//       return res.status(500).json({
//         status: "error",
//         code: "UPLOAD_ERROR",
//         message: "Erreur lors de l'upload des fichiers",
//         error: process.env.NODE_ENV === "development" ? uploadError.message : undefined,
//       });
//     }

//     // Hashage du mot de passe
//     const hashedPassword = await bcrypt.hash(password, 10);

//     // Création du vendeur
//     const newSeller = new SellerRequest({
//       email,
//       emailp: emailp?.length !== 0 ? emailp : null,
//       name,
//       userName2,
//       phone,
//       password: hashedPassword,
//       storeName,
//       storeDescription,
//       category,
//       storeType,
//       region,
//       city,
//       address,
//       postalCode,
//       businessPhone,
//       whatsapp,
//       facebook,
//       instagram,
//       website,
//       openingHours,
//       minimumOrder,
//       ownerIdentity: ownerIdentityUrl,
//       logo: logoUrl,
//       subscriptionStatus: 'active', // Nouveau champ
//       onboardingCompleted: false,    // Nouveau champ
//     });

//     const savedSeller = await newSeller.save();

//     // Création automatique de l'abonnement
//     try {
//       const subscription = await createSubscriptionForSeller(savedSeller._id, planType);
      
//       // Mise à jour du vendeur avec l'ID de l'abonnement
//       await SellerRequest.findByIdAndUpdate(savedSeller._id, {
//         subscriptionId: subscription._id
//       });

//       // Réponse avec informations sur l'abonnement
//       return res.status(201).json({
//         status: "success",
//         message: "Votre boutique a été créée avec succès !",
//         data: {
//           seller: {
//             id: savedSeller._id,
//             email: savedSeller.email,
//             storeName: savedSeller.storeName,
//             subscriptionStatus: 'active'
//           },
//           subscription: {
//             id: subscription._id,
//             planType: subscription.planType,
//             status: subscription.status,
//             startDate: subscription.startDate,
//             endDate: subscription.endDate,
//             trialPeriod: planType === 'Starter' ? '3 mois gratuits' : null,
//             nextSteps: [
//               "Complétez votre profil de boutique",
//               "Ajoutez vos premiers produits",
//               "Configurez vos méthodes de paiement",
//               planType === 'Starter' ? "Profitez de vos 3 mois gratuits !" : "Votre abonnement est actif"
//             ]
//           }
//         },
//       });

//     } catch (subscriptionError) {
//       // Si l'abonnement échoue, supprimer le vendeur créé
//       await SellerRequest.findByIdAndDelete(savedSeller._id);
      
//       return res.status(500).json({
//         status: "error",
//         code: "SUBSCRIPTION_ERROR",
//         message: "Erreur lors de la création de l'abonnement",
//         error: process.env.NODE_ENV === "development" ? subscriptionError.message : undefined,
//       });
//     }

//   } catch (error) {
//     console.error("Erreur création vendeur:", error);

//     // Nettoyage des fichiers en cas d'erreur
//     if (req.files) {
//       if (req.files.ownerIdentity) fs.unlinkSync(req.files.ownerIdentity[0].path);
//       if (req.files.logo) fs.unlinkSync(req.files.logo[0].path);
//     }

//     if (error.code === 11000) {
//       const field = Object.keys(error.keyPattern)[0];
//       return res.status(409).json({
//         status: "error",
//         code: "DUPLICATE_KEY",
//         error: {
//           field,
//           message: `Ce ${field} existe déjà dans notre système`,
//         },
//       });
//     }

//     return res.status(500).json({
//       status: "error",
//       code: "SERVER_ERROR",
//       message: "Erreur lors de la création du compte",
//       error: process.env.NODE_ENV === "development" ? error.message : undefined,
//     });
//   }
// };
const createSellerWithSubscription = async (req, res) => {
  try {
    let {
      email, emailp, name, userName2, phone, storeName, storeDescription,
      category, storeType, region, city, address,
      whatsapp, facebook, instagram, website, openingHours, minimumOrder, password,
      planType, verifiedToken,
    } = req.body;

    // ── 1. Valider le verifiedToken OTP ──────────────────────────────────────
    if (!verifiedToken) {
      return res.status(400).json({
        status: "error",
        code: "MISSING_VERIFIED_TOKEN",
        message: "Vérification OTP requise avant la création du compte.",
      });
    }
    const verified = validateVerifiedToken(verifiedToken);
    if (!verified) {
      return res.status(401).json({
        status: "error",
        code: "INVALID_VERIFIED_TOKEN",
        message: "Le token de vérification est invalide ou expiré. Recommencez la vérification OTP.",
      });
    }

    // L'identifiant vérifié est celui du token — pas ce que le client envoie
    if (verified.method === 'email') {
      email = verified.identifier;
    } else {
      phone = verified.identifier;
    }

    // Convention : region = pays, city = région (anciennes versions de l'app envoyaient l'inverse)
    {
      const { COUNTRIES } = require('../services/sellerLocationFix');
      if (COUNTRIES.includes(city) && !COUNTRIES.includes(region)) [region, city] = [city, region];
    }

    // ── 2. Champs obligatoires ────────────────────────────────────────────────
    const resolvedPlanType = ['Starter', 'Pro', 'Business'].includes(planType) ? planType : 'Starter';

    const required = { name: "Le nom est requis", userName2: "Le prénom est requis",
      storeName: "Le nom de la boutique est requis", category: "La catégorie est requise",
      storeType: "Le type de boutique est requis", region: "La région est requise",
      city: "La ville est requise", password: "Le mot de passe est requis" };

    // email OU phone doit être présent (l'un des deux peut être absent)
    if (!email && !phone) {
      return res.status(400).json({ status: "error", code: "MISSING_FIELDS",
        errors: [{ field: "identifier", message: "Email ou téléphone requis." }] });
    }

    const missingFields = Object.entries(required)
      .filter(([f]) => !req.body[f] && !{ name, userName2, storeName, category, storeType, region, city, password }[f])
      .map(([f, m]) => ({ field: f, message: m }));

    if (missingFields.length > 0) {
      return res.status(400).json({ status: "error", code: "MISSING_FIELDS", errors: missingFields });
    }

    // ── 3. Unicité ────────────────────────────────────────────────────────────
    const orClauses = [{ storeName }];
    if (email) orClauses.push({ email });
    if (phone) orClauses.push({ phone });
    const existingSeller = await SellerRequest.findOne({ $or: orClauses });

    if (existingSeller) {
      const field = email && existingSeller.email === email ? "email"
        : phone && existingSeller.phone === phone ? "phone" : "storeName";
      const msg = field === "email" ? "Cette adresse e-mail est déjà utilisée"
        : field === "phone" ? "Ce numéro de téléphone est déjà utilisé"
        : "Ce nom de boutique est déjà utilisé";
      return res.status(409).json({ status: "error", code: "DUPLICATE_ENTRY", error: { field, message: msg } });
    }

    // ── 4. Pièce d'identité obligatoire ──────────────────────────────────────
    if (!req.files?.ownerIdentity) {
      return res.status(400).json({
        status: "error",
        code: "MISSING_FILES",
        error: { field: "ownerIdentity", message: "La pièce d'identité est requise" },
      });
    }

    // Upload des fichiers (votre code existant)
    let ownerIdentityUrl = null;
    let logoUrl = null;

    try {
      if (req.files.ownerIdentity) {
        const ownerIdentityResult = await cloudinary.uploader.upload(
          req.files.ownerIdentity[0].path,
          { folder: "seller-documents" }
        );
        ownerIdentityUrl = ownerIdentityResult.secure_url;
      }

      if (req.files.logo) {
        const logoResult = await cloudinary.uploader.upload(
          req.files.logo[0].path,
          { folder: "seller-logos" }
        );
        logoUrl = logoResult.secure_url;
      }
    } catch (uploadError) {
      return res.status(500).json({
        status: "error",
        code: "UPLOAD_ERROR",
        message: "Erreur lors de l'upload des fichiers",
        error: process.env.NODE_ENV === "development" ? uploadError.message : undefined,
      });
    }

    // Hashage du mot de passe
    const hashedPassword = await bcrypt.hash(password, 10);

    // Livraison v3 : lieu d'expédition choisi dans la liste officielle (facultatif à l'inscription)
    let shippingOriginZoneId = null;
    if (req.body.shippingOriginZoneId) {
      const { describeCustomerZone } = require('../services/shipping/customerZone');
      const zone = await describeCustomerZone(req.body.shippingOriginZoneId).catch(() => null);
      if (zone) shippingOriginZoneId = zone.id;
    }

    // Création du vendeur
    const newSeller = new SellerRequest({
      ...(shippingOriginZoneId && { shippingOriginZoneId }),
      ...(email && { email }),
      ...(phone && { phone }),
      emailp: emailp?.length ? emailp : null,
      name,
      userName2,
      password: hashedPassword,
      storeName,
      storeDescription,
      category,
      storeType,
      region,
      city,
      address,
      whatsapp,
      facebook,
      instagram,
      website,
      openingHours,
      minimumOrder,
      ownerIdentity: ownerIdentityUrl,
      logo: logoUrl,
      subscriptionStatus: 'trial',
      isvalid: false,
      onboardingCompleted: false,
      accountCreatedAt: new Date(),
      // L'essai gratuit démarre à la validation par l'équipe, pas maintenant
      trialStartsOnApproval: true,
      // Formulaire complet : dossier directement envoyé pour validation
      onboardingStatus: 'submitted',
      onboardingSubmittedAt: new Date(),
      signupFlow: 'full',
    });

    const savedSeller = await newSeller.save();

    // Création automatique de l'abonnement d'essai selon le plan choisi
    try {
      const subscriptionResult = await createInitialSubscription(savedSeller._id, resolvedPlanType);

      await SellerRequest.findByIdAndUpdate(savedSeller._id, {
        subscriptionId: subscriptionResult.subscription._id,
        trialEndsAt: subscriptionResult.subscription.endDate
      });

      const trialMonths = Math.max(1, Math.round(
        (new Date(subscriptionResult.subscription.endDate) - new Date(subscriptionResult.subscription.startDate)) / (30 * 24 * 3600 * 1000)
      ));
      const trialLabel = `${trialMonths} mois`;

      // Parrainage entre vendeurs (code vu sur un badge)
      try { await require('../services/sellerReferral').attachReferrer(savedSeller._id, req.body?.sellerRef); } catch (e) { console.warn('parrainage vendeur:', e.message); }

      // Prévenir l'équipe qu'une demande attend une validation
      require('../services/adminSignupAlert').notifyAdminsNewSeller(
        { ...savedSeller.toObject(), ownerIdentity: ownerIdentityUrl }
      );

      return res.status(201).json({
        status: "success",
        message: "🎉 Votre boutique a été créée avec succès !",
        data: {
          seller: {
            id: savedSeller._id,
            email: savedSeller.email,
            storeName: savedSeller.storeName,
            name: savedSeller.name,
            subscriptionStatus: 'trial'
          },
          trialSubscription: {
            id: subscriptionResult.subscription._id,
            planType: resolvedPlanType,
            status: 'trial',
            startDate: subscriptionResult.subscription.startDate,
            endDate: subscriptionResult.subscription.endDate,
            // L'essai ne court pas encore : il démarre à la validation de la boutique
            startsOnApproval: true,
            daysRemaining: trialMonths * 30,
            trialMonths,
            benefits: resolvedPlanType === 'Starter'
              ? [
                  `✨ ${trialLabel} d'accès gratuit`,
                  "📦 Jusqu'à 30 produits",
                  "🛒 Boutique visible sur la marketplace (commission 5 %)",
                  "🖥️ Caisse POS incluse",
                  "📱 Paiements mobile money",
                  "💬 Support email"
                ]
              : resolvedPlanType === 'Pro'
              ? [
                  `✨ ${trialLabel} d'accès gratuit`,
                  "📦 Produits & variantes illimités",
                  "🖥️ Caisse POS incluse",
                  "💳 Carte bancaire + Mobile Money",
                  "⭐ Visibilité prioritaire marketplace"
                ]
              : [
                  `✨ ${trialLabel} d'accès gratuit`,
                  "📦 Produits & variantes illimités",
                  "🖥️ Caisse POS incluse",
                  "💰 Commission la plus basse (2%)",
                  "👑 Visibilité premium + sponsoring"
                ]
          },
          onboarding: {
            currentStep: 1,
            totalSteps: 4,
            nextSteps: [
              {
                step: 1,
                title: "Complétez votre profil",
                description: "Ajoutez votre logo et informations complètes",
                completed: !!logoUrl
              },
              {
                step: 2,  
                title: "Ajoutez vos premiers produits",
                description: "Créez votre catalogue de base",
                completed: false
              },
              {
                step: 3,
                title: "Configurez vos méthodes de paiement",
                description: "Paramétrez comment recevoir vos paiements",
                completed: false
              },
              {
                step: 4,
                title: "Explorez les fonctionnalités",
                description: "Découvrez toutes les possibilités de votre boutique",
                completed: false
              }
            ]
          },
          importantNotes: [
            `🆓 Votre essai gratuit de ${trialLabel} commencera le jour où votre boutique sera validée`,
            "⏳ Notre équipe vérifie votre dossier (24 à 48 h ouvrées en général)",
            "⏰ Vous pourrez renouveler jusqu'à 30 jours avant la fin de l'essai",
            "🔄 Vos paramètres et données seront conservés lors du renouvellement",
            "💡 Profitez de cette période pour explorer toutes les fonctionnalités"
          ]
        },
      });

    } catch (subscriptionError) {
      // Si l'abonnement échoue, supprimer le vendeur créé
      await SellerRequest.findByIdAndDelete(savedSeller._id);
      console.log({subscriptionError});
      
      return res.status(500).json({
        status: "error",
        code: "SUBSCRIPTION_ERROR",
        message: "Erreur lors de la création de l'abonnement d'essai",
        error: process.env.NODE_ENV === "development" ? subscriptionError.message : undefined,
      });
    }

  } catch (error) {
    console.error("Erreur création vendeur avec essai:", error);

    // Nettoyage des fichiers en cas d'erreur
    if (req.files) {
      if (req.files.ownerIdentity) fs.unlinkSync(req.files.ownerIdentity[0].path);
      if (req.files.logo) fs.unlinkSync(req.files.logo[0].path);
    }

    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern)[0];
      return res.status(409).json({
        status: "error", 
        code: "DUPLICATE_KEY",
        error: {
          field,
          message: `Ce ${field} existe déjà dans notre système`,
        },
      });
    }

    return res.status(500).json({
      status: "error",
      code: "SERVER_ERROR", 
      message: "Erreur lors de la création du compte",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

// ─── Inscription simplifiée ─────────────────────────────────────────────────
// Réponse de connexion d'un compte en préparation : il entre dans l'app pour compléter sa boutique.
const preparationLoginPayload = async (user, completeStatus = null, message = "Connexion réussie !") => {
  const onboarding = require('../services/sellerOnboarding');
  const checklist = await onboarding.getChecklist(user);
  const token = jwt.sign(
    { userId: user._id, role: "seller", accountStatus: "preparing", accountValid: false },
    privateKeSeller,
    { expiresIn: "20d" }
  );
  return {
    message,
    token,
    accountStatus: 'preparing',
    onboarding: checklist,
    user: {
      id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      storeName: user.storeName,
      isvalid: false,
      subscriptionStatus: 'preparing',
      onboardingStatus: checklist.status,
      onboardingCompleted: false,
      token,
    },
    subscription: {
      current: completeStatus?.activeSubscription || null,
      statusInfo: { status: 'preparing', blocked: false },
      daysRemaining: 0,
    },
    accessibility: {
      canAddProducts: true,
      canManageStore: true,
      canReceiveOrders: false,
      canAccessReports: true,
      restrictedFeatures: ['order_processing'],
    },
  };
};

/**
 * POST /createSellerQuick — ouvrir sa boutique en 1 minute.
 * Corps : { verifiedToken (téléphone OU e-mail vérifié), storeName, password, country?, planType? }
 * Le reste (nom, activité, localisation, pièce d'identité, produits) se complète ensuite dans l'app.
 */
const createSellerQuick = async (req, res) => {
  try {
    const onboarding = require('../services/sellerOnboarding');
    const { verifiedToken, password, country, planType } = req.body || {};
    const storeName = String(req.body?.storeName || '').trim().replace(/\s+/g, ' ');

    const verified = verifiedToken && validateVerifiedToken(verifiedToken);
    if (!verified) {
      return res.status(401).json({
        status: "error", code: verifiedToken ? "INVALID_VERIFIED_TOKEN" : "MISSING_VERIFIED_TOKEN",
        message: "Vérifiez d'abord votre numéro ou votre e-mail (le code a peut-être expiré).",
      });
    }
    const email = verified.method === 'email' ? verified.identifier : null;
    const phone = verified.method === 'email' ? null : verified.identifier;

    const errors = [];
    if (storeName.length < 2 || storeName.length > 60) errors.push({ field: "storeName", message: "Le nom de la boutique doit faire entre 2 et 60 caractères." });
    if (!password || String(password).length < 8) errors.push({ field: "password", message: "Le mot de passe doit contenir au moins 8 caractères." });
    if (errors.length) return res.status(400).json({ status: "error", code: "MISSING_FIELDS", errors, error: errors[0] });

    // Unicité (nom de boutique insensible à la casse)
    const escaped = storeName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const or = [{ storeName: new RegExp(`^${escaped}$`, 'i') }];
    if (email) or.push({ email });
    if (phone) or.push({ phone });
    const existing = await SellerRequest.findOne({ $or: or }).select('email phone storeName').lean();
    if (existing) {
      const field = email && existing.email === email ? "email" : phone && existing.phone === phone ? "phone" : "storeName";
      const message = field === "email" ? "Cette adresse e-mail a déjà un compte vendeur. Connectez-vous."
        : field === "phone" ? "Ce numéro a déjà un compte vendeur. Connectez-vous."
        : "Ce nom de boutique est déjà pris. Essayez une variante.";
      return res.status(409).json({ status: "error", code: "DUPLICATE_ENTRY", error: { field, message }, message });
    }

    // Pays : indicatif du téléphone, sinon choix éventuel (inscription par e-mail)
    const pays = (phone && onboarding.countryFromPhone(phone))
      || (Object.values(onboarding.DIAL_TO_COUNTRY).includes(country) ? country : null);

    const seller = await new SellerRequest({
      ...(email && { email }),
      ...(phone && { phone }),
      storeName,
      password: await bcrypt.hash(String(password), 10),
      ...(pays && { region: pays }),
      onboardingStatus: 'preparing',
      trialStartsOnApproval: true,
      subscriptionStatus: 'trial',
      isvalid: false,
      onboardingCompleted: false,
      accountCreatedAt: new Date(),
      signupMethod: verified.method === 'email' ? 'email' : 'phone',
      signupFlow: 'quick',
    }).save();

    try {
      const plan = ['Starter', 'Pro', 'Business'].includes(planType) ? planType : 'Starter';
      const sub = await createInitialSubscription(seller._id, plan);
      await SellerRequest.collection.updateOne({ _id: seller._id }, { $set: { subscriptionId: sub.subscription._id } });
    } catch (subscriptionError) {
      await SellerRequest.findByIdAndDelete(seller._id);
      console.error("createSellerQuick abonnement:", subscriptionError);
      return res.status(500).json({ status: "error", code: "SUBSCRIPTION_ERROR", message: "Erreur lors de la création du compte. Réessayez." });
    }

    // Parrainage entre vendeurs (code vu sur un badge)
    try { await require('../services/sellerReferral').attachReferrer(seller._id, req.body?.sellerRef); } catch (e) { console.warn('parrainage vendeur:', e.message); }

    const fresh = await SellerRequest.findById(seller._id);
    const payload = await preparationLoginPayload(fresh, null, "🎉 Votre boutique est créée ! Complétez-la pour la mettre en ligne.");
    return res.status(201).json({ status: "success", ...payload });
  } catch (error) {
    console.error("createSellerQuick:", error);
    if (error.code === 11000) {
      const field = Object.keys(error.keyPattern || {})[0] || "storeName";
      return res.status(409).json({ status: "error", code: "DUPLICATE_KEY", error: { field, message: "Ce compte existe déjà." }, message: "Ce compte existe déjà." });
    }
    return res.status(500).json({ status: "error", code: "SERVER_ERROR", message: "Erreur lors de la création du compte." });
  }
};

const loginWithSubscriptionCheck = async (req, res) => {
  try {
    const { email, phoneNumber, identifier, phone, password } = req.body;

    // Détection et nettoyage des identifiants (email ou téléphone)
    const rawInput = (identifier || email || phoneNumber || phone || '').toString().trim();
    const rawEmail = email ? String(email).trim() : (rawInput.includes('@') ? rawInput : null);
    const rawPhone = (phoneNumber || phone) ? String(phoneNumber || phone).trim() : (!rawInput.includes('@') && /\d{5,}/.test(rawInput) ? rawInput : null);

    let user = null;

    // 1. Recherche par email (insensible à la casse, correspondance exacte)
    if (rawEmail) {
      user = await SellerRequest.findOne({
        email: { $regex: new RegExp(`^${rawEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }
      });
    }

    // 2. Recherche par téléphone : correspondance EXACTE sur le numéro de connexion (E.164).
    //    Pas de numéro pro de la boutique ni de comparaison sur les derniers chiffres :
    //    deux vendeurs de pays différents peuvent partager les 8 derniers chiffres.
    let phoneMatches = [];
    if (!user && rawPhone) {
      const compact = rawPhone.replace(/[\s.()-]/g, '');
      let digits = compact.replace(/\D/g, '');
      if (!compact.startsWith('+') && digits.startsWith('00')) digits = digits.slice(2); // 00227… → 227…
      const candidates = new Set([compact]); // format saisi, au cas où un ancien compte l'aurait gardé
      if (compact.startsWith('+') || compact.startsWith('00') || digits.length > 8) candidates.add(`+${digits}`);
      if (digits.length === 8) candidates.add(`+227${digits}`); // numéro nigérien saisi sans indicatif
      phoneMatches = await SellerRequest.find({ phone: { $in: [...candidates] } }).limit(5);
      if (phoneMatches.length === 1) user = phoneMatches[0];
    }

    // Plusieurs comptes pour le même numéro (anciens formats) : le mot de passe désigne le bon
    if (!user && phoneMatches.length > 1) {
      for (const candidate of phoneMatches) {
        if (candidate.password && (await bcrypt.compare(password || '', candidate.password))) {
          user = candidate;
          break;
        }
      }
      if (!user) return res.status(400).json({ message: "Mot de passe incorrect !" });
    }

    if (!user) {
      return res.status(400).json({
        message: "Cet e-mail ou numéro de téléphone n'est pas enregistré !"
      });
    }

    // Vérification du mot de passe
    const isValidPassword = await bcrypt.compare(password, user.password);
    if (!isValidPassword) {
      return res.status(400).json({ message: "Mot de passe incorrect !" });
    }

        // Obtenir le statut complet avec la nouvelle logique
    const completeStatus = await getSellerCompleteStatus(user._id);
      user = completeStatus?.seller || user;
    // console.log({completeStatus});
    

    // Vérification de la validation du compte vendeur
    if (!user.isvalid) {
      const suspensionReason = user.suspensionReason || "";
      // Même classification que sellerSubscriptionRoutes (requireSeller des routes
      // abonnement) : distinguer une suspension ADMINISTRATIVE d'une suspension
      // liée à l'abonnement. Un vendeur suspendu pour défaut d'abonnement doit
      // pouvoir accéder à la page abonnement pour se réactiver → on lui fournit
      // un token de réabonnement (1 jour). Un bloc admin explicite reste bloqué.
      const isSubscriptionSuspension = isSubscriptionRelatedSuspension(suspensionReason);

      // ── Bloc admin explicite (raison renseignée, non liée à l'abonnement) ──
      const isRejected = user.accountReview?.status === 'rejected';
      if ((suspensionReason && !isSubscriptionSuspension) || isRejected) {
        return res.status(403).json({
          message: suspensionReason,
          code: isRejected ? 'ACCOUNT_REJECTED' : 'ACCOUNT_BLOCKED',
          isAdminBlock: true,
          accountStatus: isRejected ? 'rejected' : 'blocked',
          suspensionReason,
        });
      }

      // ── Compte jamais validé (essai pas encore démarré) : mode préparation ──
      // Il entre dans l'app pour compléter sa boutique et préparer ses produits (invisibles
      // des clients), puis l'envoie pour validation. Même si une ancienne tâche automatique
      // l'avait marqué suspendu pendant l'attente.
      if (require('../services/sellerOnboarding').isPreparationAccount(user)) {
        return res.json(await preparationLoginPayload(user, completeStatus));
      }

      // ── Suspension pour défaut d'abonnement, OU compte sans aucun abonnement ──
      // Signaux univoques uniquement : raison liée à l'abonnement, absence totale
      // d'abonnement (pas de queue), ou statut explicitement "suspended+blocked".
      // ⚠️ On exclut volontairement les statuts trial/active (upgrade_plan,
      // canCreateRequest) pour ne pas capturer les comptes en attente de validation
      // qui ont un essai actif → eux doivent aller vers /ValidationDemandeStore.
      const isNoSubscription = completeStatus?.status === 'no_subscription';
      const isStatusBlockedSuspended =
        completeStatus?.statusInfo?.blocked === true &&
        completeStatus?.statusInfo?.status === 'suspended';
      const shouldProvideResubscriptionToken =
        (suspensionReason && isSubscriptionSuspension) ||
        isNoSubscription ||
        isStatusBlockedSuspended;

      const resubscriptionToken = shouldProvideResubscriptionToken
        ? jwt.sign(
            {
              userId: user._id,
              role: "seller",
              purpose: "resubscription",
              subscriptionStatus: "suspended",
              planType: completeStatus.activeSubscription?.planType,
              accountValid: false,
              restricted: true,
            },
            privateKeSeller,
            { expiresIn: "1d" }
          )
        : null;

      if (resubscriptionToken) {
        // Format attendu par les frontends :
        // - Web (Sellers/Login.js) : 403 + token + canReactivate → /abonnement
        // - Mobile (authStore.js)  : 403 + token + accountStatus 'suspended' → mur d'abonnement
        return res.status(403).json({
          message: suspensionReason || "Aucun abonnement actif. Renouvelez votre abonnement pour réactiver votre compte.",
          accountStatus: 'suspended',
          canReactivate: true,
          suspensionReason: suspensionReason || null,
          statusInfo: completeStatus?.statusInfo,
          user: {
            id: user._id,
            name: user.name,
            email: user.email,
            storeName: user.storeName,
            isvalid: user.isvalid,
            subscriptionStatus: 'suspended'
          },
          subscription: {
            current: completeStatus.activeSubscription,
            statusInfo: completeStatus.statusInfo,
            lastPlan: completeStatus.activeSubscription?.planType
          },
          accessibility: {
            canAddProducts: false,
            canManageStore: false,
            canReceiveOrders: false,
            canAccessReports: false,
            canResubscribe: true, // Permission spéciale pour le réabonnement
            allowedPages: ['subscription', 'payment', 'profile'],
            restrictedFeatures: ['product_management', 'order_processing', 'store_settings']
          },
          completeStatus,
          token: resubscriptionToken
        });
      }

      // ── Compte simplement en attente de validation administrative (inscription récente) ──
      return res.status(403).json({
        message: "Votre compte est en attente de validation administrative.",
        accountStatus: 'pending_validation',
        suspensionReason: null,
        nextSteps: [
          "Votre dossier est en cours de vérification par nos équipes",
          "Vous recevrez un email de confirmation une fois validé",
          "Délai moyen de validation: 24-48h ouvrées",
          "Contactez le support si urgent: support@ihambaobab.com"
        ],
        completeStatus,
      });
    }


    // console.log({completeStatus});
    

    if(completeStatus?.status === "no_subscription"){
      
       const resubscriptionToken = jwt.sign(
        {
          userId: user._id,
          role: "seller",
          purpose: "resubscription", // Indication que ce token est pour le réabonnement uniquement
          subscriptionStatus: "suspended",
          planType: completeStatus.activeSubscription?.planType,
          accountValid: false,
          restricted: true // Flag pour indiquer les limitations d'accès
        },
        privateKeSeller,
        { expiresIn: "1d" } // Durée plus courte pour ce token spécial
      );
      return res.status(403).json({
        message: "Vous avez auccun abonnement actif. Renouvelez votre abonnement pour réactiver.",
        accountStatus: 'suspended',
        statusInfo: completeStatus.statusInfo,
        canReactivate: true,
        token: resubscriptionToken, // Token pour accéder à la page de réabonnement
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          storeName: user.storeName,
          isvalid: user.isvalid,
          subscriptionStatus: 'suspended'
        },
        subscription: {
          current: completeStatus.activeSubscription,
          statusInfo: completeStatus.statusInfo,
          lastPlan: completeStatus.activeSubscription?.planType // Pour suggérer le même plan
        },
        accessibility: {
          canAddProducts: false,
          canManageStore: false,
          canReceiveOrders: false,
          canAccessReports: false,
          canResubscribe: true, // Permission spéciale pour le réabonnement
          allowedPages: ['subscription', 'payment',], // Pages accessibles
          restrictedFeatures: ['product_management', 'order_processing', 'store_settings']
        }
      });
    }

    // Vérification si le compte est bloqué définitivement
    if (completeStatus.statusInfo?.blocked && completeStatus.statusInfo.status === 'suspended') {
      // Générer un token limité pour permettre le réabonnement
      const resubscriptionToken = jwt.sign(
        {
          userId: user._id,
          role: "seller",
          purpose: "resubscription", // Indication que ce token est pour le réabonnement uniquement
          subscriptionStatus: "suspended",
          planType: completeStatus.activeSubscription?.planType,
          accountValid: false,
          restricted: true // Flag pour indiquer les limitations d'accès
        },
        privateKeSeller,
        { expiresIn: "1d" } // Durée plus courte pour ce token spécial
      );

      return res.status(403).json({
        message: "Votre compte est suspendu. Renouvelez votre abonnement pour réactiver.",
        accountStatus: 'suspended',
        statusInfo: completeStatus.statusInfo,
        canReactivate: true,
        token: resubscriptionToken, // Token pour accéder à la page de réabonnement
        user: {
          id: user._id,
          name: user.name,
          email: user.email,
          storeName: user.storeName,
          isvalid: user.isvalid,
          subscriptionStatus: 'suspended'
        },
        subscription: {
          current: completeStatus.activeSubscription,
          statusInfo: completeStatus.statusInfo,
          lastPlan: completeStatus.activeSubscription?.planType // Pour suggérer le même plan
        },
        accessibility: {
          canAddProducts: false,
          canManageStore: false,
          canReceiveOrders: false,
          canAccessReports: false,
          canResubscribe: true, // Permission spéciale pour le réabonnement
          allowedPages: ['subscription', 'payment', 'profile'], // Pages accessibles
          restrictedFeatures: ['product_management', 'order_processing', 'store_settings']
        }
      });
    }

    // Générer le token avec informations complètes pour les comptes actifs
    const token = jwt.sign(
      {
        userId: user._id,
        role: "seller",
        subscriptionStatus: completeStatus.statusInfo?.status,
        planType: completeStatus.activeSubscription?.planType,
        accountValid: !completeStatus.statusInfo?.blocked
      },
      privateKeSeller,
      { expiresIn: "20d" }
    );

    return res.json({
      message: "Connexion réussie !",
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        storeName: user.storeName,
        isvalid: user.isvalid,
        subscriptionStatus: completeStatus.statusInfo?.status,
        onboardingCompleted: user.onboardingCompleted || false,
        token
      },
      subscription: {
        current: completeStatus.activeSubscription,
        queue: completeStatus.queueInfo,
        statusInfo: completeStatus.statusInfo,
        daysRemaining: completeStatus.statusInfo?.status === 'trial' || completeStatus.statusInfo?.status === 'active' 
          ? Math.ceil((completeStatus.activeSubscription?.endDate - new Date()) / (1000 * 60 * 60 * 24)) 
          : 0
      },
      accessibility: {
        canAddProducts: !completeStatus.statusInfo?.blocked,
        canManageStore: !completeStatus.statusInfo?.blocked,
        canReceiveOrders: !completeStatus.statusInfo?.blocked,
        canAccessReports: !completeStatus.statusInfo?.blocked,
        restrictedFeatures: completeStatus.statusInfo?.blocked 
          ? ['product_management', 'order_processing', 'store_settings']
          : []
      }
    });

  } catch (error) {
    console.error("Erreur login vendeur:", error);
    return res.status(500).json({
      message: "Désolé, la connexion n'a pas pu être établie. Veuillez réessayer !",
      error: error.message
    });
  }
};

/**
 * Obtenir les informations du vendeur avec son abonnement
 */
const getSellerWithSubscription = async (req, res) => {
  try {
    const { Id } = req.params;

    const seller = await SellerRequest.findById(Id);
    if (!seller) {
      return res.status(404).json({
        status: 'error',
        message: "Vendeur non trouvé"
      });
    }

    const subscription = await PricingPlan.findOne({ storeId: Id });

    // Calcul des statistiques d'utilisation du plan
    let usageStats = {};
    if (subscription) {
      // Ici vous pourriez calculer l'utilisation réelle vs les limites du plan
      // Par exemple: nombre de produits créés vs limite du plan
      usageStats = {
        productsUsed: 0, // À calculer selon vos données
        productsLimit: subscription.features?.productManagement?.maxProducts || -1,
        categoriesUsed: 0, // À calculer
        categoriesLimit: subscription.features?.productManagement?.maxCategories || -1,
      };
    }

    return res.json({
      status: 'success',
      message: `Informations du vendeur: ${seller.name}`,
      data: {
        seller,
        subscription: subscription ? {
          ...subscription.toObject(),
          daysUntilExpiry: subscription.endDate ? 
            Math.ceil((new Date(subscription.endDate) - new Date()) / (1000 * 60 * 60 * 24)) : null
        } : null,
        usageStats
      }
    });
  } catch (error) {
    console.error("Erreur récupération vendeur:", error);
    return res.status(500).json({
      status: 'error',
      message: "Erreur lors de la récupération du vendeur",
      error: error.message
    });
  }
};

/**
 * Vérifier si un vendeur peut effectuer une action selon son plan
 */
const checkPlanLimits = async (sellerId, action, currentCount = 0) => {
  try {
    const subscription = await PricingPlan.findOne({ 
      storeId: sellerId, 
      status: 'active' 
    });

    if (!subscription) {
      return { allowed: false, reason: 'Aucun abonnement actif' };
    }

    const features = subscription.features;

    switch (action) {
      case 'add_product':
        const maxProducts = features.productManagement.maxProducts;
        if (maxProducts !== -1 && currentCount >= maxProducts) {
          return { 
            allowed: false, 
            reason: `Limite de produits atteinte (${maxProducts})`,
            upgrade: true
          };
        }
        break;

      case 'add_category':
        const maxCategories = features.productManagement.maxCategories;
        if (maxCategories !== -1 && currentCount >= maxCategories) {
          return { 
            allowed: false, 
            reason: `Limite de catégories atteinte (${maxCategories})`,
            upgrade: true
          };
        }
        break;

      case 'use_email_marketing':
        if (!features.marketing.emailMarketing) {
          return { 
            allowed: false, 
            reason: 'Email marketing non disponible dans votre plan',
            upgrade: true
          };
        }
        break;

      case 'accept_card_payment':
        if (!features.paymentOptions.cardPayment) {
          return { 
            allowed: false, 
            reason: 'Paiement par carte non disponible dans votre plan',
            upgrade: true
          };
        }
        break;
    }

    return { allowed: true };
  } catch (error) {
    console.error('Erreur vérification limites plan:', error);
    return { allowed: false, reason: 'Erreur système' };
  }
};

module.exports = {
  createSellerWithSubscription,
  createSellerQuick,
  preparationLoginPayload,
  loginWithSubscriptionCheck,
  getSellerWithSubscription,
  checkPlanLimits,

  // Réexporter vos fonctions existantes
  updateSeller: require('../storeController').updateSeller,
  deleteSeller: require('../storeController').deleteSeller,
  validerDemandeVendeur: require('../storeController').validerDemandeVendeur,
  getSellers: require('../storeController').getSellers,
  setImage: require('../storeController').setImage,
  findSellerByName: require('../storeController').findSellerByName,
  createPricingPlan: require('../storeController').createPricingPlan,
  getPricingPlan: require('../storeController').getPricingPlan,
  getStorePlan: require('../storeController').getStorePlan,
  updatePricingPlan: require('../storeController').updatePricingPlan,
  deletePricingPlan: require('../storeController').deletePricingPlan,
  listPricingPlans: require('../storeController').listPricingPlans,
  seller_orders: require('../storeController').seller_orders,
  validate_seller_products: require('../storeController').validate_seller_products,
  verifyToken: require('../storeController').verifyToken
};