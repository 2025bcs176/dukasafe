let currentLang = "en";
let catalog = [
  { id: "cement", name: "Tororo Cement 50kg", price: 32500 },
  { id: "iron_sheet", name: "Roofing Iron Sheet (3m)", price: 38000 },
  { id: "padlock", name: "Heavy Duty Padlock", price: 18000 },
  { id: "pvc_pipe", name: "PVC Pipe 4-inch", price: 24000 },
  { id: "paint", name: "Sadolin Weatherguard 4L", price: 85000 }
];

const OUTBOX_KEY = "dukasafe_outbox_v1";
const CACHE_KEY = "dukasafe_sales_cache_v1";

function readStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function setConnectionBadge(online, pendingCount) {
  const badge = document.getElementById("modeBadge");
  if (online) {
    badge.textContent = pendingCount > 0 ? `Syncing (${pendingCount} queued)` : "Online • Local Ledger";
    badge.classList.add("live");
  } else {
    badge.textContent = `Offline (${pendingCount} queued)`;
    badge.classList.remove("live");
  }
}

function applyLanguage(lang) {
  currentLang = lang;
  const dict = window.I18N[lang] || window.I18N.en;
  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (dict[key]) el.textContent = dict[key];
  });
  document.querySelectorAll(".lang-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.lang === lang);
  });
}

document.querySelectorAll(".lang-btn").forEach((btn) => {
  btn.addEventListener("click", () => applyLanguage(btn.dataset.lang));
});

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".panel").forEach((p) => p.classList.remove("active"));
    tab.classList.add("active");
    document.getElementById(`tab-${tab.dataset.tab}`).classList.add("active");
    if (tab.dataset.tab === "owner") loadSales();
  });
});

function populateCatalog() {
  const select = document.getElementById("itemSelect");
  select.innerHTML = "";
  for (const c of catalog) {
    const opt = document.createElement("option");
    opt.value = c.name;
    opt.dataset.price = String(c.price);
    opt.textContent = `${c.name} — UGX ${c.price.toLocaleString()}`;
    select.appendChild(opt);
  }
  const updateDefaultPrice = () => {
    const opt = select.selectedOptions[0];
    if (opt) document.getElementById("priceInput").value = opt.dataset.price;
  };
  select.addEventListener("change", updateDefaultPrice);
  updateDefaultPrice();
}

function renderSales(sales) {
  const totalUgx = sales.reduce((sum, s) => sum + (Number(s.total) || 0), 0);
  const overrides = sales.filter((s) => s.priceOverride).length;
  const score = Math.min(100, Math.round(40 + sales.length * 12 - overrides * 8));

  document.getElementById("kpiTotal").textContent = totalUgx.toLocaleString();
  document.getElementById("kpiAlerts").textContent = String(overrides);
  document.getElementById("kpiScore").textContent = `${Math.max(10, score)}/100`;

  const list = document.getElementById("salesList");
  list.innerHTML = "";

  for (const s of sales) {
    const row = document.createElement("div");
    row.className = "sale-item";

    const left = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = s.item;
    const qtyText = document.createTextNode(` x${s.quantity}`);
    const meta = document.createElement("div");
    meta.style.fontSize = "0.8rem";
    meta.style.color = "#4a6355";
    meta.textContent = `${s.attendant} • ${s.paymentMethod}${s.pendingSync ? " • Pending Sync" : ""}`;
    left.append(title, qtyText, meta);

    const right = document.createElement("div");
    right.style.textAlign = "right";
    const amount = document.createElement("strong");
    amount.textContent = `UGX ${(Number(s.total) || 0).toLocaleString()}`;
    right.appendChild(amount);

    if (s.priceOverride) {
      const wrap = document.createElement("div");
      const tag = document.createElement("span");
      tag.className = "tag-warn";
      tag.textContent = "Price Override";
      wrap.appendChild(tag);
      right.appendChild(wrap);
    }

    row.append(left, right);
    list.appendChild(row);
  }
}

