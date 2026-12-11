import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createApp } from "../src/app.js";

async function startTestServer(extraOpts = {}) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "dukasafe-test-"));
  const dataFile = path.join(tmpDir, "ledger.json");
  const server = createApp({ dataFile, rateLimitMax: 500, ...extraOpts });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    dataFile,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  };
}

test("GET /api/health returns ok, catalog, and security headers", async () => {
  const srv = await startTestServer();
  try {
    const res = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("x-content-type-options"), "nosniff");
    assert.equal(res.headers.get("x-frame-options"), "DENY");
    const body = await res.json();
    assert.equal(body.ok, true);
    assert.ok(Array.isArray(body.catalog) && body.catalog.length >= 5);
  } finally {
    await srv.close();
  }
});

test("POST /api/sales persists, flags price override, and deduplicates clientTxId", async () => {
  const srv = await startTestServer();
  try {
    const payload = {
      clientTxId: "tx-unique-1",
      item: "Tororo Cement 50kg",
      quantity: 2,
      unitPrice: 30000,
      paymentMethod: "MTN MoMo",
      attendant: "Sarah K.",
      language: "Luganda"
    };
    const r1 = await fetch(`${srv.baseUrl}/api/sales`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    assert.equal(r1.status, 201);
    const d1 = await r1.json();
    assert.equal(d1.sale.total, 60000);
    assert.equal(d1.sale.priceOverride, true);

    const r2 = await fetch(`${srv.baseUrl}/api/sales`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    assert.equal(r2.status, 200);
    const d2 = await r2.json();
    assert.equal(d2.duplicate, true);
    assert.equal(d2.sale.id, d1.sale.id);
  } finally {
    await srv.close();
  }
});

test("POST /api/sales rejects invalid quantity or negative price", async () => {
  const srv = await startTestServer();
  try {
    const res = await fetch(`${srv.baseUrl}/api/sales`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ item: "Tororo Cement 50kg", quantity: -2, unitPrice: 50 })
    });
    assert.equal(res.status, 400);
  } finally {
    await srv.close();
  }
});

test("GET /api/sales/export returns CSV and neutralizes formula injection", async () => {
  const srv = await startTestServer();
  try {
    await fetch(`${srv.baseUrl}/api/sales`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        item: "Heavy Duty Padlock",
        quantity: 1,
        unitPrice: 18000,
        attendant: "=CMD('calc')"
      })
    });
    const res = await fetch(`${srv.baseUrl}/api/sales/export`);
    assert.equal(res.status, 200);
    const csv = await res.text();
    assert.ok(csv.includes("'=CMD('calc')"));
  } finally {
    await srv.close();
  }
});

test("POST /api/coach supports en/lg/nyn and does not match insurance as ura", async () => {
  const srv = await startTestServer();
  try {
    for (const lang of ["en", "lg", "nyn"]) {
      const res = await fetch(`${srv.baseUrl}/api/coach`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: "Why is insurance important?", lang })
      });
      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.lang, lang);
      assert.ok(!data.answer.toLowerCase().includes("efris"), `Unexpected EFRIS reply for ${lang}`);
    }
  } finally {
    await srv.close();
  }
});

test("OWNER_PIN protects /api/sales when configured and blocks path traversal", async () => {
  const srv = await startTestServer({ ownerPin: "4321" });
  try {
    const unauth = await fetch(`${srv.baseUrl}/api/sales`);
    assert.equal(unauth.status, 401);

    const auth = await fetch(`${srv.baseUrl}/api/sales`, {
      headers: { "x-owner-pin": "4321" }
    });
    assert.equal(auth.status, 200);

    const traversal = await fetch(`${srv.baseUrl}/../package.json`);
    assert.ok(traversal.status === 403 || traversal.status === 404);
  } finally {
    await srv.close();
  }
});

test("Frontend app.js uses offline outbox, timeout, and avoids innerHTML XSS on sales", async () => {
  const appJs = await fs.readFile(path.resolve("public/app.js"), "utf8");
  assert.ok(appJs.includes("dukasafe_outbox_v1"), "Missing localStorage outbox queue");
  assert.ok(appJs.includes("AbortController"), "Missing fetch timeout controller");
  assert.ok(appJs.includes("textContent = s.item"), "Sales rendering must use textContent, not innerHTML");
});
