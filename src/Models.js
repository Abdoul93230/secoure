const mongoose = require("mongoose");

/**
 * SÉCURITÉ — Champs secrets jamais renvoyés dans une réponse JSON (res.json(doc)).
 * Les contrôles côté serveur (bcrypt.compare, vérification OTP) lisent toujours
 * le document Mongoose directement : ils ne sont pas affectés.
 */
const SECRET_FIELDS = ["password", "pin", "quickAuthOtp", "otp", "otpCode", "resetPasswordToken", "resetPasswordExpires", "resetToken", "refreshToken"];
const hideSecrets = (schema) => {
  const transform = (_doc, ret) => {
    SECRET_FIELDS.forEach((f) => { delete ret[f]; });
    return ret;
  };
  schema.set("toJSON", { ...(schema.get("toJSON") || {}), transform });
  schema.set("toObject", { ...(schema.get("toObject") || {}), transform });
};

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
    },
    email: {
      type: String,
      required: false,
      unique: false,
      validate: {
        validator: function (value) {
          // Vérifier le format de l'e-mail uniquement si la valeur n'est pas null
          if (value === null || value === undefined) {
            return true; // La validation réussit pour null ou undefined
          }

          const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
          return emailRegex.test(value);
        },
        message: (props) =>
          `${props.value} n'est pas un format d'e-mail valide!`,
      },
    },
    password: {
      type: String,
      required: true,
      minlength: [
        4,
        "Le champ 'password' doit avoir une longueur minimale de 4 caractères",
      ],
    },
    phoneNumber: {
      type: String,
      unique: true,
      required: [false, "un Utilisateur peut ne pas avoir un numero"],
      validate: {
        validator: function (value) {
          // Permettre null ou undefined
          if (value === null || value === undefined || value === "") {
            return true;
          }

          // Valider le format des numéros de téléphone avec indicatif pays
          // Format accepté: +XXX suivi de 8 à 15 chiffres
          const phoneRegex = /^\+[1-9]\d{7,14}$/;
          return phoneRegex.test(value);
        },
        message: (props) =>
          `${props.value} n'est pas un format de numéro de téléphone valide! Format attendu: +XXX suivi de 8-15 chiffres`,
      },
    },
    whatsapp: {
      type: Boolean,
      default: false,
    },
    pushToken: {
      type: String,
      default: null,
    },
    quickAuthPending: {
      type: Boolean,
      default: false,
    },
    isMinimalAccount: {
      type: Boolean,
      default: false,
    },
    // Commande sans compte : compte « invité » créé à partir du numéro, sans mot de passe.
    // Devient un compte normal quand la personne choisit un mot de passe (historique conservé).
    isGuest: {
      type: Boolean,
      default: false,
    },
    // Dernière demande de code invité (envoyée ou échouée) : ouvre la confirmation par appel
    guestCallbackEligibleAt: { type: Date },
    guestVerifiedAt: {
      type: Date,
      default: null,
    },
    needsPasswordChange: {
      type: Boolean,
      default: false,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    quickAuthOtp: {
      code: { type: String },
      purpose: { type: String, default: null },
      expiresAt: { type: Date },
      verified: { type: Boolean, default: false },
      verifiedAt: { type: Date },
      sendCount: { type: Number, default: 0 },
      verifyAttempts: { type: Number, default: 0 },
      lastSentAt: { type: Date },
      windowStartedAt: { type: Date },
    },
  },
  { strict: false }
);

hideSecrets(userSchema);
const User = mongoose.model("User", userSchema);

const adminChema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      minlength: [2, "Le nom doit comporter au moins 2 caractères."],
    },
    email: {
      type: String,
      required: true,
      match: [/^\S+@\S+\.\S+$/, "Veuillez fournir une adresse email valide."],
    },
    password: {
      type: String,
      required: true,
      minlength: [8, "Le mot de passe doit comporter au moins 8 caractères."],
      validate: {
        validator: function (value) {
          return /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]+$/.test(
            value
          );
        },
        message:
          "Le mot de passe doit comporter au moins une lettre minuscule, une lettre majuscule, un chiffre et un caractère spécial.",
      },
    },
    image: {
      type: String,
      required: false,
      match: [
        /^(http|https):\/\/\S+$/,
        "Veuillez fournir une URL d'image valide.",
      ],
    },
    dateCreating: {
      type: Date,
      default: Date.now,
      required: false,
    },
  },
  { strict: false }
);
hideSecrets(adminChema);
const Admin = mongoose.model("Admin", adminChema);

const fournisseursChema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      minlength: [2, "Le nom doit comporter au moins 2 caractères."],
    },
    email: {
      type: String,
      required: false,
      match: [/^\S+@\S+\.\S+$/, "Veuillez fournir une adresse email valide."],
      unique: [true, "ce Email existe deja"],
    },
    numero: {
      type: String,
      required: true,
      validate: {
        validator: function (value) {
          // Valider le format des numéros de téléphone avec indicatif pays
          const phoneRegex = /^\+[1-9]\d{7,14}$/;
          return phoneRegex.test(value);
        },
        message: (props) =>
          `${props.value} n'est pas un format de numéro de téléphone valide! Format attendu: +XXX suivi de 8-15 chiffres`,
      },
    },
    region: {
      type: String,
      required: true,
      minlength: [
        4,
        "Le nom de la region doit comporter au moins 4 caractères.",
      ],
    },

    quartier: {
      type: String,
      required: true,
      minlength: [
        3,
        "Le nom du quartier doit comporter au moins 4 caractères.",
      ],
    },
    image: {
      type: String,
      required: false,
      match: [
        /^(http|https):\/\/\S+$/,
        "Veuillez fournir une URL d'image valide.",
      ],
    },
    dateCreating: {
      type: Date,
      default: Date.now,
      required: false,
    },
  },
  { strict: false }
);

hideSecrets(fournisseursChema);
const Fournisseur = mongoose.model("Fournisseur", fournisseursChema);

const zoneSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      minlength: [2, "Le nom de la zone doit comporter au moins 2 caractères"],
    },
    code: { type: String, required: true, unique: true },
  },
  { strict: false }
);

const transporteurSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    contact: { type: String, required: true },
  },
  { strict: false }
);

const shippingOptionSchema = new mongoose.Schema(
  {
    originZoneId: { type: String, required: true },
    destinationZoneId: { type: String, required: true },
    baseFee: {
      type: Number,
      required: true,
      min: [0, "Les frais de base ne peuvent pas être négatifs"],
    },
    weightFee: {
      type: Number,
      required: true,
      min: [0, "Les frais au poids ne peuvent pas être négatifs"],
    },
    transporteurId: { type: String, required: true },
  },
  { strict: false }
);

const variantSchema = new mongoose.Schema({
  color: {
    type: String,
    required: true,
  },
  colorCode: {
    type: String,
    required: true,
  },
  sizes: [
    {
      type: String,
      required: true,
    },
  ],
  imageUrl: {
    type: String,
    required: false,
    match: [
      /^(http|https):\/\/\S+$/,
      "Veuillez fournir une URL d'image valide.",
    ],
  },
  stock: {
    type: Number,
    required: true,
    default: 2,
    min: [0, "Le stock ne peut pas être négatif"],
  },
  price: {
    type: Number,
    required: false,
    min: [0, "Le prix ne peut pas être négatif"],
  },
  promoPrice: {
    type: Number,
    required: false,
    min: [0, "Le prix promotionnel ne peut pas être négatif"],
    default: 0,
  },
  hasCustomPrice: {
    type: Boolean,
    default: false,
  },
  isOnPromo: {
    type: Boolean,
    default: false,
  },
});
// Sous-schéma pour les zones d'expédition
const shippingZoneSchema = new mongoose.Schema({
  name: {
    type: String,
    required: [true, "Le nom de la zone est requis"],
  },
  transporteurId: {
    type: String,
    required: [true, "Le Id d'expedition est requis"],
  },
  transporteurName: {
    type: String,
    required: [true, "Le nom d'expedition est requis"],
  },
  transporteurContact: {
    type: Number,
    required: [true, "Le numero d'expedition est requis"],
  },
  baseFee: {
    type: Number,
    required: [true, "Les frais de base sont requis"],
    min: [0, "Les frais ne peuvent pas être négatifs"],
  },
  weightFee: {
    type: Number,
    required: [true, "Les frais au kilo sont requis"],
    default: 0,
    min: [0, "Les frais ne peuvent pas être négatifs"],
  },
});

const produitSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      minlength: [2, "Le nom doit comporter au moins 2 caractères."],
    },
    image1: {
      type: String,
      required: false, // Optionnel — les nouveaux produits utilisent pictures[]
      match: [
        /^(http|https):\/\/\S+$/,
        "Veuillez fournir une URL d'image valide.",
      ],
    },
    image2: {
      type: String,
      required: false,
      match: [
        /^(http|https):\/\/\S+$/,
        "Veuillez fournir une URL d'image valide.",
      ],
    },
    image3: {
      type: String,
      required: false,
      match: [
        /^(http|https):\/\/\S+$/,
        "Veuillez fournir une URL d'image valide.",
      ],
    },
    marque: {
      type: String,
      required: false,
      minlength: [
        0,
        "Le nom de la marque doit comporter au moins 3 caractères.",
      ],
    },
    barcode: {
      type: String,
      required: false,
      sparse: true,
      default: null,
    },
    quantite: {
      type: Number,
      required: true,
      min: [1, "Le minimum d'un produit est de 1"],
    },
    prix: {
      type: Number,
      required: true,
      min: [10, "Le minimum d'un produit est de 10fcfa."],
    },
    prixPromo: {
      type: Number,
      required: false,
      min: [0, "Le minimum de la reduction d'un produit est de 0fcfa."],
      default: 0,
    },
    prixf: {
      type: Number,
      required: false,
      min: [0, "Le minimum de la reduction d'un produit est de 0fcfa."],
      default: 0,
    },
    description: {
      type: String,
      required: true,
      minlength: [
        20,
        "La description d'un produit doit comporter au moins 20 caractères.",
      ],
    },
    dateCreating: {
      type: Date,
      default: Date.now,
      required: false,
    },
    variants: [variantSchema],
    // shippingOptions: [shippingOptionSchema],
    ClefType: {
      type: String,
      required: [
        true,
        "Un produit doit comporter la clef du type de produits auquel il appartient.",
      ],
    },
    Clefournisseur: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SellerRequest',
      required: [true, "Un produit doit comporter la clef de son fournisseur."],
    },
    prixLivraison: {
      type: Number,
      required: false,
      default: 0,
    },
    pictures: {
      type: [String],
      required: false,
      validate: {
        validator: function (urls) {
          if (!urls || urls.length === 0) return true;
          const urlRegex = /^(http|https):\/\/\S+$/;
          return urls.every((url) => urlRegex.test(url));
        },
        message: "Veuillez fournir des URLs d'images valides.",
      },
    },
    // Informations d'expédition intégrées
    shipping: {
      origine: {
        type: String,
        required: [true, "La zone origine du produit est requis"],
      },
      weight: {
        type: Number,
        required: [true, "Le poids du produit est requis"],
        min: [0, "Le poids ne peut pas être négatif"],
      },
      dimensions: {
        length: { type: Number, default: 0 },
        width: { type: Number, default: 0 },
        height: { type: Number, default: 0 },
      },
      zones: [shippingZoneSchema],
      // Moteur de livraison v3 : classe de taille (poids par défaut et tarif du kilo)
      sizeClass: { type: String, enum: ["small", "medium", "large", "xl", null], default: null },
      // Modèle de livraison propre au produit (ex. « Colis lourd »), sinon celui de la boutique
      templateId: { type: mongoose.Schema.Types.ObjectId, ref: "ShippingTemplate", default: null },
      isPublished: {
        type: String,
        enum: ["Published", "UnPublished", "Attente", "Refuser"],
        default: "Published",
        required: false,
      },
      isDeleted: {
        type: Boolean,
        default: false, // Pour la suppression logique
        required: false,
      },
      createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        required: false,
      },
      userRole: {
        type: String,
        enum: ["admin", "seller"],
        required: false,
      },
      comments: {
        type: String,
        required: false,
      },
      createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        required: false,
      },
      isValidated: {
        type: Boolean,
        default: false,
      },
      validatedBy: {
        type: mongoose.Schema.Types.ObjectId,
        required: false,
      },
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      required: false,
    },
    isValidated: {
      type: Boolean,
      default: false,
    },
    validatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      required: false,
    },
    comments: {
      type: String,
      default: "Aucun commentaire",
    },
    isPublished: {
      type: String,
      enum: ["Published", "UnPublished", "Attente", "Refuser"],
      default: "Published",
      required: false,
    },
    isDeleted: {
      type: Boolean,
      default: false, // Pour la suppression logique
      required: false,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
    // Contrôle de visibilité lié à l'abonnement du seller
    subscriptionControl: {
      forcedHidden: { type: Boolean, default: false },
      reason: { type: String, default: null },
      hiddenAt: { type: Date, default: null },
      restoredAt: { type: Date, default: null },
    },
    // Statistiques de consultation
    views: { type: Number, default: 0 },
    favorites: { type: Number, default: 0 },
  },
  { strict: false }
);

