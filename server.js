import express from "express";
import dotenv from "dotenv";
import { Client } from "@notionhq/client";
import path from "path";
import { fileURLToPath } from "url";
import { extractDatabaseId } from "./scripts/check_notion.mjs";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const NOTION_TOKEN = process.env.NOTION_TOKEN || "";
const RAW_NOTION_DATABASE_ID = (process.env.NOTION_DATABASE_ID || "").trim();
// Accept a pasted database URL or dashed ID, same as `npm run check:notion`.
const NOTION_DATABASE_ID = extractDatabaseId(RAW_NOTION_DATABASE_ID) || RAW_NOTION_DATABASE_ID;
const notionConfigured =
  Boolean(NOTION_TOKEN) &&
  Boolean(NOTION_DATABASE_ID) &&
  !NOTION_TOKEN.includes("your_internal_integration");

const notion = notionConfigured ? new Client({ auth: NOTION_TOKEN }) : null;

const CATALOG = [
  { id: "cement", name: "Tororo Cement 50kg", price: 32500 },
  { id: "iron_sheet", name: "Roofing Iron Sheet (3m)", price: 38000 },
  { id: "padlock", name: "Heavy Duty Padlock", price: 18000 },
  { id: "pvc_pipe", name: "PVC Pipe 4-inch", price: 24000 },
  { id: "paint", name: "Sadolin Weatherguard 4L", price: 85000 }
];

const demoSales = [
  {
    id: "demo-1",
    item: "Tororo Cement 50kg",
    quantity: 4,
    unitPrice: 32500,
    total: 130000,
    paymentMethod: "MTN MoMo",
    attendant: "Sarah K.",
    priceOverride: false,
    efrisReady: false,
    language: "Luganda",
    date: new Date(Date.now() - 3600 * 1000 * 3).toISOString()
  },
  {
    id: "demo-2",
    item: "Heavy Duty Padlock",
    quantity: 2,
    unitPrice: 15000,
    total: 30000,
    paymentMethod: "Cash",
    attendant: "Sarah K.",
    priceOverride: true,
    efrisReady: false,
    language: "English",
    date: new Date(Date.now() - 3600 * 1000 * 1).toISOString()
  }
];

async function withRetry(fn, retries = 3) {
  for (let i = 0; i < retries; i++) {
    try {
      return await fn();
    } catch (err) {
      if (err?.status === 429 && i < retries - 1) {
        const waitMs = (Number(err.headers?.["retry-after"]) || 1) * 1000;
        await new Promise((r) => setTimeout(r, waitMs));
        continue;
      }
      throw err;
    }
  }
}

function pageToSale(page) {
  const p = page.properties;
  return {
    id: page.id,
    item: p["Item"]?.title?.[0]?.plain_text || "Unknown Item",
    quantity: p["Quantity"]?.number ?? 0,
    unitPrice: p["Unit Price (UGX)"]?.number ?? 0,
    total: p["Total (UGX)"]?.number ?? 0,
    paymentMethod: p["Payment Method"]?.select?.name || "Cash",
    attendant: p["Attendant"]?.rich_text?.[0]?.plain_text || "Attendant",
    priceOverride: Boolean(p["Price Override"]?.checkbox),
    efrisReady: Boolean(p["EFRIS Ready"]?.checkbox),
    language: p["Language"]?.select?.name || "English",
    date: p["Date"]?.date?.start || page.created_time
  };
}

// Uganda (EAT) is UTC+3 all year round, with no daylight saving.
const UGANDA_UTC_OFFSET = "+03:00";
const UGANDA_OFFSET_MS = 3 * 3600 * 1000;

function todayInUganda() {
  return new Date(Date.now() + UGANDA_OFFSET_MS).toISOString().slice(0, 10);
}

function isValidDay(day) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const d = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === day;
}

function ugandaDayRange(day) {
  const start = new Date(`${day}T00:00:00${UGANDA_UTC_OFFSET}`);
  const end = new Date(start.getTime() + 24 * 3600 * 1000);
  return { start, end };
}

async function fetchNotionSalesBetween(start, end) {
  const sales = [];
  let cursor;
  do {
    const response = await withRetry(() =>
      notion.databases.query({
        database_id: NOTION_DATABASE_ID,
        filter: {
          and: [
            { property: "Date", date: { on_or_after: start.toISOString() } },
            { property: "Date", date: { before: end.toISOString() } }
          ]
        },
        sorts: [{ property: "Date", direction: "ascending" }],
        page_size: 100,
        start_cursor: cursor
      })
    );
    sales.push(...response.results.map(pageToSale));
    cursor = response.has_more ? response.next_cursor : undefined;
  } while (cursor);
  return sales;
}

function formatUgandaDateTime(value) {
  const t = new Date(value).getTime();
  if (Number.isNaN(t)) return value;
  return new Date(t + UGANDA_OFFSET_MS).toISOString().slice(0, 16).replace("T", " ");
}

const CSV_COLUMNS = [
  ["Date", (s) => formatUgandaDateTime(s.date)],
  ["Item", (s) => s.item],
  ["Quantity", (s) => s.quantity],
  ["Unit Price (UGX)", (s) => s.unitPrice],
  ["Total (UGX)", (s) => s.total],
  ["Payment Method", (s) => s.paymentMethod],
  ["Attendant", (s) => s.attendant],
  ["Price Override", (s) => (s.priceOverride ? "Yes" : "No")],
  ["EFRIS Ready", (s) => (s.efrisReady ? "Yes" : "No")],
  ["Language", (s) => s.language]
];

function csvCell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  // Stop spreadsheet apps from running text cells as formulas (CSV injection).
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export function salesToCsv(sales) {
  const header = CSV_COLUMNS.map(([name]) => csvCell(name)).join(",");
  const rows = sales.map((sale) => CSV_COLUMNS.map(([, get]) => csvCell(get(sale))).join(","));
  return [header, ...rows].join("\r\n") + "\r\n";
}

