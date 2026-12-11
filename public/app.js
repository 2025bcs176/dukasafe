let currentLang = "en";
let catalog = [];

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

async function init() {
  const res = await fetch("/api/health");
  const data = await res.json();
  catalog = data.catalog || [];

  const badge = document.getElementById("modeBadge");
  if (data.notionConfigured) {
    badge.textContent = "Notion Live";
    badge.classList.add("live");
  }

  const select = document.getElementById("itemSelect");
  select.innerHTML = catalog
    .map((c) => `<option value="${c.name}" data-price="${c.price}">${c.name} — UGX ${c.price.toLocaleString()}</option>`)
    .join("");

  const updateDefaultPrice = () => {
    const opt = select.selectedOptions[0];
    if (opt) document.getElementById("priceInput").value = opt.dataset.price;
  };
  select.addEventListener("change", updateDefaultPrice);
  updateDefaultPrice();
  loadSales();
}

async function loadSales() {
  const res = await fetch("/api/sales");
  const data = await res.json();
  const sales = data.sales || [];

  const totalUgx = sales.reduce((sum, s) => sum + (s.total || 0), 0);
  const overrides = sales.filter((s) => s.priceOverride).length;
  const score = Math.min(100, Math.round(40 + sales.length * 12 - overrides * 8));

  document.getElementById("kpiTotal").textContent = totalUgx.toLocaleString();
  document.getElementById("kpiAlerts").textContent = overrides;
  document.getElementById("kpiScore").textContent = `${Math.max(10, score)}/100`;

  const list = document.getElementById("salesList");
  list.innerHTML = sales
    .map(
      (s) => `
      <div class="sale-item">
        <div>
          <strong>${s.item}</strong> x${s.quantity}
          <div style="font-size:0.8rem;color:#4a6355;">${s.attendant} • ${s.paymentMethod}</div>
        </div>
        <div style="text-align:right;">
          <strong>UGX ${(s.total || 0).toLocaleString()}</strong>
          ${s.priceOverride ? '<div><span class="tag-warn">Price Override</span></div>' : ""}
        </div>
      </div>`
    )
    .join("");
}

document.getElementById("saleForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const statusEl = document.getElementById("saleStatus");
  statusEl.textContent = "Saving...";

  const payload = {
    item: document.getElementById("itemSelect").value,
    quantity: Number(document.getElementById("qtyInput").value),
    unitPrice: Number(document.getElementById("priceInput").value),
    paymentMethod: document.getElementById("paymentSelect").value,
    attendant: document.getElementById("attendantInput").value,
    efrisReady: document.getElementById("efrisToggle").checked,
    language: currentLang === "lg" ? "Luganda" : currentLang === "nyn" ? "Runyankole" : "English"
  };

  const res = await fetch("/api/sales", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (res.ok) {
    statusEl.textContent = `Saved (${data.source}): UGX ${data.sale.total.toLocaleString()}${data.sale.priceOverride ? " [Override Flagged]" : ""}`;
    loadSales();
  } else {
    statusEl.textContent = `Error: ${data.error}`;
  }
});

async function askCoach(question) {
  const res = await fetch("/api/coach", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, lang: currentLang })
  });
  const data = await res.json();
  document.getElementById("coachReply").textContent = data.answer;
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