// Indexes for common query patterns
produitSchema.index({ Clefournisseur: 1, isDeleted: 1, createdAt: -1 });
produitSchema.index({ isPublished: 1, isDeleted: 1, createdAt: -1 });
produitSchema.index({ ClefType: 1, isDeleted: 1, isPublished: 1 });
produitSchema.index({ name: 'text', description: 'text' }); // full-text search


// Prix promo incohérent (≥ prix normal) : traité comme « pas de promo », pour que le site,
// l'app et la commande affichent et facturent tous le prix normal.
produitSchema.pre("save", function (next) {
  if (Number(this.prixPromo) > 0 && Number(this.prix) > 0 && Number(this.prixPromo) >= Number(this.prix)) this.prixPromo = 0;
  next();
});
produitSchema.pre(["findOneAndUpdate", "updateOne"], async function () {
  const u = this.getUpdate() || {};
  const set = u.$set || u;
  if (set.prixPromo === undefined && set.prix === undefined) return;
  let promo = Number(set.prixPromo);
  let prix = Number(set.prix);
  // Un seul des deux champs modifié : l'autre vient du document actuel
  if (set.prixPromo === undefined || set.prix === undefined) {
    const doc = await this.model.findOne(this.getQuery()).select("prix prixPromo").lean();
    if (!doc) return;
    if (set.prixPromo === undefined) promo = Number(doc.prixPromo);
    if (set.prix === undefined) prix = Number(doc.prix);
  }
  if (promo > 0 && prix > 0 && promo >= prix) {
    if (u.$set) u.$set.prixPromo = 0; else u.prixPromo = 0;
    this.setUpdate(u);
  }
});

const Produit = mongoose.model("Produit", produitSchema);
////////////////////////////////////////////////////////////////////////////////required message///////////////////////////
const typeProduits = new mongoose.Schema({
  name: {
    type: String,
    required: [true, "un Type de produit doit avoir un nom ."],
    minlength: [2, "Le nom du type doit comporter au moins 2 caractères."],
  },
  clefCategories: {
    type: String,
    required: [true, "le type de produit doit avoir une clef de categorie"],
  },
});

const TypeProduit = mongoose.model("TypeProduit", typeProduits);

const categorie = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, "une categorie de produit doit avoir un nom ."],
      minlength: [
        2,
        "Le nom d'une categorie de produits doit comporter au moins 2 caractères.",
      ],
    },
    image: {
      type: String,
      required: true,
      match: [
        /^(http|https):\/\/\S+$/,
        "Veuillez fournir une URL d'image valide.",
      ],
    },
  },
  { strict: false }
);

const Categorie = mongoose.model("Categorie", categorie);

const userMessage = new mongoose.Schema(
  {
    date: {
      type: Date,
      default: Date.now,
      required: false,
      index: { expires: 60 * 60 * 24 * 14 },
    },
    message: {
      type: String,
      required: [true, "un message doit contenir un contenu"],
      minlength: [2, "Le message doit comporter au moins 2 caractères."],
    },
    messageType: {
      type: String,
      enum: ["text", "audio"],
      default: "text",
    },
    audioContent: {
      url: String,
      duration: Number,
    },
    clefUser: {
      type: String,
      required: [true, "un message doit comporter la clef de son créateur."],
    },
    provenance: {
      type: Boolean,
      default: true, //true==> client, false ==> admin
    },
    use: {
      type: Boolean,
      default: true,
    },
    ad: {
      type: Boolean,
      default: true,
    },
    lusUser: {
      type: Boolean,
      default: false,
    },
    lusAdmin: {
      type: Boolean,
      default: false,
    },
  },
  { strict: false }
);

const UserMessage = mongoose.model("UserMessage", userMessage);

const adminMessage = new mongoose.Schema(
  {
    date: {
      type: Date,
      default: Date.now,
      required: true,
    },
    message: {
      type: String,
      required: [true, "un message doit contenir un contenue"],
      minlength: [2, "Le message doit comporter au moins 2 caractères."],
    },
    clefAdmin: {
      type: String,
      required: [true, "un message doit comporter la cleft de sont createur."],
    },
  },
  { strict: false }
);

const AdminMessage = mongoose.model("AdminMessage", adminMessage);

const carteBancaire = new mongoose.Schema(
  {
    numeroCarte: {
      type: String,
      required: [true, "une carte bancaire doit comporter un numero"],
    },
    dateExpiration: {
      type: Date,
      required: [true, "une carte bancaire doit avoir une date d'expiration"],
    },
    cvc: {
      type: String,
      required: [true, "une carte bancaire doit avoir un code cvc"],
    },
    clefUser: {
      type: String,
      required: [
        true,
        "une carte Bancaire doit comporter la cleft de sont createur.",
      ],
    },
  },
  { strict: false }
);

const CarteBancaire = mongoose.model("CarteBancaire", carteBancaire);

