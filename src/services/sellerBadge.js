/**
 * Badge « Vendeur officiel Ihambaobab » en PNG, en deux formats :
 *   - square : 1080×1080 (post Facebook / Instagram / WhatsApp)
 *   - story  : 1080×1920 (statut WhatsApp, story Instagram, TikTok)
 * Une seule source pour l'app vendeur, le portail web et l'admin.
 * Rendu SVG → PNG avec resvg (polices embarquées : aucune police système nécessaire).
 */
const fs = require("fs");
const path = require("path");
const axios = require("axios");
const QRCode = require("qrcode");

const BRAND = { turquoise: "#30A08B", sand: "#B2905F", wood: "#B17236", ink: "#1F2937", muted: "#6B7280" };
const FORMATS = { square: { w: 1080, h: 1080 }, story: { w: 1080, h: 1920 } };
const ASSETS = path.join(__dirname, "..", "..", "assets");
const FONT_FILES = ["MuseoModerno-Medium.ttf", "MuseoModerno-Bold.ttf", "MuseoModerno-ExtraBold.ttf"]
  .map((f) => path.join(ASSETS, "fonts", f));
const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

let brandLogo = null;
const brandLogoUri = () => {
  if (brandLogo === null) {
    try {
      brandLogo = `data:image/png;base64,${fs.readFileSync(path.join(ASSETS, "badge", "logo-ihambaobab.png")).toString("base64")}`;
    } catch { brandLogo = ""; }
  }
  return brandLogo;
};

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Taille de police qui fait tenir le nom de boutique sur la largeur disponible (approximation)
function fitFont(text, maxWidth, maxSize, minSize = 40) {
  const len = Math.max(1, [...String(text)].length);
  return Math.max(minSize, Math.min(maxSize, Math.floor(maxWidth / (len * 0.62))));
}

// Coupe un nom trop long en deux lignes au plus
function splitName(name, maxChars) {
  const n = String(name || "").trim();
  if ([...n].length <= maxChars) return [n];
  const words = n.split(/\s+/);
  let a = "";
  while (words.length && [...`${a} ${words[0]}`.trim()].length <= maxChars) a = `${a} ${words.shift()}`.trim();
  if (!a) return [`${[...n].slice(0, maxChars - 1).join("")}…`];
  let b = words.join(" ");
  if ([...b].length > maxChars) b = `${[...b].slice(0, maxChars - 1).join("")}…`;
  return b ? [a, b] : [a];
}

const initials = (name) => {
  const w = String(name || "").trim().split(/\s+/).filter(Boolean);
  return ((w[0]?.[0] || "I") + (w[1]?.[0] || "")).toUpperCase();
};

const memberSince = (d) => {
  const date = d ? new Date(d) : null;
  if (!date || isNaN(date)) return "";
  return `Membre depuis ${MONTHS[date.getMonth()]} ${date.getFullYear()}`;
};

/** Logo de la boutique en data URI PNG (Cloudinary sait le convertir et le recadrer) */
async function fetchLogo(url) {
  if (!url || !/^https?:\/\//i.test(url)) return null;
  let src = url;
  if (/res\.cloudinary\.com\/.+\/upload\//.test(url)) {
    src = url.replace("/upload/", "/upload/f_png,w_400,h_400,c_fill,g_auto/");
  }
  try {
    const r = await axios.get(src, { responseType: "arraybuffer", timeout: 6000, maxContentLength: 5 * 1024 * 1024 });
    const type = String(r.headers["content-type"] || "");
    if (!/image\/(png|jpe?g)/.test(type)) return null;
    return `data:${type.split(";")[0]};base64,${Buffer.from(r.data).toString("base64")}`;
  } catch {
    return null;
  }
}

/** QR code dessiné en carrés SVG */
function qrSvg(text, x, y, size, color = BRAND.ink) {
  const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const cell = size / n;
  let d = "";
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (qr.modules.get(r, c)) d += `M${(x + c * cell).toFixed(2)} ${(y + r * cell).toFixed(2)}h${cell.toFixed(2)}v${cell.toFixed(2)}h-${cell.toFixed(2)}z`;
    }
  }
  return `<path d="${d}" fill="${color}" shape-rendering="crispEdges"/>`;
}

