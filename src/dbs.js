const mongoose = require("mongoose");
const cron = require("cron");
const models = require("./Models");
const PromoCodeV2 = require('./models/PromoCode');
const FinancialService = require('./services/FinancialService');
const { confirmerTransactionsLivrees, tacheDeblocage, tacheNettoyage } = require("./controllers/financeController");
const financialLogger = require('./utils/financialLogger');
const { setupUniversalCronJobs } = require("./controllers/subscriptionController");
const { setupEnhancedCronJobs } = require("./controllers/enhancedSubscriptionController");
const syncPlanCommissions = require('./utils/syncPlanCommissions');

const MONGO_URI = process.env.MONGODB_URI;

if (!MONGO_URI) {
  throw new Error("MONGODB_URI n'est pas configurée");
}

// Reconnexion automatique sur déconnexion
mongoose.connection.on('disconnected', () => {
  console.warn('⚠️  MongoDB déconnecté — reconnexion dans 5s...');
  setTimeout(() => {
    mongoose.connect(MONGO_URI, mongoOptions).catch(err =>
      console.error('❌ Reconnexion échouée:', err.message)
    );
  }, 5000);
});

mongoose.connection.on('error', (err) => {
  console.error('❌ Erreur MongoDB connection:', err.message);
});

const mongoOptions = {
  useNewUrlParser: true,
  useUnifiedTopology: true,
  // Keepalive : envoie un ping toutes les 10s pour éviter la fermeture par Atlas
  heartbeatFrequencyMS: 10000,
  // Délai max pour trouver un serveur disponible
  serverSelectionTimeoutMS: 10000,
  // Délai max pour établir une connexion TCP
  connectTimeoutMS: 10000,
  // Délai max d'inactivité d'un socket avant fermeture
  socketTimeoutMS: 45000,
  // Ferme les connexions du pool inactives depuis plus de 30s (< timeout Atlas)
  maxIdleTimeMS: 30000,
  // Pool de connexions
  maxPoolSize: 10,
  minPoolSize: 2,
};