const mobileMoney = new mongoose.Schema(
  {
    numero: {
      type: String,
      required: [true, "un mobileMoney doit avoir un numero"],
      validate: {
        validator: function (value) {
          // Valider le format des numéros de téléphone avec indicatif pays
          const phoneRegex = /^\+[1-9]\d{7,14}$/;
          return phoneRegex.test(value);
        },
        message: (props) =>
          `${props.value} n'est pas un format de numéro de téléphone valide! Format attendu: +XXX suivi de 8-15 chiffres`,
      },
    },
    operateur: {
      type: String,
      required: [true, "On doit connaitre l'operateur de votre numero"],
    },
    clefUser: {
      type: String,
      required: [
        true,
        "un mobileMoney doit comporter la cleft de sont createur.",
      ],
    },
  },
  { strict: false }
);

const MobileMoney = mongoose.model("MobileMoney", mobileMoney);

const paymentMethode = new mongoose.Schema(
  {
    type: {
      type: String,
      required: [true, "On doit connaitre type de moyent de payment."],
    },
    numeroCard: {
      type: Number,
      required: [false, "On doit connaitre type de moyent de payment."],
    },
    cvc: {
      type: String,
      required: [false, "On doit connaitre type de moyent de payment."],
    },
    phone: {
      type: String,
      required: [false, "On doit connaitre type de moyent de payment."],
    },
    expire: {
      type: Date,
      required: [false, "On doit connaitre type de moyent de payment."],
    },
    operateur: {
      type: String,
      required: [false, "On doit connaitre type de moyent de payment."],
    },
  },
  { strict: false }
);

const PaymentMethode = mongoose.model("PaymentMethode", paymentMethode);

const profile = new mongoose.Schema(
  {
    clefUser: {
      type: String,
      required: [true, "On doit connaitre la clef de ce Profile."],
    },
    clefMethodePayment: {
      type: String,
      required: [
        false,
        "On doit connaitre la clef de la methode de payment de ce Profile.",
      ],
    },
    numero: {
      type: String,
      required: [false, "un profile peut ne pas avoir un numero"],
      validate: {
        validator: function (value) {
          // Permettre null, undefined ou string vide
          if (value === null || value === undefined || value === "") {
            return true;
          }

          // Valider le format des numéros de téléphone avec indicatif pays
          const phoneRegex = /^\+[1-9]\d{7,14}$/;
          return phoneRegex.test(value);
        },
        message: (props) =>
          `${props.value} n'est pas un format de numéro de téléphone valide! Format attendu: +XXX suivi de 8-15 chiffres`,
      },
    },
    image: {
      type: String,
      // required: [true, "un profile doit avoir un image"],
      match: [
        /^(http|https):\/\/\S+$/,
        "Veuillez fournir une URL d'image valide.",
      ],
      default: "https://chagona.onrender.com/images/image-1688253105925-0.jpeg",
    },
  },
  { strict: true }
);

const Profile = mongoose.model("Profile", profile);

const adressShipping = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
    },
    email: {
      type: String,
      required: false,
      unique: false,
      default: "default@gmail.com",
      validate: {
        validator: function (value) {
          // Vérifier le format de l'e-mail uniquement si la valeur n'est pas null
          if (value === null || value === undefined) {
            return true; // La validation réussit pour null ou undefined
          }
          // Expression régulière pour valider le format de l'e-mail
          const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
          return emailRegex.test(value);
        },
        message: (props) =>
          `${props.value} n'est pas un format d'e-mail valide!`,
      },
    },
    region: {
      type: String,
      required: [true, "On doit connaitre le nom de la region de la livraison"],
      minlength: [
        4,
        "Le nom de la region doit comporter au moins 4 caractères.",
      ],
    },
    // ville: {
    //   type: String,
    //   required: [true, "On doit connaitre le nom de la ville de la livraison"],
    //   minlength: [
    //     4,
    //     "Le nom de la ville doit comporter au moins 4 caractères.",
    //   ],
    // },
    quartier: {
      type: String,
      required: [
        true,
        "On doit connaitre le nom du quartier pour la livraison",
      ],
      minlength: [
        2,
        "Le nom du quartier doit comporter au moins 2 caractères.",
      ],
    },
    numero: {
      type: String,
      required: [true, "un profile doit avoir un numero"],
      validate: {
        validator: function (value) {
          // Valider le format des numéros de téléphone avec indicatif pays
          const phoneRegex = /^\+[1-9]\d{7,14}$/;
          return phoneRegex.test(value);
        },
        message: (props) =>
          `${props.value} n'est pas un format de numéro de téléphone valide! Format attendu: +XXX suivi de 8-15 chiffres`,
      },
    },

    clefUser: {
      type: String,
      required: [true, "On doit connaitre la clef du Profile. a livrer"],
    },
    description: {
      type: String,
      required: false,
    },
    // Adresse structurée (livraison v3) : zone choisie dans la liste, repère, position facultative
    zoneId: { type: mongoose.Schema.Types.ObjectId, ref: "ZoneF", default: null },
    zonePath: { type: String, default: null },
    landmark: { type: String, trim: true, maxlength: 200, default: "" },
    // Localité absente de la liste (village, hameau…) : la zone choisie est la ville / région la plus proche
    localityName: { type: String, trim: true, maxlength: 100, default: "" },
    location: {
      lat: { type: Number, min: -90, max: 90 },
      lng: { type: Number, min: -180, max: 180 },
      accuracy: { type: Number, min: 0 },
    },
  },
  { strict: false }
);

const AdressShipping = mongoose.model("AdressShipping", adressShipping);

