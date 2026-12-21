/**
 * ╔══════════════════════════════════════════════════════════════╗
 * ║        SOURCE UNIQUE DE VÉRITÉ — PLANS ABONNEMENTS          ║
 * ║  Modifier ICI uniquement. Tout le backend et le frontend     ║
 * ║  lisent ces valeurs. Ne pas dupliquer dans d'autres fichiers.║
 * ╚══════════════════════════════════════════════════════════════╝
 */

const SUBSCRIPTION_CONFIG = {

  PLANS: {
    Starter: {
      name: "Starter",
      description: "Idéal pour débuter : boutique visible sur la marketplace. 1 mois d'essai gratuit, aucun paiement requis.",
      agentQuota: 0,
      pricing: {
        monthly: 1000,
        annual: 10800,   // 1000 * 12 - 10%
        trialMonths: 1,
        annualDiscount: 0.10,
      },
      commission: 5,     // Visible sur la marketplace, commission plus élevée que Pro/Business
      productLimit: 30,
      // Modules métier inclus (voir MODULE_KEYS plus bas)
      modules: ["bilanJournalier", "alertesStock"],
      features: {
        banners: false,     // Bannières publicitaires : Pro et Business
        pos: true,          // ✅ Caisse POS incluse pour tous les plans
        marketplace: true,  // ✅ Visible sur la marketplace (classement standard, après Pro/Business)
        productManagement: {
          maxProducts: 30,
          maxVariants: 3,
          maxCategories: 5,
          catalogImport: false,
        },
        paymentOptions: {
          manualPayment: true,
          mobileMoney: true,
          cardPayment: false,
          customPayment: false,
        },
        support: {
          responseTime: 48,
          channels: ["email"],
          onboarding: "standard",
        },
        marketing: {
          marketplaceVisibility: "standard",
          maxActiveCoupons: 1,
          emailMarketing: false,
          abandonedCartRecovery: false,
        },
      },
    },

    Pro: {
      name: "Pro",
      description: "Pour les vendeurs réguliers. 1 mois d'essai gratuit, aucun paiement requis.",
      agentQuota: 2,
      pricing: {
        monthly: 2500,
        annual: 27000,   // 2500 * 12 - 10%
        trialMonths: 1,
        annualDiscount: 0.10,
      },
      commission: 2.5,
      productLimit: -1,  // illimité
      modules: ["bilanJournalier", "alertesStock", "performanceProduits", "carnetCreances"],
      features: {
        banners: true,
        pos: true,          // ✅ Caisse POS incluse — 0% commission sur ventes physiques
        marketplace: true,  // ✅ Produits visibles sur la marketplace
        productManagement: {
          maxProducts: -1,
          maxVariants: 10,
          maxCategories: 20,
          catalogImport: true,
        },
        paymentOptions: {
          manualPayment: true,
          mobileMoney: true,
          cardPayment: true,
          customPayment: false,
        },
        support: {
          responseTime: 24,
          channels: ["email", "chat"],
          onboarding: "personnalisé",
        },
        marketing: {
          marketplaceVisibility: "prioritaire",
          maxActiveCoupons: 5,
          emailMarketing: true,
          abandonedCartRecovery: false,
        },
      },
    },

    Business: {
      name: "Business",
      description: "Pour les vendeurs établis à fort volume. 1 mois d'essai gratuit, aucun paiement requis.",
      agentQuota: 6,
      pricing: {
        monthly: 5000,
        annual: 54000,   // 5000 * 12 - 10%
        trialMonths: 1,
        annualDiscount: 0.10,
      },
      commission: 2.0,
      productLimit: -1,
      modules: ["bilanJournalier", "alertesStock", "performanceProduits", "carnetCreances", "rapportPeriodique"],
      features: {
        banners: true,
        pos: true,          // ✅ Caisse POS incluse — 0% commission sur ventes physiques
        marketplace: true,  // ✅ Produits visibles sur la marketplace
        productManagement: {
          maxProducts: -1,
          maxVariants: -1,
          maxCategories: -1,
          catalogImport: true,
        },
        paymentOptions: {
          manualPayment: true,
          mobileMoney: true,
          cardPayment: true,
          customPayment: true,
        },
        support: {
          responseTime: 4,
          channels: ["email", "chat", "phone"],
          onboarding: "dédié",
        },
        marketing: {
          marketplaceVisibility: "premium",
          maxActiveCoupons: -1,
          emailMarketing: true,
          abandonedCartRecovery: true,
          customMarketing: true,
        },
      },
    },
  },

  // Commission par défaut si le plan du seller n'est pas trouvé
  DEFAULT_COMMISSION: 3.0,

  PAYMENT_METHODS: {
    mynita: { phone: "+22790123456", name: "iHambaObab Mynita", active: true },
    aman: { phone: "+22798765432", name: "iHambaObab Aman", active: true },
    airtel_money: { phone: "+22787654321", name: "iHambaObab Airtel Money", active: true },
    orange_money: { phone: "+22776543210", name: "iHambaObab Orange Money", active: true },
  },

  SUBSCRIPTION_STATUSES: {
    ACTIVE: 'active',
    EXPIRED: 'expired',
    SUSPENDED: 'suspended',
    CANCELLED: 'cancelled',
    PENDING: 'pending',
    TRIAL: 'trial',
  },

  REQUEST_STATUSES: {
    PENDING_PAYMENT: 'pending_payment',
    PAYMENT_SUBMITTED: 'payment_submitted',
    PAYMENT_VERIFIED: 'payment_verified',
    ACTIVATED: 'activated',
    REJECTED: 'rejected',
    CANCELLED: 'cancelled',
  },

  GRACE_PERIOD_DAYS: 2,
  PAYMENT_DEADLINE_HOURS: 24,
  RENEWAL_REMINDER_DAYS: [7, 3, 1],

  // Modules métier, dans l'ordre des plans (du moins cher au plus cher)
  MODULE_KEYS: ["bilanJournalier", "alertesStock", "performanceProduits", "carnetCreances", "rapportPeriodique"],
  PLAN_ORDER: ["Starter", "Pro", "Business"],

  // ─── Utilitaires ──────────────────────────────────────────────

  // Modules inclus dans un plan (plan inconnu → ceux du Starter)
  getPlanModules(planName) {
    const plan = SUBSCRIPTION_CONFIG.PLANS[planName] || SUBSCRIPTION_CONFIG.PLANS.Starter;
    return plan.modules || [];
  },

  // Plus petit plan qui inclut le module (ex. 'carnetCreances' → 'Pro')
  minPlanForModule(moduleKey) {
    return SUBSCRIPTION_CONFIG.PLAN_ORDER.find(
      (p) => (SUBSCRIPTION_CONFIG.PLANS[p].modules || []).includes(moduleKey)
    ) || null;
  },

  getPlan(planName) {
    return SUBSCRIPTION_CONFIG.PLANS[planName] || null;
  },

  getPlanPrice(planName, billingCycle = 'monthly') {
    const plan = SUBSCRIPTION_CONFIG.PLANS[planName];
    return plan ? plan.pricing[billingCycle] : null;
  },

  getPlanCommission(planName) {
    const plan = SUBSCRIPTION_CONFIG.PLANS[planName];
    if (!plan) return SUBSCRIPTION_CONFIG.DEFAULT_COMMISSION;
    // commission null = plan sans marketplace → fallback sur DEFAULT_COMMISSION par sécurité
    return plan.commission ?? SUBSCRIPTION_CONFIG.DEFAULT_COMMISSION;
  },

  calculateAnnualSavings(planName) {
    const plan = SUBSCRIPTION_CONFIG.PLANS[planName];
    if (!plan) return 0;
    return (plan.pricing.monthly * 12) - plan.pricing.annual;
  },

  getPlanFeatures(planName) {
    const plan = SUBSCRIPTION_CONFIG.PLANS[planName];
    return plan ? plan.features : null;
  },

  hasPosAccess(planName) {
    const plan = SUBSCRIPTION_CONFIG.PLANS[planName];
    return plan ? plan.features.pos === true : false;
  },

  hasMarketplaceAccess(planName) {
    const plan = SUBSCRIPTION_CONFIG.PLANS[planName];
    return plan ? plan.features.marketplace === true : false;
  },

  hasBannersAccess(planName) {
    const plan = SUBSCRIPTION_CONFIG.PLANS[planName];
    return plan ? plan.features.banners === true : false;
  },

  getAgentQuota(planName) {
    const plan = SUBSCRIPTION_CONFIG.PLANS[planName];
    return plan ? plan.agentQuota : 0;
  },

  // Retourne un objet compatible avec l'ancien PLAN_DEFAULTS (price + commission + productLimit + features)
  toPlanDefaults(planName) {
    const plan = SUBSCRIPTION_CONFIG.PLANS[planName];
    if (!plan) return null;
    return {
      price: { monthly: plan.pricing.monthly, annual: plan.pricing.annual },
      commission: plan.commission ?? SUBSCRIPTION_CONFIG.DEFAULT_COMMISSION,
      productLimit: plan.productLimit,
      trialMonths: plan.pricing.trialMonths,
      features: plan.features,
    };
  },
};

module.exports = SUBSCRIPTION_CONFIG;