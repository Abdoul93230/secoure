/**
 * « Avec le Pro, vous auriez économisé X F » : calcul sur les 30 derniers jours de ventes marketplace.
 *
 *   économie nette = commission réellement payée − commission au taux Pro − surcoût mensuel du Pro
 *
 * Affiché seulement aux vendeurs Starter pour qui le Pro aurait été moins cher.
 */
const SUBSCRIPTION_CONFIG = require("../config/subscriptionConfig");
const Transaction = require("../models/transactionSchema");
const { resolvePlanType } = require("./moduleAccess");

const PERIOD_DAYS = 30;

async function proSavingsFor(sellerId) {
  const { SellerRequest } = require("../Models");
  const seller = await SellerRequest.findById(sellerId).select("subscription subscriptionId").lean();
  if (!seller) return null;
  const planType = await resolvePlanType(seller);

  const since = new Date(Date.now() - PERIOD_DAYS * 24 * 3600 * 1000);
  const txns = await Transaction.find(
    { sellerId: String(sellerId), type: "CREDIT_COMMANDE", statut: { $in: ["EN_ATTENTE", "CONFIRME"] }, dateTransaction: { $gte: since } },
    { montant: 1, commission: 1 }
  ).lean();

  const ventes = txns.reduce((s, t) => s + (Number(t.montant) || 0), 0);
  const commissionPayee = txns.reduce((s, t) => s + (Number(t.commission) || 0), 0);
  const tauxPro = SUBSCRIPTION_CONFIG.getPlanCommission("Pro");
  const commissionPro = Math.round((ventes * tauxPro) / 100);
  const surcoutPro =
    SUBSCRIPTION_CONFIG.getPlanPrice("Pro", "monthly") - (SUBSCRIPTION_CONFIG.getPlanPrice(planType, "monthly") || 0);
  const economieNette = Math.round(commissionPayee - commissionPro - surcoutPro);
  // Ventes à partir desquelles le Pro devient rentable (taux actuel − taux Pro)
  const tauxActuel = SUBSCRIPTION_CONFIG.getPlanCommission(planType);
  const seuilVentes = tauxActuel > tauxPro ? Math.ceil((surcoutPro * 100) / (tauxActuel - tauxPro)) : null;

  return {
    planType,
    periodDays: PERIOD_DAYS,
    ventes: Math.round(ventes),
    commissionPayee: Math.round(commissionPayee),
    commissionPro,
    surcoutPro,
    economieNette,
    seuilVentes,
    proPrice: SUBSCRIPTION_CONFIG.getPlanPrice("Pro", "monthly"),
    tauxPro,
    tauxActuel,
    show: planType === "Starter" && economieNette > 0,
  };
}

module.exports = { proSavingsFor };