const commandeSchema = new mongoose.Schema(
  {
    clefUser: {
      type: String,
      required: [
        true,
        "On doit connaître la clé du propriétaire de cette commande.",
      ],
    },
    date: {
      type: Date,
      default: Date.now,
    },
    nbrProduits: {
      type: [
        {
          produit: { type: mongoose.Schema.Types.ObjectId, required: true },
          quantite: { type: Number, required: true, min: 1 },
          tailles: { type: [String], required: false },
          couleurs: { type: [String], required: false },
          isValideSeller: { type: Boolean, required: false, default: false },
        },
      ],
      required: true,
      validate: {
        validator: function (value) {
          return Array.isArray(value) && value.length >= 1;
        },
        message: "La commande doit contenir au moins un produit.",
      },
    },

    statusPayment: {
      type: String,
      required: [
        false,
        "On doit connaître le statut de paiement de cette commande.",
      ],
      default: "en cours",
    },
    statusLivraison: {
      type: String,
      required: [
        false,
        "On doit connaître le statut de livraison de cette commande.",
      ],
      default: "en cours",
    },
    paymentDetails: {
      customerName: String,
      msisdn: String,
      reference: String, // Référence iPay
      publicReference: String, // Référence publique iPay
      externalReference: String, // Référence interne de la commande
      paymentDate: Date,
      amount: Number,
      paymentMethod: String,
      failureReason: String,
      webhookPayload: Object,
      failureDetails: Object, // Détails complets en cas d'échec
    },
    // Suivi partageable (lien /suivi/:reference?k=…) et commande passée sans compte
    trackingToken: { type: String, index: true, sparse: true },
    isGuestOrder: { type: Boolean, default: false },
    // Invité dont le SMS n'est pas arrivé : l'équipe confirme la commande par appel avant préparation
    phoneConfirmation: { type: String, enum: ['none', 'pending', 'confirmed'], default: 'none', index: true },
    livraisonDetails: {
      customerName: String,
      email: String,
      region: String, // Référence iPay
      quartier: String, // Référence publique iPay
      numero: String,
      description: String,
      zoneId: { type: mongoose.Schema.Types.ObjectId, ref: "ZoneF" },
      zonePath: String,
      landmark: String,
      localityName: String,
      location: { lat: Number, lng: Number, accuracy: Number },
    },
    prix: {
      type: Number,
      required: false,
    },
    prixTotal: {
      type: Number,
      required: false,
    },
    fraisLivraison: {
      type: Number,
      required: false,
      default: 0,
    },
    reduction: {
      type: Number,
      required: false,
      default: 0,
    },
    pointsUsed: {
      type: Number,
      required: false,
      default: 0,
    },
    pointsDiscount: {
      type: Number,
      required: false,
      default: 0,
    },
    codePro: {
      type: Boolean,
      default: false,
    },
    idCodePro: {
      type: String,
      required: false,
    },
    codePromo: {
      type: String,
      required: false,
    },
    traitement: {
      type: Boolean,
      default: false,
    },
    reference: {
      type: String,
      default: "none",
    },
    etatTraitement: {
      type: String,
      enum: [
        "traitement",
        "reçu par le livreur",
        "en cours de livraison",
        "livraison reçu",
        "livré",
        "annulé",
        "Traité",
      ],
      default: "traitement",
      required: [
        true,
        "L'état de traitement de la commande doit être spécifié.",
      ],
    },
    prod: Object,
    shippingByStore: {
      type: [
        {
          storeId: { type: String, required: true },
          storeName: { type: String, required: true },
          shippingCost: { type: Number, required: true },
          // Moteur de livraison v3 (instantané au moment de la commande)
          relation: { type: String, default: null },
          delay: { type: String, default: null },
          quoteRequired: { type: Boolean, default: false },
          freeShippingCampaign: { type: String, default: null },
          freeShippingAmount: { type: Number, default: 0 },
        },
      ],
      required: false,
      default: [],
    },
  },
  { strict: false }
);

commandeSchema.index({ clefUser: 1, date: -1 });
commandeSchema.index({ reference: 1 });
commandeSchema.index({ date: -1 });

const Commande = mongoose.model("Commande", commandeSchema);

const productComment = new mongoose.Schema(
  {
    description: {
      type: String,
      required: [true, "un commentaire doit avoir du contenut"],
    },
    userName: {
      type: String,
    },
    clefProduct: {
      type: String,
      required: [true, "On doit connaitre la clef du produit."],
    },
    clefType: {
      type: String,
      required: [true, "On doit connaitre la clef du type de produit."],
    },
    date: {
      type: Date,
      default: Date.now,
    },
    etoil: {
      type: Number,
      default: 5,
    },
  },
  { strict: false }
);

const ProductComment = mongoose.model("productComment", productComment);

const codepromo = new mongoose.Schema(
  {
    date: {
      type: Date,
      default: Date.now(),
    },
    code: {
      type: String,
      required: [true, "vous n'avez pas fournit de code promo."],
    },
    dateExpirate: {
      type: Date,
      required: [true, "vous avez pas fournit de date d'expiration."],
    },
    prixReduiction: {
      type: Number,
      required: [true, "vous avez pas fourni le prix de reduction."],
    },
    isValide: {
      type: Boolean,
      default: false,
    },
    clefUser: {
      type: String,
      required: [true, "vous avez pas fourni le cleUser de ce code."],
    },
    isWelcomeCode: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true, strict: false }
);

const store = new mongoose.Schema(
  {
    date: {
      type: Date,
      default: Date.now(),
    },
    clefFournisseur: {
      type: String,
      required: [
        true,
        "vous avez pas  fourni le clefFournisseur de cette store",
      ],
    },
    name: {
      type: String,
      required: [true, "vous avez pas  fourni le nom de la boutique."],
    },
    slug: {
      type: String,
      required: [true, "vous avez pas  fourni le slug de la boutique."],
    },
    image: {
      type: String,
      required: false,
      match: [
        /^(http|https):\/\/\S+$/,
        "Veuillez fournir une URL d'image valide.",
      ],
    },
  },
  { strict: false }
);

const Store = mongoose.model("Store", store);

const productPub = new mongoose.Schema(
  {
    date: {
      type: Date,
      default: Date.now(),
    },
    pub: {
      type: Boolean,
      default: false,
    },
    clefCategorie: {
      type: String,
      required: [true, "vous avez pas  fourni le clefCategorie de cette pub"],
    },
    image: {
      type: String,
      required: true,
      match: [
        /^(http|https):\/\/\S+$/,
        "Veuillez fournir une URL d'image valide.",
      ],
    },
  },
  { strict: false }
);

const ProductPub = mongoose.model("ProductPub", productPub);