function avatar(cx, cy, r, logoUri, storeName) {
  const ring = `<circle cx="${cx}" cy="${cy}" r="${r + 14}" fill="#fff"/><circle cx="${cx}" cy="${cy}" r="${r + 8}" fill="none" stroke="${BRAND.sand}" stroke-width="6"/>`;
  if (logoUri) {
    return `${ring}<clipPath id="av"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath>
      <image href="${logoUri}" x="${cx - r}" y="${cy - r}" width="${r * 2}" height="${r * 2}" preserveAspectRatio="xMidYMid slice" clip-path="url(#av)"/>`;
  }
  return `${ring}<circle cx="${cx}" cy="${cy}" r="${r}" fill="${BRAND.turquoise}"/>
    <text x="${cx}" y="${cy + r * 0.3}" text-anchor="middle" font-family="MuseoModerno" font-weight="800" font-size="${Math.round(r * 0.85)}" fill="#fff">${esc(initials(storeName))}</text>`;
}

function background(w, h) {
  return `<rect width="${w}" height="${h}" fill="${BRAND.turquoise}"/>
    <circle cx="${w * 0.92}" cy="${h * 0.06}" r="${w * 0.32}" fill="#fff" opacity="0.08"/>
    <circle cx="${w * 0.04}" cy="${h * 0.96}" r="${w * 0.38}" fill="${BRAND.sand}" opacity="0.35"/>
    <circle cx="${w * 0.1}" cy="${h * 0.12}" r="${w * 0.05}" fill="#fff" opacity="0.10"/>`;
}

function pill(cx, y, text, size) {
  const width = Math.round([...text].length * size * 0.68 + size * 2.4);
  const h = Math.round(size * 2.1);
  return `<rect x="${cx - width / 2}" y="${y}" width="${width}" height="${h}" rx="${h / 2}" fill="${BRAND.wood}"/>
    <text x="${cx}" y="${y + h * 0.68}" text-anchor="middle" font-family="MuseoModerno" font-weight="700" font-size="${size}" letter-spacing="3" fill="#fff">${esc(text)}</text>`;
}

// Nom de la boutique (1 ou 2 lignes) à partir du haut du bloc ; renvoie la ligne de base de la dernière ligne
function nameLines(cx, top, name, maxWidth, maxSize1, maxSize2, maxChars) {
  const lines = splitName(name, maxChars);
  const cap = lines.length > 1 ? maxSize2 : maxSize1;
  const size = Math.min(...lines.map((l) => fitFont(l, maxWidth, cap)));
  const base = (i) => Math.round(top + size * 0.8 + i * size * 1.1);
  return {
    svg: lines.map((l, i) => `<text x="${cx}" y="${base(i)}" text-anchor="middle" font-family="MuseoModerno" font-weight="800" font-size="${size}" fill="${BRAND.ink}">${esc(l)}</text>`).join(""),
    last: base(lines.length - 1),
  };
}

