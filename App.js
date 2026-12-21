const express = require("express");
require("dotenv").config();
const cors = require("cors");
const db = require("./src/dbs");
const bodyparser = require("body-parser");
const cookieParser = require("cookie-parser");
const path = require("path");
const morgan = require("morgan");
const http = require("http");
const socketIo = require("socket.io");
const axios = require("axios");
const rateLimit = require("express-rate-limit");
const mongoSanitize = require("express-mongo-sanitize");

// Import routes
const userRoutes = require("./src/routes/userRoutes");
const productRoutes = require("./src/routes/productRoutes");
const orderRoutes = require("./src/routes/orderRoutes");
const guestRoutes = require("./src/routes/guestRoutes");
const sellerRoutes = require("./src/routes/sellerRoutes");
const authRoutes = require("./src/routes/authRoutes");
const paymentRoutes = require("./src/routes/paymentRoutes");
const shippingRoutes = require("./src/routes/shippingRoutes");
const socialRoutes = require("./src/routes/socialRoutes");
const marketingRoutes = require("./src/routes/marketingRoutes");
const financeRoutes = require("./src/routes/financeRoutes");
const adminFinancialRoutes = require('./src/routes/adminFinancialRoutes');
const shippingAddressRoutes = require("./src/routes/shippingRoutesF");
const stockRoutes = require("./src/routes/stockRoutes");

const adminZonesRoutes = require('./src/routes/adminZones');
const adminShippingRoutes = require('./src/routes/adminShippingRoutes');
const sellerShippingRoutes = require('./src/routes/sellerShipping');
const publicShippingRoutes = require('./src/routes/publicShipping');
const shippingV3Routes = require('./src/routes/shippingV3');
const adminShippingV3Routes = require('./src/routes/adminShippingV3');
const adminSellersRoutes = require('./src/routes/adminSellersRoutes');
const enhancedAdminRoutes = require('./src/routes/enhancedAdminRoutes');
const sellerSubscriptionRoutes = require('./src/routes/sellerSubscriptionRoutes');
const promoCodeRoutes = require('./src/routes/promoCodeRoutes');
const gamificationRoutes = require('./src/routes/gamificationRoutes');
const newsletterRoutes = require('./src/routes/newsletterRoutes');
const deletionRequestRoutes = require('./src/routes/deletionRequestRoutes');
const posRoutes   = require('./src/routes/posRoutes');
const agentRoutes = require('./src/routes/agentRoutes');

// Modules métier
const bilanRoutes = require('./src/modules/bilanJournalier/bilanRoutes');
const alertesRoutes = require('./src/modules/alertesStock/alertesRoutes');
const performanceRoutes = require('./src/modules/performanceProduits/performanceRoutes');
const creancesRoutes = require('./src/modules/carnetCreances/creancesRoutes');
const rapportRoutes = require('./src/modules/rapportPeriodique/rapportRoutes');

const whatsappRoutes = require('./src/routes/Whatsapp');
// Import middleware
const { errorHandler } = require('./src/middleware/errorHandler');
const authMiddleware = require('./src/middleware/auth');
const CronJobs = require('./src/utils/cronJobs');


const port = process.env.PORT || 8083;
const app = express();
const server = http.createServer(app);

// Render (et la plupart des hébergeurs cloud) font passer les requêtes par un reverse proxy.
// Sans ça, express-rate-limit voit l'IP du proxy au lieu de l'IP du client réel → ValidationError.
app.set('trust proxy', 1);

// Réponses compressées (listes de produits 5 à 8 fois plus légères sur réseau lent)
try { app.use(require('compression')({ threshold: 1024 })); } catch (e) { console.warn('compression indisponible :', e.message); }

// Absorb abrupt client disconnections (ECONNRESET) at the TCP level
server.on("connection", (socket) => {
  socket.on("error", (err) => {
    if (err.code === "ECONNRESET") return;
    console.error("Socket error:", err);
  });
});

// ─── Rate Limiting ──────────────────────────────────────────────────────────
// Limite générale : 200 req/15 min par IP
const globalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Trop de requêtes. Veuillez réessayer dans quelques minutes." },
});

// URL du frontend selon l’environnement (Render / Oracle)
const frontendUrl = process.env.FRONTEND_URL;

// Socket.IO configuration
const io = socketIo(server, {
  cors: {
    origin: [
      "https://chagona-ne.onrender.com",
      "http://localhost:3000",
      "http://localhost:3001",
      "http://localhost:3002",
      "https://habou227.onrender.com",
      "https://habou227-seller.onrender.com",
      "https://e-habou.onrender.com",
      "https://ihambaobab.onrender.com",
      "http://localhost:5500",
      "http://localhost:5173",
      "https://i-pay.money",
      "https://ihambaobadmin.onrender.com",
      "https://ihambaobabv.onrender.com",
      "https://www.ihambaobab.com",
      "https://iham-admin.onrender.com",
      "https://admin.ihambaobab.com",
      "https://sellers-k9ce.onrender.com",
      "https://api.ihambaobab.com",
      "https://ihambaobab.com",
      ...(frontendUrl ? [frontendUrl] : []),
    ],
    credentials: true,
  },
});

