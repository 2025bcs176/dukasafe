import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { LedgerStore } from "./store.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.resolve(__dirname, "../public");

export const CATALOG = [
  { id: "cement", name: "Tororo Cement 50kg", price: 32500 },
  { id: "iron_sheet", name: "Roofing Iron Sheet (3m)", price: 38000 },
  { id: "padlock", name: "Heavy Duty Padlock", price: 18000 },
  { id: "pvc_pipe", name: "PVC Pipe 4-inch", price: 24000 },
  { id: "paint", name: "Sadolin Weatherguard 4L", price: 85000 }
];

const ALLOWED_PAYMENTS = new Set(["Cash", "MTN MoMo", "Airtel Money"]);
const ALLOWED_LANGUAGES = new Set(["English", "Luganda", "Runyankole"]);

const COACH_KB = {
  en: {
    cost: "Microinsurance in Uganda (like Hospital Sente) starts at UGX 1,000 to UGX 5,000 per month via Mobile Money—less than one cup of tea per day.",
    why: "Without insurance, one hospital stay or shop fire wipes out your working capital. Consistent DukaSafe sales logs also prove your cashflow to SACCOs for cheaper loans.",
    claim: "To claim, submit your hospital discharge form or photo proof via Mobile Money/WhatsApp within 48 hours—payouts go directly to your Mobile Money wallet.",
    ura: "By default, DukaSafe keeps your records 100% private for your shop only. Optional EFRIS Mode is OFF unless you are VAT-registered and turn it ON yourself."
  },
  lg: {
    cost: "Insuwalansi entono mu Uganda (nga Hospital Sente) etandikira ku UGX 1,000 okutuuka ku UGX 5,000 buli mwezi ku Mobile Money—kitono okusinga ekikopo ky'caayi buli lunaku.",
    why: "Bw'otoba na insuwalansi, obulwadde oba omuliro mu dduuka biyinza okumalawo kapito wo. Okutereka eby'okutunda mu DukaSafe kikuwa n'obwesige okufuna looni mu SACCO.",
    claim: "Okufuna ssente zo ng'ofunye obuzibu, weereza olupapula lw'eddwaaliro oba ebifaananyi ku WhatsApp oba Mobile Money mu ssaawa 48—ssente zijja butereevu ku ssimu yo.",
    ura: "DukaSafe ekuuma eby'edduuka lyo nga bya kyama ku lwo. Enkola ya EFRIS (URA) teriiko mu butonde okuggyako ng'ogigguddewo wekka."
  },
  nyn: {
    cost: "Inshuworensi nkye omuri Uganda (nka Hospital Sente) neetandikira ahari UGX 1,000 kuhika ahari UGX 5,000 buri kwezi ahari Mobile Money.",
    why: "Ku otaine inshuworensi, endwara emwe nari omuriro omu dduuka nigubaasa kumaraaho kapito yaawe. Ebihandiiko bya DukaSafe nibikuyamba n'okutunga looni omu SACCO.",
    claim: "Okushaba esente zaawe waagira oburemeezi, sindika orupapura rw'eirwariro ahari Mobile Money omu shaaha 48—esente zija aha simu yaawe.",
    ura: "DukaSafe neerinda ebihandiiko byaawe omu kyama. Enkola ya EFRIS ya URA neeba eri off kureka waagiigaho iwe wenka."
  }
};

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml"
};