function squareSvg(d) {
  const { w, h } = FORMATS.square;
  const card = { x: 70, y: 70, w: w - 140, h: h - 140 };
  const cx = w / 2;
  const avatarCy = 382;
  const name = nameLines(cx, 500, d.storeName, card.w - 120, 74, 58, 20);
  const bottomY = card.y + card.h - 300;
  const qrSize = 220;
  const logo = brandLogoUri();
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    ${background(w, h)}
    <rect x="${card.x}" y="${card.y}" width="${card.w}" height="${card.h}" rx="48" fill="#fff"/>
    ${logo ? `<image href="${logo}" x="${cx - 165}" y="${card.y + 34}" width="330" height="89"/>` : ""}
    ${pill(cx, 205, "VENDEUR OFFICIEL", 26)}
    ${avatar(cx, avatarCy, 88, d.logoUri, d.storeName)}
    ${name.svg}
    <text x="${cx}" y="${name.last + 48}" text-anchor="middle" font-family="MuseoModerno" font-weight="500" font-size="30" fill="${BRAND.muted}">${esc(d.since)}</text>
    <line x1="${card.x + 60}" y1="${bottomY - 26}" x2="${card.x + card.w - 60}" y2="${bottomY - 26}" stroke="#E5E7EB" stroke-width="3"/>
    <rect x="${card.x + 60}" y="${bottomY}" width="${qrSize + 30}" height="${qrSize + 30}" rx="20" fill="#fff" stroke="${BRAND.turquoise}" stroke-width="4"/>
    ${qrSvg(d.url, card.x + 75, bottomY + 15, qrSize)}
    <text x="${card.x + 350}" y="${bottomY + 62}" font-family="MuseoModerno" font-weight="700" font-size="36" fill="${BRAND.ink}">Scannez pour visiter</text>
    <text x="${card.x + 350}" y="${bottomY + 106}" font-family="MuseoModerno" font-weight="700" font-size="36" fill="${BRAND.ink}">ma boutique</text>
    <text x="${card.x + 350}" y="${bottomY + 150}" font-family="MuseoModerno" font-weight="500" font-size="28" fill="${BRAND.turquoise}">ihambaobab.com</text>
    <rect x="${card.x + 350}" y="${bottomY + 178}" width="${card.w - 410}" height="70" rx="16" fill="${BRAND.sand}" opacity="0.15"/>
    <text x="${card.x + 372}" y="${bottomY + 222}" font-family="MuseoModerno" font-weight="500" font-size="25" fill="${BRAND.ink}">Commerçant ? Code vendeur <tspan font-weight="800" fill="${BRAND.wood}">${esc(d.code)}</tspan></text>
  </svg>`;
}

function storySvg(d) {
  const { w, h } = FORMATS.story;
  const card = { x: 70, y: 150, w: w - 140, h: h - 300 };
  const cx = w / 2;
  const logo = brandLogoUri();
  const name = nameLines(cx, 774, d.storeName, card.w - 120, 96, 80, 22);
  const sinceY = name.last + 60;
  const qrSize = 360;
  const qrY = sinceY + 60;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    ${background(w, h)}
    <text x="${cx}" y="100" text-anchor="middle" font-family="MuseoModerno" font-weight="700" font-size="40" fill="#fff">Ma boutique est en ligne !</text>
    <rect x="${card.x}" y="${card.y}" width="${card.w}" height="${card.h}" rx="56" fill="#fff"/>
    ${logo ? `<image href="${logo}" x="${cx - 220}" y="${card.y + 50}" width="440" height="119"/>` : ""}
    ${pill(cx, card.y + 200, "VENDEUR OFFICIEL", 32)}
    ${avatar(cx, 590, 140, d.logoUri, d.storeName)}
    ${name.svg}
    <text x="${cx}" y="${sinceY}" text-anchor="middle" font-family="MuseoModerno" font-weight="500" font-size="36" fill="${BRAND.muted}">${esc(d.since)}</text>
    <rect x="${cx - qrSize / 2 - 22}" y="${qrY}" width="${qrSize + 44}" height="${qrSize + 44}" rx="28" fill="#fff" stroke="${BRAND.turquoise}" stroke-width="5"/>
    ${qrSvg(d.url, cx - qrSize / 2, qrY + 22, qrSize)}
    <text x="${cx}" y="${qrY + qrSize + 110}" text-anchor="middle" font-family="MuseoModerno" font-weight="700" font-size="44" fill="${BRAND.ink}">Scannez pour visiter ma boutique</text>
    <text x="${cx}" y="${qrY + qrSize + 160}" text-anchor="middle" font-family="MuseoModerno" font-weight="500" font-size="34" fill="${BRAND.turquoise}">ihambaobab.com</text>
    <rect x="${card.x + 60}" y="${card.y + card.h - 150}" width="${card.w - 120}" height="100" rx="22" fill="${BRAND.sand}" opacity="0.15"/>
    <text x="${cx}" y="${card.y + card.h - 88}" text-anchor="middle" font-family="MuseoModerno" font-weight="500" font-size="32" fill="${BRAND.ink}">Commerçant ? Code vendeur <tspan font-weight="800" fill="${BRAND.wood}">${esc(d.code)}</tspan></text>
    <text x="${cx}" y="${h - 60}" text-anchor="middle" font-family="MuseoModerno" font-weight="500" font-size="32" fill="#fff">Vendez vous aussi sur Ihambaobab</text>
  </svg>`;
}

// Petit cache mémoire : le badge ne change que si la boutique change
const cache = new Map();
const CACHE_MAX = 200;

/**
 * @param {object} seller  { _id, storeName, logo, createdAt, updatedAt }
 * @param {"square"|"story"} format
 * @param {string} code    code parrain vendeur
 * @param {string} url     lien encodé dans le QR code
 */
async function renderBadge(seller, format, code, url) {
  const fmt = FORMATS[format] ? format : "square";
  const key = `${seller._id}:${fmt}:${seller.storeName}:${seller.logo || ""}:${code}:${url}`;
  if (cache.has(key)) return cache.get(key);

  const { Resvg } = require("@resvg/resvg-js");
  const data = {
    storeName: seller.storeName || "Ma boutique",
    since: memberSince(seller.trialStartedAt || seller.createdAt),
    code: code || "",
    url,
    logoUri: await fetchLogo(seller.logo),
  };
  const svg = fmt === "story" ? storySvg(data) : squareSvg(data);
  const png = new Resvg(svg, {
    font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: "MuseoModerno" },
    fitTo: { mode: "original" },
  }).render().asPng();

  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(key, png);
  return png;
}

module.exports = { renderBadge, FORMATS };