app.set("io", io);

// Middleware configuration
app
  // .use(globalLimiter)
  .use(
    cors({
      origin: [
        "https://chagona-ne.onrender.com",
        "http://localhost:3000",
        "http://localhost:3001",
        "http://localhost:3002",
        "https://habou227.onrender.com",
        "https://habou227-seller.onrender.com",
        "https://e-habou.onrender.com",
        "https://ihambaobab.onrender.com",
        "http://localhost:5500",
        "http://localhost:5173",
        "https://i-pay.money",
        "https://ihambaobadmin.onrender.com",
        "https://ihambaobabv.onrender.com",
        "https://www.ihambaobab.com",
        // Domaine sans « www » : le site s'y ouvre aussi, sans redirection
        "https://ihambaobab.com",
        "https://iham-admin.onrender.com",
        "https://admin.ihambaobab.com",
        "https://sellers-k9ce.onrender.com",
        ...(frontendUrl ? [frontendUrl] : []),
      ],
      credentials: true,
    })
  )
  .use(morgan("dev"))
  .use(bodyparser.json())
  .use(cookieParser())
  .use(mongoSanitize()) // Bloque les injections NoSQL ($where, $ne, etc.)
  .use("/images", express.static(path.join(__dirname, "./src/uploads/images")));

// WebSocket management
io.on("connection", (socket) => {
  // Absorb transport errors (ECONNRESET, etc.) so they don't crash the process
  socket.on("error", (err) => {
    // client disconnected abruptly — nothing to do
  });

  socket.on("payment:join", ({ reference }) => {
    if (reference) {
      socket.join(`payment:${reference}`);
    }
  });

  socket.on("payment:leave", ({ reference }) => {
    if (reference) {
      socket.leave(`payment:${reference}`);
    }
  });

  socket.on("seller:join", ({ sellerId }) => {
    if (sellerId) {
      socket.join(`seller:${sellerId}`);
      console.log(`📱 Seller ${sellerId} joined room seller:${sellerId} (socket: ${socket.id})`);
    }
  });

  socket.on("seller:leave", ({ sellerId }) => {
    if (sellerId) {
      socket.leave(`seller:${sellerId}`);
    }
  });

  // Ancien chat support : simple signal « rechargez » (chacun relit ses messages via l'API
  // authentifiée). Le texte n'est plus diffusé à toutes les connexions.
  const legacyPing = (data) => ({ data: { clefUser: data?.data?.clefUser ? String(data.data.clefUser) : undefined } });
  socket.on("delete_message", (data) => {
    io.emit("delete_message", legacyPing(data));
  });

  socket.on("new_message_u", (data) => {
    io.emit("new_message_user", legacyPing(data));
  });
});

// Basic routes
app.get("/", (req, res) => {
  res.json("node");
});

app.get("/proxy/ip-api", async (req, res) => {
  try {
    const clientIP = req.headers["client-ip"];
    const response = await axios.get(`http://ip-api.com/json/${clientIP}`);
    res.json(response.data);
  } catch (error) {
    res.status(500).send("Error fetching data from ip-api");
  }
});

app.get("/health", (req, res) => {
  res.json({
    status: "OK",
    message: "Serveur backend fonctionnel",
    timestamp: new Date().toISOString()
  });
});

// Routes configuration
app.use("/", authRoutes);
app.use("/", userRoutes);
app.use("/", productRoutes);
app.use("/", orderRoutes);
app.use("/", guestRoutes);
app.use("/", sellerRoutes);
app.use("/", paymentRoutes);
app.use("/", shippingRoutes);
app.use("/api/marketing", marketingRoutes);
app.use("/api", socialRoutes);
app.use("/api/financial", financeRoutes);
app.use('/adminf', adminFinancialRoutes);
app.use("/api/shipping", shippingAddressRoutes);
app.use("/api/stock", stockRoutes);