codepromo.statics.updateIsValideAsync = async function () {
  const currentDate = new Date();
  await this.updateMany(
    { dateExpirate: { $lt: currentDate } },
    { isValide: false }
  );
};

const PromoCode = mongoose.model("CodePromo", codepromo);

// Inscription simplifiée : ces informations sont complétées après la création du compte,
// elles ne sont exigées qu'une fois la boutique envoyée pour validation
function requiredOnceSubmitted() {
  // Mise à jour par requête (findByIdAndUpdate…) : `this` est la requête, pas la fiche ;
  // on ne bloque pas ici (un compte en préparation enregistre un profil partiel)
  if (this && typeof this.getUpdate === "function") return false;
  return this.onboardingStatus !== "preparing";
}

const sellerRequestSchema = new mongoose.Schema(
  {
    // Informations de base
    email: {
      // Unicité : index partiel plus bas (seulement quand l'email est renseigné —
      // un vendeur créé avec son seul téléphone n'a pas d'email)
      type: String,
      required: false,
      validate: {
        validator: (v) =>
          v == null || /^[\w-]+(\.[\w-]+)*@([\w-]+\.)+[a-zA-Z]{2,7}$/.test(v),
        message: "Format d'email invalide",
      },
    },
    subscriptionId:{
        type: mongoose.Schema.Types.ObjectId,
        ref: "PricingPlan", // Référence à ton modèle de plan de tarification
      },
    emailp: {
      type: String,
      required: false,
      unique: false,
      validate: {
        validator: function (value) {
          // Vérifier le format de l'e-mail uniquement si la valeur n'est pas null
          if (value === null || value === undefined) {
            return true; // La validation réussit pour null ou undefined
          }
          // Expression régulière pour valider le format de l'e-mail
          const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
          return emailRegex.test(value);
        },
        message: (props) =>
          `${props.value} n'est pas un format d'e-mail valide!`,
      },
    },
    name: {
      type: String,
      required: requiredOnceSubmitted,
      minLength: [3, "Le nom doit contenir au moins 3 caractères"],
    },
    userName2: {
      type: String,
      required: requiredOnceSubmitted,
      minLength: [2, "Le prénom doit contenir au moins 2 caractères"],
    },
    password: {
      type: String,
      required: true,
    },
    phone: {
      type: String,
      required: false,
      default: null,
      // Unicité : index partiel « phone_unique_si_renseigne » plus bas (null autorisé plusieurs fois)
      validate: {
        validator: (v) => v == null || /^\+[1-9]\d{7,14}$/.test(v),
        message: "Format de numéro de téléphone invalide",
      },
    },

    // Informations boutique
    storeName: {
      type: String,
      required: true,
      unique: true,
    },
    storeDescription: {
      type: String,
    },
    category: {
      type: String,
      required: requiredOnceSubmitted,
    },
    storeType: {
      type: String,
      required: requiredOnceSubmitted,
      enum: ["physique", "enligne", "hybride"],
    },
    businessProfile: {
      type: String,
      required: false,
      default: "hybride",
      enum: ["commercant", "createur", "hybride"],
    },

    // Localisation
    region: {
      type: String,
      required: requiredOnceSubmitted,
    },
    city: {
      type: String,
      required: requiredOnceSubmitted,
    },
    address: {
      type: String,
    },

    // Contact et réseaux sociaux
    businessPhone: {
      type: String,
    },
    whatsapp: String,
    facebook: String,
    instagram: String,
    website: String,

    // Documents et média
    ownerIdentity: {
      type: String,
      required: requiredOnceSubmitted,
    },
    logo: String,

    // Informations opérationnelles
    openingHours: String,
    minimumOrder: String,
    isvalid: {
      type: Boolean,
      default: false,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },

    // Nouveaux champs pour les fonctionnalités sociales
    followers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User", // Référence à ton modèle d'utilisateur
      },
    ],
    followersCount: {
      type: Number,
      default: 0,
    },
    rating: {
      type: Number,
      default: 0,
    },
    reviewsCount: {
      type: Number,
      default: 0,
    },
    likesCount: {
      type: Number,
      default: 0,
    },
    suspensionReason: {
      type: String,
      required: false,
      default: null
    },
    suspensionDate: {
      type: Date,
      required: false,
      default: null
    },
    // Statut d'abonnement dénormalisé pour les requêtes rapides
    subscriptionStatus: {
      type: String,
      enum: ['active', 'trial', 'expired', 'suspended', 'cancelled', 'pending'],
      default: 'pending',
    },
    // Modules métier activés par l'admin
    modules: {
      bilanJournalier:    { type: Boolean, default: true },
      alertesStock:       { type: Boolean, default: true },
      performanceProduits:{ type: Boolean, default: true },
      carnetCreances:     { type: Boolean, default: true },
      rapportPeriodique:  { type: Boolean, default: true },
    },
    // Modules offerts par l'admin en plus de ceux du plan (ex. ['carnetCreances'])
    moduleGrants: { type: [String], default: undefined },
    // Quota SMS pour le module CarnetCreances
    smsQuota: {
      mensuel:   { type: Number, default: 0 },
      utilise:   { type: Number, default: 0 },
      resetDate: { type: Date, default: null },
    },
    stockAlertSeuil: { type: Number, default: 5 },
    // Moteur de livraison v3 : lieu d'expédition (zone) et modèle de livraison affecté par l'admin
    shippingOriginZoneId: { type: mongoose.Schema.Types.ObjectId, ref: "ZoneF", default: null },
    shippingTemplateId: { type: mongoose.Schema.Types.ObjectId, ref: "ShippingTemplate", default: null },
    expoPushTokens: { type: [String], default: [] },
    // Essai gratuit : démarre à la première validation par l'équipe, pas à l'inscription
    trialStartsOnApproval: { type: Boolean },
    trialStartedAt: { type: Date },
    // Inscription simplifiée : « preparing » (complète sa boutique) → « submitted » (envoyée pour validation)
    onboardingStatus: { type: String, enum: ["preparing", "submitted"] },
    onboardingSubmittedAt: { type: Date },
    // Parrainage entre vendeurs : code imprimé sur le badge, et parrain de la boutique
    sellerRefCode: { type: String },
    referredBySeller: { type: mongoose.Schema.Types.ObjectId, ref: "SellerRequest" },
    referredByCode: { type: String },
    referredAt: { type: Date },
  },
  { strict: false }
);