app.get("/api/health", (req, res) => {
  res.json({ ok: true, notionConfigured, catalog: CATALOG });
});

app.get("/api/sales", async (req, res) => {
  if (!notionConfigured) {
    return res.json({ source: "demo", sales: demoSales });
  }
  try {
    const response = await withRetry(() =>
      notion.databases.query({
        database_id: NOTION_DATABASE_ID,
        sorts: [{ property: "Date", direction: "descending" }],
        page_size: 25
      })
    );
    const sales = response.results.map(pageToSale);
    res.json({ source: "notion", sales });
  } catch (err) {
    console.error("Notion query error, falling back to demo:", err.message);
    res.json({ source: "demo-fallback", error: err.message, sales: demoSales });
  }
});

app.get("/api/sales/export", async (req, res) => {
  const day = req.query.date === undefined ? todayInUganda() : req.query.date;
  if (typeof day !== "string" || !isValidDay(day)) {
    return res.status(400).json({ error: "date must be a real calendar day in YYYY-MM-DD format, e.g. 2026-12-11." });
  }
  const { start, end } = ugandaDayRange(day);

  let sales;
  let source;
  if (!notionConfigured) {
    source = "demo";
    sales = demoSales
      .filter((s) => {
        const t = new Date(s.date).getTime();
        return t >= start.getTime() && t < end.getTime();
      })
      .sort((a, b) => new Date(a.date) - new Date(b.date));
  } else {
    try {
      source = "notion";
      sales = await fetchNotionSalesBetween(start, end);
    } catch (err) {
      console.error("Notion export error:", err.message);
      return res.status(502).json({ error: `Could not read the Notion ledger: ${err.message}` });
    }
  }

  res.set({
    "Content-Type": "text/csv; charset=utf-8",
    "Content-Disposition": `attachment; filename="dukasafe-sales-${day}.csv"`,
    "X-DukaSafe-Source": source
  });
  // Leading BOM so Excel opens the UTF-8 file with the right encoding.
  res.send("\uFEFF" + salesToCsv(sales));
});

app.post("/api/sales", async (req, res) => {
  const {
    item,
    quantity = 1,
    unitPrice,
    paymentMethod = "Cash",
    attendant = "Attendant",
    efrisReady = false,
    language = "English"
  } = req.body || {};

  if (!item || !unitPrice || quantity <= 0) {
    return res.status(400).json({ error: "Item, positive quantity, and unitPrice are required." });
  }

  const catalogMatch = CATALOG.find((c) => c.name === item);
  const priceOverride = catalogMatch ? Number(unitPrice) !== catalogMatch.price : false;
  const total = Number(quantity) * Number(unitPrice);
  const nowIso = new Date().toISOString();

  const record = {
    id: `local-${Date.now()}`,
    item,
    quantity: Number(quantity),
    unitPrice: Number(unitPrice),
    total,
    paymentMethod,
    attendant,
    priceOverride,
    efrisReady: Boolean(efrisReady),
    language,
    date: nowIso
  };

  if (!notionConfigured) {
    demoSales.unshift(record);
    return res.status(201).json({ source: "demo", sale: record });
  }

  try {
    const created = await withRetry(() =>
      notion.pages.create({
        parent: { database_id: NOTION_DATABASE_ID },
        properties: {
          "Item": { title: [{ text: { content: item } }] },
          "Quantity": { number: Number(quantity) },
          "Unit Price (UGX)": { number: Number(unitPrice) },
          "Total (UGX)": { number: total },
          "Payment Method": { select: { name: paymentMethod } },
          "Attendant": { rich_text: [{ text: { content: attendant } }] },
          "Price Override": { checkbox: priceOverride },
          "EFRIS Ready": { checkbox: Boolean(efrisReady) },
          "Language": { select: { name: language } },
          "Date": { date: { start: nowIso } }
        }
      })
    );
    record.id = created.id;
    res.status(201).json({ source: "notion", sale: record });
  } catch (err) {
    console.error("Notion create error:", err.message);
    res.status(502).json({ error: err.message });
  }
});

const COACH_KB = {
  en: {
    cost: "Microinsurance in Uganda (like Hospital Sente) starts at UGX 1,000 to UGX 5,000 per month via Mobile Money—less than one cup of tea per day.",
    why: "Without insurance, one hospital stay or shop fire wipes out your working capital. Consistent DukaSafe sales logs also prove your cashflow to SACCOs for cheaper loans.",
    claim: "To claim, submit your hospital discharge form or photo proof via mobile money/WhatsApp within 48 hours—payouts go directly to your Mobile Money wallet.",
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

app.post("/api/coach", (req, res) => {
  const { question = "", lang = "en" } = req.body || {};
  const q = String(question).toLowerCase();
  const kb = COACH_KB[lang] || COACH_KB.en;

  let answer = kb.why;
  if (q.includes("cost") || q.includes("price") || q.includes("much") || q.includes("ssente") || q.includes("shs") || q.includes("ugx") || q.includes("beeyi")) {
    answer = kb.cost;
  } else if (q.includes("claim") || q.includes("pay") || q.includes("funa") || q.includes("shaba")) {
    answer = kb.claim;
  } else if (/\bura\b/.test(q) || q.includes("efris") || q.includes("tax") || q.includes("omusolo")) {
    answer = kb.ura;
  }
  res.json({ answer });
});

export default app;

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  app.listen(PORT, () => {
    console.log(`DukaSafe running at http://localhost:${PORT} (Notion: ${notionConfigured ? "LIVE" : "DEMO MODE"})`);
  });
}