app.use('/api/admin/zones', authMiddleware.requireAdmin, adminZonesRoutes);
app.use('/api/admin/seller-shipping', authMiddleware.requireAdmin, adminShippingRoutes);
app.use('/api/seller', authMiddleware.requireSeller, sellerShippingRoutes);
app.use('/api/shipping2', publicShippingRoutes);
// Moteur de livraison v3 : devis publics + configuration admin (modèles, campagnes, boutiques)
app.use('/api/shipping-v3', shippingV3Routes);
app.use('/api/admin/shipping-v3', authMiddleware.requireAdmin, adminShippingV3Routes);
// Modèle « Standard Niger » créé au premier démarrage s'il n'existe pas (idempotent)
{
  const ensureShippingDefault = () => require('./src/services/shipping/quoteService').ensureDefaultTemplate()
    .then((t) => console.log(`🚚 Modèle de livraison par défaut : ${t.name}`))
    .catch((e) => console.error('🚚 Modèle de livraison par défaut non créé :', e.message));
  const conn = require('mongoose').connection;
  if (conn.readyState === 1) ensureShippingDefault();
  else conn.once('open', ensureShippingDefault);
}
app.use('/api/adminSeller', authMiddleware.requireAdmin, adminSellersRoutes);
app.use('/api/adminSeller', authMiddleware.requireAdmin, enhancedAdminRoutes);
app.use('/api/seller/subscription', authMiddleware.requireSeller, sellerSubscriptionRoutes);
app.use('/api/promocodes', promoCodeRoutes);
app.use('/api/gamification', gamificationRoutes);
app.use('/api/newsletter', newsletterRoutes);
app.use('/api', deletionRequestRoutes);                        // POST /api/deletion-request (public)
app.use('/api/admin', authMiddleware.requireAdmin, deletionRequestRoutes); // GET|PATCH /api/admin/deletion-requests (admin)
app.use('/api/pos', posRoutes);
// Login agent : public (pas de requireSeller)
// Gestion agents : protégée par requireSeller
app.use('/api/agents', agentRoutes);

// Mesure du tunnel d'achat (app + site)
app.use('/api/events', require('./src/routes/eventRoutes'));

// Livreurs : page /livreur du site (retrait + livraison par codes), comptes gérés par l'admin
{
  const { courierRouter, courierAdminRouter } = require('./src/routes/courierRoutes');
  app.use('/api/courier/admin', courierAdminRouter);
  app.use('/api/courier', courierRouter);
}

// Messagerie boutiques : client ↔ boutique, réponses de l'équipe (managers) au nom de la boutique
{
  const { clientRouter, staffRouter } = require('./src/messaging/routes');
  app.use('/api/messaging', clientRouter);
  app.use('/api/staff', staffRouter);
  require('./src/messaging/socket')(io);
}

// Modules métier (tous protégés par requireSeller)
const { SellerRequest } = require('./src/Models');