hideSecrets(sellerRequestSchema);
// Email unique uniquement s'il est renseigné : avec un index unique classique, deux vendeurs
// sans email entraient en conflit (« email déjà utilisé ») car MongoDB les indexe tous comme null.
sellerRequestSchema.index(
  { email: 1 },
  { unique: true, name: "email_unique_si_renseigne", partialFilterExpression: { email: { $gt: "" } } }
);

// Même règle pour le téléphone : inscription par e-mail possible sans numéro
sellerRequestSchema.index(
  { phone: 1 },
  { unique: true, name: "phone_unique_si_renseigne", partialFilterExpression: { phone: { $gt: "" } } }
);

sellerRequestSchema.index(
  { sellerRefCode: 1 },
  { unique: true, name: "seller_ref_code_unique", partialFilterExpression: { sellerRefCode: { $gt: "" } } }
);
sellerRequestSchema.index({ referredBySeller: 1 }, { sparse: true });

// Notifie le vendeur à chaque activation / suspension / réactivation de son compte
require("./services/sellerAccountHooks")(sellerRequestSchema);
const SellerRequest = mongoose.model("SellerRequest", sellerRequestSchema);

// ─── Notifications vendeur ────────────────────────────────────────────────────
const sellerNotificationSchema = new mongoose.Schema({
  sellerId:  { type: mongoose.Schema.Types.ObjectId, ref: 'SellerRequest', required: true, index: true },
  type:      { type: String, required: true },  // 'new_order', ...
  title:     { type: String, required: true },
  body:      { type: String, required: true },
  data:      { type: mongoose.Schema.Types.Mixed, default: {} },
  readAt:    { type: Date, default: null },
}, { timestamps: true });

sellerNotificationSchema.index({ sellerId: 1, createdAt: -1 });

const SellerNotification = mongoose.model('SellerNotification', sellerNotificationSchema);

// Schéma pour les plans tarifaires
// Schéma pour les plans tarifaires
// const pricingPlanSchema = new mongoose.Schema({
//   // Référence au store
//   storeId: {
//     type: mongoose.Schema.Types.ObjectId,
//     ref: "SellerRequest",
//     required: true,
//   },

//   // Type de plan
//   planType: {
//     type: String,
//     required: true,
//     enum: ["Starter", "Pro", "Business"],
//   },

//   // Informations générées automatiquement selon le type
//   price: {
//     monthly: {
//       type: Number,
//       required: true,
//     },
//     annual: {
//       type: Number,
//       required: true,
//     },
//   },
//   commission: {
//     type: Number,
//     required: true,
//   },
//   productLimit: {
//     type: Number,
//     required: true,
//   },

//   // Fonctionnalités activées
//   features: {
//     productManagement: {
//       maxProducts: Number,
//       maxVariants: Number,
//       maxCategories: Number,
//       catalogImport: Boolean,
//     },
//     paymentOptions: {
//       manualPayment: Boolean,
//       mobileMoney: Boolean,
//       cardPayment: Boolean,
//       customPayment: Boolean,
//     },
//     support: {
//       responseTime: Number,
//       channels: [
//         {
//           type: String,
//           enum: ["email", "chat", "phone", "vip"],
//         },
//       ],
//       onboarding: String,
//     },
//     marketing: {
//       marketplaceVisibility: {
//         type: String,
//         enum: ["standard", "prioritaire", "premium"],
//       },
//       maxActiveCoupons: Number,
//       emailMarketing: Boolean,
//       abandonedCartRecovery: Boolean,
//     },
//   },

//   // Statut et dates
//   status: {
//     type: String,
//     enum: ["active", "inactive", "pending"],
//     default: "active",
//   },
//   startDate: {
//     type: Date,
//     default: Date.now,
//   },
//   endDate: {
//     type: Date,
//   },
//   createdAt: {
//     type: Date,
//     default: Date.now,
//   },
//   updatedAt: {
//     type: Date,
//   },
// });

// // Middleware pre-save
// pricingPlanSchema.pre("save", function (next) {
//   this.updatedAt = new Date();
//   next();
// });

// const PricingPlan = mongoose.model("PricingPlan", pricingPlanSchema);

/**
 * Modèle d'abonnement amélioré avec gestion des états et transitions
 */