mongoose
  .connect(MONGO_URI, mongoOptions)

  .then(async () => {
    console.log("Connexion à MongoDB établie");

    // Vendeurs : email unique seulement s'il est renseigné (création admin par téléphone seul)
    await require('./utils/fixSellerEmailIndex')(models.SellerRequest);
    await require('./utils/fixSellerPhoneIndex')(models.SellerRequest);

    // Articles : prix promo ≥ prix normal = pas de promo (sinon le site affichait et facturait le prix le plus haut)
    try {
      const r = await models.Produit.collection.updateMany(
        { $expr: { $and: [{ $gt: ['$prix', 0] }, { $gt: ['$prixPromo', 0] }, { $gte: ['$prixPromo', '$prix'] }] } },
        { $set: { prixPromo: 0 } }
      );
      if (r.modifiedCount) console.log(`✅ Articles : ${r.modifiedCount} prix promo incohérent(s) remis à 0`);
    } catch (err) {
      console.error('⚠️ Articles : correction des prix promo impossible —', err.message);
    }

    // Support : historique de l'ancien chat repris dans la messagerie (idempotent, en arrière-plan)
    require('./messaging/support').migrateLegacySupport()
      .catch((err) => console.error("⚠️ Support : reprise de l'ancien chat impossible —", err.message));

    // Paiement en ligne non abouti : commande annulée, stock / code promo / points rendus (toutes les 10 min)
    const { expireUnpaidOrders } = require('./services/orderPaymentLifecycle');
    const runExpiry = () => {
      if (mongoose.connection.readyState !== 1) return;
      expireUnpaidOrders().catch((err) => console.error("⚠️ Commandes impayées :", err.message));
    };
    new cron.CronJob("*/10 * * * *", runExpiry, null, true);

    // Commandes non prises en charge par le vendeur 30 min après l'alerte : e-mail récapitulatif à l'équipe
    new cron.CronJob("*/10 * * * *", () => {
      if (mongoose.connection.readyState !== 1) return;
      require('./services/orderAlerts').alertUnhandledOrders()
        .catch((err) => console.error("⚠️ Relance commandes non prises en charge :", err.message));
    }, null, true);

    // Relance d'avis 2 jours après la livraison (chaque jour à 10 h, heure de Niamey)
    new cron.CronJob("0 10 * * *", () => {
      if (mongoose.connection.readyState !== 1) return;
      require('./services/orderDelivered').sendReviewReminders().catch((err) => console.error("⚠️ Relances d'avis :", err.message));
    }, null, true, "Africa/Niamey");
    setTimeout(runExpiry, 60 * 1000);

    // Synchroniser les commissions PricingPlan avec SUBSCRIPTION_CONFIG au démarrage
    await syncPlanCommissions();

    // Tâche principale: mise à jour des codes promo et gestion financière
    // Toutes les 10 min : l'argent des vendeurs est débloqué 2 h après la livraison
    const job = new cron.CronJob("*/10 * * * *", async () => {
      if (mongoose.connection.readyState !== 1) {
        console.warn('⚠️  Cron ignoré — MongoDB non connecté (state:', mongoose.connection.readyState, ')');
        return;
      }
      try {
        // Mise à jour des codes promo (legacy)
        await models.PromoCode.updateIsValideAsync();
        // Désactivation des codes promo V2 expirés
        await PromoCodeV2.deactivateExpiredCodes();
        
        // Confirmation automatique des transactions
        const result = await confirmerTransactionsLivrees();
        console.log(`✅ Confirmation terminée: ${result.confirmees}/${result.total} transactions`);
        financialLogger.success('CONFIRMATION_AUTOMATIQUE', result);
        
        // Déblocage de l'argent
        const result2 = await FinancialService.debloquerArgentDisponible();
        console.log(`✅ Déblocage terminé: ${result2.count} transactions, ${result2.montant} FCFA`);
        financialLogger.success('DEBLOCAGE_AUTOMATIQUE', result2);

        console.log("✅ Mise à jour de l'attribut isValide effectuée.");
      } catch (error) {
        console.error("❌ Erreur lors des tâches automatiques:", error);
        financialLogger.error('TACHES_AUTOMATIQUES', { error: error.message });
      }
    });

    // Tâche de nettoyage quotidienne
    const cleanupJob = new cron.CronJob("0 2 * * *", async () => {
      if (mongoose.connection.readyState !== 1) return;
      try {
        const result3 = await FinancialService.nettoyageAutomatique();
        console.log(`✅ Nettoyage terminé: ${result3.retraitsExpires} retraits expirés`);
        financialLogger.success('NETTOYAGE_AUTOMATIQUE', result3);
        
        // Nettoyer aussi les anciens logs
        financialLogger.cleanOldLogs(30);
      } catch (error) {
        console.error("❌ Erreur lors du nettoyage:", error);
        financialLogger.error('NETTOYAGE_AUTOMATIQUE', { error: error.message });
      }
    });

    // Démarrer la tâche planifiée
    job.start();
    cleanupJob.start();
    setupUniversalCronJobs();
    setupEnhancedCronJobs();

    // Une fois au démarrage (idempotent) : comptes en attente → essai reporté à la validation,
    // et pays / région remis dans le bon champ pour les fiches créées par l'app vendeur
    setTimeout(() => {
      require("./services/sellerTrialStart").backfillPendingTrials()
        .catch((e) => console.error("[backfill essai]", e?.message));
      require("./services/sellerLocationFix").fixSwappedSellerLocations()
        .catch((e) => console.error("[backfill localisation]", e?.message));
    }, 15000);

    console.log("✅ Tâches automatiques démarrées:");
    console.log("   - Confirmation/déblocage: toutes les 30 minutes");
    console.log("   - Nettoyage: tous les jours à 2h");
  })
  .catch((error) => console.error("Erreur de connexion à MongoDB", error));

module.exports = mongoose.connection;