// GET /api/modules/acces — modules accessibles (selon le plan + réglages admin) + quota SMS
// locked : { module: planRequis } pour les modules non inclus (affichés avec « Disponible avec le plan X »)
const { accessForSeller } = require('./src/services/moduleAccess');
app.get('/api/modules/acces', authMiddleware.requireSeller, async (req, res) => {
  try {
    const access = await accessForSeller(req.user.id);
    if (!access) return res.status(404).json({ status: 'error', message: 'Vendeur introuvable' });
    const locked = {};
    for (const [k, d] of Object.entries(access.details)) {
      if (!access.modules[k] && !d.disabled) locked[k] = d.requiredPlan;
    }
    return res.json({
      status: 'success',
      data: { modules: access.modules, locked, planType: access.planType, smsQuota: access.seller.smsQuota || {} },
    });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

// GET /api/seller/pro-savings — « avec le Pro, vous auriez économisé X F » (30 derniers jours)
app.get('/api/seller/pro-savings', authMiddleware.requireSeller, async (req, res) => {
  try {
    const data = await require('./src/services/proSavings').proSavingsFor(req.user.id);
    if (!data) return res.status(404).json({ status: 'error', message: 'Vendeur introuvable' });
    return res.json({ status: 'success', data });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

// GET /api/sync/heartbeat
// Retourne le timestamp de dernière modification de chaque entité pour ce vendeur.
// Ultra-léger : 4 requêtes MongoDB avec index → <30ms
// Permet au mobile de savoir exactement ce qui a changé sans tout fetcher
const heartbeatCache = require('./src/services/heartbeatCache');

// GET /api/sync/heartbeat
// Retourne le timestamp de dernière modification de chaque entité pour ce vendeur.
// Ultra-léger : requêtes MongoDB avec index → <30ms ; cache 45s si rien ne change
// Bilan = MAX(dernière VenteDirecte POS, dernière Transaction marketplace)
app.get('/api/sync/heartbeat', authMiddleware.requireSeller, async (req, res) => {
  try {
    const sellerId = req.user.id;
    const sellerIdStr = String(sellerId);

    // Cache hit → 0 requête MongoDB
    const cached = heartbeatCache.get(sellerIdStr);
    if (cached) {
      return res.json({ status: 'success', data: { ...cached, serverTime: Date.now() } });
    }
    const { Produit } = require('./src/Models');
    const VenteDirecte = require('./src/models/VenteDirecte');
    const Transaction = require('./src/models/transactionSchema');
    const CreditClient = require('./src/modules/carnetCreances/CreditClient');

    const [lastProduit, lastVentePOS, lastTxnMarket, lastCreance, lastCommande, deletedProduits] = await Promise.all([
      // Dernière modification produit actif du vendeur
      Produit.findOne(
        { Clefournisseur: sellerId, isDeleted: false },
        { updatedAt: 1, createdAt: 1 }
      ).sort({ updatedAt: -1 }).lean().catch(() => null),

      // Dernière vente POS (caisse) du vendeur
      VenteDirecte.findOne(
        { sellerId: sellerIdStr },
        { createdAt: 1 }
      ).sort({ createdAt: -1 }).lean().catch(() => null),

      // Dernière transaction marketplace (CREDIT_COMMANDE)
      Transaction.findOne(
        { sellerId: sellerIdStr, type: 'CREDIT_COMMANDE' },
        { dateTransaction: 1 }
      ).sort({ dateTransaction: -1 }).lean().catch(() => null),

      // Dernière créance du vendeur
      CreditClient.findOne(
        { sellerId },
        { updatedAt: 1 }
      ).sort({ updatedAt: -1 }).lean().catch(() => null),

      // Dernière commande marketplace (pour l'écran commandes)
      // On utilise la transaction pour être cohérent avec le bilan
      Transaction.findOne(
        { sellerId: sellerIdStr, type: 'CREDIT_COMMANDE' },
        { dateTransaction: 1 }
      ).sort({ dateTransaction: -1 }).lean().catch(() => null),

        // IDs supprimés physiquement (tombstone) OU via soft-delete (isDeleted:true)
      // Les deux cas couverts
      Promise.all([
        Produit.find({ Clefournisseur: sellerId, isDeleted: true }, { _id: 1 }).lean().catch(() => []),
        require('./src/Models').DeletedProduct
          .find({ sellerId }, { productId: 1 }).lean().catch(() => []),
      ]),
    ]);

    // Bilan = MAX(POS, Marketplace)
    const bilanPOS    = lastVentePOS?.createdAt       ? new Date(lastVentePOS.createdAt).getTime()        : 0;
    const bilanMarket = lastTxnMarket?.dateTransaction ? new Date(lastTxnMarket.dateTransaction).getTime() : 0;
    const bilanTs     = Math.max(bilanPOS, bilanMarket) || null;

    // IDs à supprimer du cache local (soft-delete + suppression physique)
    const [softDeleted, hardDeleted] = deletedProduits || [[], []];
    const deletedIds = [
      ...(softDeleted || []).map(p => String(p._id)),
      ...(hardDeleted || []).map(p => String(p.productId)),
    ].filter((v, i, a) => a.indexOf(v) === i); // déduplique

    const responseData = {
      bilan:      bilanTs,
      commandes:  lastCommande?.dateTransaction
        ? new Date(lastCommande.dateTransaction).getTime() : null,
      produits:   lastProduit?.updatedAt
        ? new Date(lastProduit.updatedAt).getTime()
        : lastProduit?.createdAt
        ? new Date(lastProduit.createdAt).getTime() : null,
      creances:   lastCreance?.updatedAt
        ? new Date(lastCreance.updatedAt).getTime() : null,
      deletedIds,
    };

    // Mise en cache (serverTime exclu — doit toujours être frais)
    heartbeatCache.set(sellerIdStr, responseData);

    return res.json({ status: 'success', data: { ...responseData, serverTime: Date.now() } });
  } catch (err) {
    return res.status(500).json({ status: 'error', message: err.message });
  }
});

app.use('/api/modules/bilan', authMiddleware.requireSeller, bilanRoutes);
app.use('/api/modules/stock', authMiddleware.requireSeller, alertesRoutes);
app.use('/api/modules/performance', authMiddleware.requireSeller, performanceRoutes);
app.use('/api/modules/creances', authMiddleware.requireSeller, creancesRoutes);
app.use('/api/modules/rapports', authMiddleware.requireSeller, rapportRoutes);


app.use('/webhook/whatsapp', whatsappRoutes);

// Start server
server.listen(port, () => {
  console.log(
    `Votre application est en écoute sur : https://habou227.onrender.com:${port}`
  );
  
  // Nettoyer les vieux logs financiers au démarrage (garde 7 jours)
  const financialLogger = require('./src/utils/financialLogger');
  financialLogger.cleanOldLogs(7);

  // Initialize cron jobs for subscription management and financial tasks
  console.log('Initializing cron jobs...');
  CronJobs.init();
  console.log('Cron jobs initialized successfully');
});