async function flushOutbox() {
  const outbox = readStorage(OUTBOX_KEY, []);
  if (outbox.length === 0) {
    setConnectionBadge(true, 0);
    return;
  }

  const remaining = [];
  for (let i = 0; i < outbox.length; i++) {
    try {
      const res = await fetchWithTimeout("/api/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(outbox[i])
      });
      if (!res.ok && res.status >= 500) {
        remaining.push(...outbox.slice(i));
        break;
      }
    } catch {
      remaining.push(...outbox.slice(i));
      break;
    }
  }

  writeStorage(OUTBOX_KEY, remaining);
  setConnectionBadge(remaining.length === 0, remaining.length);
}

async function loadSales() {
  await flushOutbox();
  const outbox = readStorage(OUTBOX_KEY, []);
  const pendingRows = outbox.map((p) => ({
    ...p,
    total: p.quantity * p.unitPrice,
    priceOverride: false,
    pendingSync: true
  }));

  try {
    const res = await fetchWithTimeout("/api/sales");
    if (!res.ok) throw new Error("Failed to load sales");
    const data = await res.json();
    const serverSales = data.sales || [];
    writeStorage(CACHE_KEY, serverSales);
    setConnectionBadge(true, outbox.length);
    renderSales([...pendingRows, ...serverSales]);
  } catch {
    const cached = readStorage(CACHE_KEY, []);
    setConnectionBadge(false, outbox.length);
    renderSales([...pendingRows, ...cached]);
  }
}

async function init() {
  populateCatalog();
  try {
    const res = await fetchWithTimeout("/api/health");
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.catalog) && data.catalog.length > 0) {
        catalog = data.catalog;
        populateCatalog();
      }
      setConnectionBadge(true, readStorage(OUTBOX_KEY, []).length);
    }
  } catch {
    setConnectionBadge(false, readStorage(OUTBOX_KEY, []).length);
  }
  await loadSales();
  setInterval(flushOutbox, 15000);
}

window.addEventListener("online", () => {
  loadSales();
});

document.getElementById("saleForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const statusEl = document.getElementById("saleStatus");
  statusEl.textContent = "Saving...";

  const payload = {
    clientTxId: `tx-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    item: document.getElementById("itemSelect").value,
    quantity: Number(document.getElementById("qtyInput").value),
    unitPrice: Number(document.getElementById("priceInput").value),
    paymentMethod: document.getElementById("paymentSelect").value,
    attendant: document.getElementById("attendantInput").value,
    efrisReady: document.getElementById("efrisToggle").checked,
    language: currentLang === "lg" ? "Luganda" : currentLang === "nyn" ? "Runyankole" : "English"
  };

  try {
    const res = await fetchWithTimeout("/api/sales", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (res.ok) {
      statusEl.textContent = `Saved: UGX ${data.sale.total.toLocaleString()}${data.sale.priceOverride ? " [Override Flagged]" : ""}`;
      loadSales();
    } else {
      statusEl.textContent = `Error: ${data.error}`;
    }
  } catch {
    const outbox = readStorage(OUTBOX_KEY, []);
    outbox.unshift(payload);
    writeStorage(OUTBOX_KEY, outbox);
    setConnectionBadge(false, outbox.length);
    statusEl.textContent = `Saved offline (queued for sync): UGX ${(payload.quantity * payload.unitPrice).toLocaleString()}`;
    loadSales();
  }
});

async function askCoach(question) {
  const replyEl = document.getElementById("coachReply");
  try {
    const res = await fetchWithTimeout("/api/coach", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question, lang: currentLang })
    });
    const data = await res.json();
    replyEl.textContent = data.answer;
  } catch {
    replyEl.textContent = "Offline: DukaSafe keeps your sales private by default and queues records locally until your connection returns.";
  }
}

document.querySelectorAll(".chip").forEach((chip) => {
  chip.addEventListener("click", () => askCoach(chip.dataset.q));
});

document.getElementById("coachForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const input = document.getElementById("coachInput");
  if (!input.value.trim()) return;
  askCoach(input.value);
  input.value = "";
});

init();