function setSecurityHeaders(res) {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'self'"
  );
}

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function escapeCsvCell(val) {
  const s = String(val ?? "");
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function readJsonBody(req, maxBytes = 32 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        const err = new Error("Payload too large");
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        const err = new Error("Invalid JSON body");
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function checkPin(req, ownerPin) {
  if (!ownerPin) return true;
  const provided = String(req.headers["x-owner-pin"] || "");
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(String(ownerPin), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createApp(options = {}) {
  const dataFile = options.dataFile || path.resolve(__dirname, "../data/ledger.json");
  const ownerPin = options.ownerPin ?? process.env.OWNER_PIN ?? "";
  const rateLimitMax = options.rateLimitMax ?? 120;
  const store = new LedgerStore(dataFile);
  const hits = new Map();

  function isRateLimited(ip) {
    const now = Date.now();
    const entry = hits.get(ip) || { count: 0, resetAt: now + 60_000 };
    if (now > entry.resetAt) {
      entry.count = 0;
      entry.resetAt = now + 60_000;
    }
    entry.count += 1;
    hits.set(ip, entry);
    return entry.count > rateLimitMax;
  }

  return http.createServer(async (req, res) => {
    setSecurityHeaders(res);
    const ip = req.socket?.remoteAddress || "local";
    if (isRateLimited(ip)) {
      return sendJson(res, 429, { error: "Too many requests. Please slow down." });
    }

    const urlObj = new URL(req.url, "http://localhost");
    const pathname = urlObj.pathname;

    try {
      if (req.method === "GET" && pathname === "/api/health") {
        return sendJson(res, 200, {
          ok: true,
          storage: "local-persistent",
          pinProtected: Boolean(ownerPin),
          catalog: CATALOG
        });
      }

      if (req.method === "GET" && pathname === "/api/sales") {
        if (!checkPin(req, ownerPin)) {
          return sendJson(res, 401, { error: "Valid x-owner-pin header required." });
        }
        const sales = await store.listSales();
        return sendJson(res, 200, { source: "local-ledger", sales });
      }

      if (req.method === "GET" && pathname === "/api/sales/export") {
        if (!checkPin(req, ownerPin)) {
          return sendJson(res, 401, { error: "Valid x-owner-pin header required." });
        }
        const dateParam = urlObj.searchParams.get("date");
        if (dateParam !== null && !/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
          return sendJson(res, 400, { error: "Invalid date format. Use YYYY-MM-DD." });
        }
        const sales = await store.listSales();
        const filtered = dateParam
          ? sales.filter((s) => String(s.date || "").startsWith(dateParam))
          : sales;

        const header = [
          "Date",
          "Item",
          "Quantity",
          "Unit Price (UGX)",
          "Total (UGX)",
          "Payment Method",
          "Attendant",
          "Price Override",
          "EFRIS Ready",
          "Language"
        ].join(",");

        const rows = filtered.map((s) =>
          [
            s.date,
            s.item,
            s.quantity,
            s.unitPrice,
            s.total,
            s.paymentMethod,
            s.attendant,
            s.priceOverride ? "Yes" : "No",
            s.efrisReady ? "Yes" : "No",
            s.language
          ]
            .map(escapeCsvCell)
            .join(",")
        );

        const csv = [header, ...rows].join("\n");
        res.writeHead(200, {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": 'attachment; filename="dukasafe_ledger.csv"'
        });
        return res.end(csv);
      }

      if (req.method === "POST" && pathname === "/api/sales") {
        const body = await readJsonBody(req);
        const item = typeof body.item === "string" ? body.item.trim().slice(0, 100) : "";
        const attendant =
          typeof body.attendant === "string" ? body.attendant.trim().slice(0, 60) : "Attendant";
        const quantity = Number(body.quantity);
        const unitPrice = Number(body.unitPrice);
        const paymentMethod = ALLOWED_PAYMENTS.has(body.paymentMethod)
          ? body.paymentMethod
          : "Cash";
        const language = ALLOWED_LANGUAGES.has(body.language) ? body.language : "English";
        const clientTxId =
          typeof body.clientTxId === "string" ? body.clientTxId.trim().slice(0, 64) : "";

        if (
          !item ||
          !Number.isInteger(quantity) ||
          quantity < 1 ||
          quantity > 10000 ||
          !Number.isFinite(unitPrice) ||
          unitPrice < 100 ||
          unitPrice > 100_000_000
        ) {
          return sendJson(res, 400, {
            error: "Valid item, integer quantity (1-10000), and unitPrice (>=100 UGX) are required."
          });
        }

        const catalogMatch = CATALOG.find((c) => c.name === item);
        const priceOverride = catalogMatch ? unitPrice !== catalogMatch.price : false;
        const total = quantity * unitPrice;

        const record = {
          id: `tx-${crypto.randomUUID()}`,
          clientTxId: clientTxId || undefined,
          item,
          quantity,
          unitPrice,
          total,
          paymentMethod,
          attendant: attendant || "Attendant",
          priceOverride,
          efrisReady: Boolean(body.efrisReady),
          language,
          date: new Date().toISOString()
        };

        const { sale, duplicate } = await store.addSale(record);
        return sendJson(res, duplicate ? 200 : 201, {
          source: "local-ledger",
          duplicate,
          sale
        });
      }

      if (req.method === "POST" && pathname === "/api/coach") {
        const body = await readJsonBody(req);
        const q = typeof body.question === "string" ? body.question.toLowerCase().slice(0, 300) : "";
        const lang = typeof body.lang === "string" ? body.lang : "en";
        const kb = COACH_KB[lang] || COACH_KB.en;

        let answer = kb.why;
        if (/\b(cost|price|much|ssente|shs|ugx|beeyi)\b/.test(q)) {
          answer = kb.cost;
        } else if (/\b(claim|pay|funa|shaba)\b/.test(q)) {
          answer = kb.claim;
        } else if (/\b(ura|efris|tax|omusolo)\b/.test(q)) {
          answer = kb.ura;
        }
        return sendJson(res, 200, { answer, lang: COACH_KB[lang] ? lang : "en" });
      }

      if (req.method === "GET") {
        const relPath = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
        const safePath = path.resolve(PUBLIC_DIR, relPath);
        if (!safePath.startsWith(PUBLIC_DIR + path.sep)) {
          return sendJson(res, 403, { error: "Forbidden" });
        }
        try {
          const content = await fs.readFile(safePath);
          const ext = path.extname(safePath);
          res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
          return res.end(content);
        } catch {
          return sendJson(res, 404, { error: "Not found" });
        }
      }

      return sendJson(res, 404, { error: "Endpoint not found" });
    } catch (err) {
      const status = err.statusCode || 500;
      return sendJson(res, status, { error: status === 500 ? "Internal server error" : err.message });
    }
  });
}
