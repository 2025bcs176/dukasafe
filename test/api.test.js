import { test, before, after } from "node:test";
import assert from "node:assert/strict";

// Force demo mode so tests never touch a real Notion workspace.
process.env.NOTION_TOKEN = "";
process.env.NOTION_DATABASE_ID = "";

const { default: app, salesToCsv } = await import("../server.js");

let server;
let baseUrl;

before(async () => {
  server = app.listen(0);
  await new Promise((resolve) => server.once("listening", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(() => new Promise((resolve) => server.close(resolve)));

const postJson = (path, body) =>
  fetch(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });

test("GET /api/health reports demo mode and the catalog", async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.equal(data.notionConfigured, false);
  assert.ok(Array.isArray(data.catalog) && data.catalog.length > 0);
  for (const item of data.catalog) {
    assert.equal(typeof item.name, "string");
    assert.equal(typeof item.price, "number");
  }
});

test("GET /api/sales returns demo sales", async () => {
  const res = await fetch(`${baseUrl}/api/sales`);
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.source, "demo");
  assert.ok(data.sales.length >= 2);
  assert.ok(data.sales.every((s) => typeof s.item === "string" && typeof s.total === "number"));
});

test("POST /api/sales records a catalog-price sale without an override", async () => {
  const res = await postJson("/api/sales", {
    item: "Tororo Cement 50kg",
    quantity: 3,
    unitPrice: 32500,
    paymentMethod: "MTN MoMo",
    attendant: "Test Attendant"
  });
  assert.equal(res.status, 201);
  const { source, sale } = await res.json();
  assert.equal(source, "demo");
  assert.equal(sale.total, 97500);
  assert.equal(sale.priceOverride, false);

  const list = await (await fetch(`${baseUrl}/api/sales`)).json();
  assert.equal(list.sales[0].id, sale.id);
});

test("POST /api/sales flags a price override", async () => {
  const res = await postJson("/api/sales", { item: "Heavy Duty Padlock", quantity: 1, unitPrice: 15000 });
  assert.equal(res.status, 201);
  const { sale } = await res.json();
  assert.equal(sale.priceOverride, true);
});

test("POST /api/sales rejects invalid input", async () => {
  for (const body of [{}, { item: "Heavy Duty Padlock" }, { item: "Heavy Duty Padlock", unitPrice: 18000, quantity: 0 }]) {
    const res = await postJson("/api/sales", body);
    assert.equal(res.status, 400);
    assert.ok((await res.json()).error);
  }
});

test("GET /api/sales/export downloads today's ledger as CSV", async () => {
  await postJson("/api/sales", { item: "PVC Pipe 4-inch", quantity: 2, unitPrice: 24000, attendant: "CSV Tester" });
  const res = await fetch(`${baseUrl}/api/sales/export`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type"), /^text\/csv/);
  assert.match(res.headers.get("content-disposition"), /attachment; filename="dukasafe-sales-\d{4}-\d{2}-\d{2}\.csv"/);
  const body = (await res.text()).replace(/^\uFEFF/, "");
  const lines = body.trim().split("\r\n");
  assert.equal(
    lines[0],
    "Date,Item,Quantity,Unit Price (UGX),Total (UGX),Payment Method,Attendant,Price Override,EFRIS Ready,Language"
  );
  assert.ok(lines.some((l) => l.includes("PVC Pipe 4-inch,2,24000,48000,Cash,CSV Tester,No,No,English")));
});

test("GET /api/sales/export filters by date and validates it", async () => {
  const empty = await fetch(`${baseUrl}/api/sales/export?date=2000-01-01`);
  assert.equal(empty.status, 200);
  assert.equal((await empty.text()).replace(/^\uFEFF/, "").trim().split("\r\n").length, 1);

  for (const bad of ["yesterday", "2026-02-30", "2026-1-5", "", "2026-12-11&date=2026-12-10"]) {
    const res = await fetch(`${baseUrl}/api/sales/export?date=${bad}`);
    assert.equal(res.status, 400, bad);
  }
});

test("salesToCsv escapes commas, quotes and formula-like text", () => {
  const csv = salesToCsv([
    {
      date: "2026-12-11T10:00:00.000Z",
      item: 'Nails, 3" box',
      quantity: 1,
      unitPrice: 5000,
      total: 5000,
      paymentMethod: "Cash",
      attendant: "=HYPERLINK(\"x\")",
      priceOverride: true,
      efrisReady: false,
      language: "Luganda"
    }
  ]);
  const row = csv.split("\r\n")[1];
  assert.equal(row, `2026-12-11 13:00,"Nails, 3"" box",1,5000,5000,Cash,"'=HYPERLINK(""x"")",Yes,No,Luganda`);
});

const COACH_CASES = {
  en: { cost: "How much does it cost?", claim: "How do I claim?", ura: "Does URA see my tax?", why: "Why should I record sales?" },
  lg: { cost: "Insuwalansi egula ssente mmeka?", claim: "Nfuna ntya obuyambi?", ura: "URA eraba?", why: "Lwaki mpandiika?" },
  nyn: { cost: "Neigura shiringi zingahi ugx?", claim: "Ninshaba nta?", ura: "URA neereeba?", why: "Ahabwaki mbiika?" }
};

for (const [lang, questions] of Object.entries(COACH_CASES)) {
  test(`POST /api/coach answers every topic in ${lang}`, async () => {
    const answers = {};
    for (const [topic, question] of Object.entries(questions)) {
      const res = await postJson("/api/coach", { question, lang });
      assert.equal(res.status, 200);
      const { answer } = await res.json();
      assert.equal(typeof answer, "string");
      assert.ok(answer.length > 20);
      answers[topic] = answer;
    }
    assert.equal(new Set(Object.values(answers)).size, 4, "each topic should get a distinct answer");
    assert.match(answers.cost, /UGX 1,000/);
    assert.match(answers.ura, /EFRIS/);
  });
}

test("POST /api/coach gives language-specific answers and falls back to English", async () => {
  const ask = async (lang) => (await (await postJson("/api/coach", { question: "cost", lang })).json()).answer;
  const [en, lg, nyn, unknown] = await Promise.all([ask("en"), ask("lg"), ask("nyn"), ask("fr")]);
  assert.equal(new Set([en, lg, nyn]).size, 3);
  assert.equal(unknown, en);
  assert.match(lg, /buli mwezi/);
  assert.match(nyn, /buri kwezi/);
});

test("POST /api/coach does not mistake 'insurance' for URA", async () => {
  const res = await postJson("/api/coach", { question: "Why is insurance important?", lang: "en" });
  const { answer } = await res.json();
  assert.doesNotMatch(answer, /EFRIS/);
});

test("POST /api/coach handles a missing or non-string question", async () => {
  for (const body of [{}, { question: 123, lang: "lg" }]) {
    const res = await postJson("/api/coach", body);
    assert.equal(res.status, 200);
    assert.equal(typeof (await res.json()).answer, "string");
  }
});
