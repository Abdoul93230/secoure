/**
 * Accès aux modules métier selon le plan d'abonnement.
 *
 * Règle : un module est accessible si
 *   (il est inclus dans le plan du vendeur OU l'admin l'a offert : moduleGrants)
 *   ET l'admin ne l'a pas coupé (modules[key] !== false).
 *
 * Plans : voir SUBSCRIPTION_CONFIG.PLANS[plan].modules.
 */
const SUBSCRIPTION_CONFIG = require('../config/subscriptionConfig');
const { SellerRequest, PricingPlan } = require('../Models');

const MODULE_KEYS = SUBSCRIPTION_CONFIG.MODULE_KEYS;

// Plan en cours : abonnement actif lié s'il existe, sinon le champ subscription, sinon Starter
async function resolvePlanType(seller) {
  let planType = SUBSCRIPTION_CONFIG.PLANS[seller?.subscription] ? seller.subscription : 'Starter';
  if (seller?.subscriptionId) {
    try {
      const active = await PricingPlan.findOne({
        _id: seller.subscriptionId,
        status: { $nin: ['expired', 'cancelled'] },
      }).select('planType').lean();
      if (active && SUBSCRIPTION_CONFIG.PLANS[active.planType]) planType = active.planType;
    } catch (_) { /* id invalide : on garde le plan du champ */ }
  }
  return planType;
}

/**
 * Calcule l'accès détaillé.
 * @returns {{ planType, modules: {key:boolean}, details: {key:{inPlan, granted, disabled, requiredPlan}} }}
 */
function computeAccess(seller, planType) {
  const inPlanList = SUBSCRIPTION_CONFIG.getPlanModules(planType);
  const grants = Array.isArray(seller?.moduleGrants) ? seller.moduleGrants : [];
  const modules = {};
  const details = {};
  for (const key of MODULE_KEYS) {
    const inPlan = inPlanList.includes(key);
    const granted = grants.includes(key);
    const disabled = seller?.modules?.[key] === false;
    modules[key] = (inPlan || granted) && !disabled;
    details[key] = { inPlan, granted, disabled, requiredPlan: SUBSCRIPTION_CONFIG.minPlanForModule(key) };
  }
  return { planType, modules, details };
}

async function accessForSeller(sellerOrId) {
  const isDoc = sellerOrId && typeof sellerOrId === 'object' && !sellerOrId._bsontype;
  const seller = isDoc
    ? sellerOrId
    : await SellerRequest.findById(sellerOrId)
        .select('modules moduleGrants subscription subscriptionId smsQuota')
        .lean();
  if (!seller) return null;
  const planType = await resolvePlanType(seller);
  return { seller, ...computeAccess(seller, planType) };
}

module.exports = { MODULE_KEYS, resolvePlanType, computeAccess, accessForSeller };