const pricingPlanSchema = new mongoose.Schema({
  // Référence au vendeur
  storeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "SellerRequest",
    required: true,
  },

  // Type de plan et configuration
  planType: {
    type: String,
    required: true,
    enum: ["Starter", "Pro", "Business"],
  },

  // Configuration financière
  price: {
    monthly: { type: Number, required: true },
    annual: { type: Number, required: true },
  },
  commission: { type: Number, required: true },
  productLimit: { type: Number, required: true },

  // Caractéristiques du plan
  features: {
    productManagement: {
      maxProducts: Number,
      maxVariants: Number,
      maxCategories: Number,
      catalogImport: Boolean,
    },
    paymentOptions: {
      manualPayment: Boolean,
      mobileMoney: Boolean,
      cardPayment: Boolean,
      customPayment: Boolean,
    },
    support: {
      responseTime: Number,
      channels: [String],
      onboarding: String,
    },
    marketing: {
      marketplaceVisibility: String,
      maxActiveCoupons: Number,
      emailMarketing: Boolean,
      abandonedCartRecovery: Boolean,
    },
  },

  // Dates et durée
  startDate: { type: Date, required: true },
  endDate: { type: Date, required: true },
  
  // Statut de l'abonnement
  status: {
    type: String,
    enum: ['trial', 'active', 'pending_activation', 'expired', 'cancelled', 'queued'],
    default: 'trial'
  },

  // Type de période
  subscriptionType: {
    type: String,
    enum: ['trial', 'paid_monthly', 'paid_annual'],
    default: 'trial'
  },

  // Position dans la file d'attente (si applicable)
  queuePosition: {
    type: Number,
    default: null
  },

  // Cycle de facturation
  billingCycle: {
    type: String,
    enum: ['monthly', 'annual'],
    default: 'monthly'
  },

  // Période d'essai
  isTrialPeriod: {
    type: Boolean,
    default: false
  },
  trialEndDate: Date,

  // Gestion des notifications
  notifications: {
    expiry7Days: { sent: Boolean, sentAt: Date },
    expiry1Day: { sent: Boolean, sentAt: Date },
    expired: { sent: Boolean, sentAt: Date },
    suspended: { sent: Boolean, sentAt: Date }
  },

  // Informations de paiement
  paymentInfo: {
    method: String,
    amount: Number,
    paidAt: Date,
    transactionId: String,
    verified: Boolean,
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Admin"
    },
    verifiedAt: Date
  },

  // Référence à l'abonnement précédent (pour les renouvellements)
  previousSubscriptionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "PricingPlan"
  },

  // Référence à l'abonnement suivant (file d'attente)
  nextSubscriptionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "PricingPlan"
  },

  // Métadonnées
  invoiceNumber: String,
  createdBy: {
    userId: mongoose.Schema.Types.ObjectId,
    role: { type: String, enum: ['system', 'admin', 'seller'] }
  },
  
  // Historique des changements de statut
  statusHistory: [{
    status: String,
    changedAt: { type: Date, default: Date.now },
    changedBy: {
      userId: mongoose.Schema.Types.ObjectId,
      role: String
    },
    reason: String
  }]

}, {
  timestamps: true
});

// Index pour optimiser les requêtes
pricingPlanSchema.index({ storeId: 1, status: 1 });
pricingPlanSchema.index({ status: 1, endDate: 1 });
pricingPlanSchema.index({ queuePosition: 1 });

// Middleware pour ajouter automatiquement les changements de statut
pricingPlanSchema.pre('save', function(next) {
  if (this.isModified('status')) {
    this.statusHistory.push({
      status: this.status,
      changedAt: new Date(),
      changedBy: this.createdBy || { role: 'system' },
      reason: 'Changement de statut automatique'
    });
  }
  next();
});

const PricingPlan = mongoose.model("PricingPlan", pricingPlanSchema);


const Zone = mongoose.model("Zone", zoneSchema);
const Transporteur = mongoose.model("Transporteur", transporteurSchema);
const transactionSchema = new mongoose.Schema(
  {
    transactionId: {
      type: String,
      required: true,
      unique: true,
    },
    userId: {
      type: String,
      required: true,
    },
    amount: {
      type: Number,
      required: true,
      min: [0, "Le montant ne peut pas être négatif"],
    },
    status: {
      type: String,
      enum: ["en_attente", "complete", "echec"],
      default: "en_attente",
    },
    paymentMethod: {
      type: String,
      required: true,
      enum: [
        "Visa",
        "master Card",
        "Mobile Money",
        "zeyna",
        "nita",
        "amana",
        "Payment a domicile",
        "payé à la livraison",
      ],
    },
    orderId: {
      type: String,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { strict: false }
);

const Transaction = mongoose.model("Transaction", transactionSchema);

const likeSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    produit: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Produit",
      required: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { strict: false }
);

// Index composé pour éviter les doublons de likes
likeSchema.index({ user: 1, produit: 1 }, { unique: true });

const Like = mongoose.model("Like", likeSchema);

// ─── Tombstone produits supprimés physiquement ───────────────────────────────
// Quand un produit est supprimé via deleteOne(), son ID est conservé ici
// pour que le heartbeat puisse notifier l'app mobile de le retirer du cache
const deletedProductSchema = new mongoose.Schema({
  productId:   { type: mongoose.Schema.Types.ObjectId, required: true },
  sellerId:    { type: mongoose.Schema.Types.ObjectId, required: true },
  deletedAt:   { type: Date, default: Date.now },
}, { collection: 'deleted_products' });
deletedProductSchema.index({ sellerId: 1, deletedAt: -1 });
// Auto-purge après 30 jours (TTL index) — le mobile aura eu le temps de sync
deletedProductSchema.index({ deletedAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

const DeletedProduct = mongoose.model("DeletedProduct", deletedProductSchema);

// ─── Agents caissier ─────────────────────────────────────────────────────────
// Un agent appartient à un seller (storeId), peut uniquement utiliser la caisse POS.
// Authentification : phone + PIN (4 chiffres, hashé bcrypt).
// Quota par plan : Starter=0, Pro=2, Business=6 agents actifs max.
const sellerAgentSchema = new mongoose.Schema({
  storeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'SellerRequest',
    required: true,
    index: true,
  },
  name: {
    type: String,
    required: true,
    minlength: [2, 'Le nom doit contenir au moins 2 caractères'],
  },
  phone: {
    type: String,
    required: true,
    validate: {
      validator: (v) => /^\+[1-9]\d{7,14}$/.test(v),
      message: 'Format de numéro invalide',
    },
  },
  pin: {
    type: String,
    required: true, // stocké hashé (bcrypt)
  },
  role: {
    type: String,
    enum: ['caissier'],
    default: 'caissier',
  },
  isActive: {
    type: Boolean,
    default: true,
  },
  photo: {
    type: String,
    default: null,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
}, { strict: false });

// Index composite : un seul numéro par boutique
sellerAgentSchema.index({ storeId: 1, phone: 1 }, { unique: true });

hideSecrets(sellerAgentSchema);
const SellerAgent = mongoose.model('SellerAgent', sellerAgentSchema);

module.exports = {
  User,
  Admin,
  Fournisseur,
  Produit,
  TypeProduit,
  Categorie,
  UserMessage,
  AdminMessage,
  CarteBancaire,
  MobileMoney,
  PaymentMethode,
  Profile,
  AdressShipping,
  Commande,
  ProductComment,
  PromoCode,
  ProductPub,
  Store,
  SellerRequest,
  Zone,
  Transporteur,
  PricingPlan,
  Transaction,
  Like,
  DeletedProduct,
  SellerAgent,
  SellerNotification,
};
