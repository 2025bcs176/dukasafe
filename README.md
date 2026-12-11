# DukaSafe — Offline-Resilient Shop Ledger & Credit Readiness

DukaSafe is an offline-first sales ledger, price-override monitor, and trilingual (**English, Luganda, Runyankole**) microinsurance guide built for attendant-run retail and hardware shops in Uganda.

## Architecture

```mermaid
flowchart LR
  A["Attendant Browser UI (public/app.js)"] -->|"1. Save Sale (8s timeout)"| B{"Backend Reachable?"}
  B -->|"Yes"| C["Node.js API (src/app.js)"]
  B -->|"No / Offline"| D["localStorage Outbox (dukasafe_outbox_v1)"]
  D -->|"Auto-Flush on Reconnect (clientTxId)"| C
  C -->|"Atomic Write + Dedup"| E["Persistent Ledger (data/ledger.json)"]
  C -->|"CSV Export"| F["SACCO Loan Application CSV"]
```

## Non-Functional & Security Controls

* **Offline Resilience:** Sales submitted while offline queue in `localStorage` (`dukasafe_outbox_v1`) and auto-sync with idempotent `clientTxId` keys when connectivity returns.
* **Atomic Persistence:** Writes go to a temporary file and rename atomically (`data/ledger.json`) to prevent corruption.
* **XSS & Injection Protection:** Frontend renders all records via `textContent` (zero `innerHTML` with user input); CSV export escapes formula-injection prefixes (`=`, `+`, `-`, `@`).
* **HTTP Hardening:** Enforces `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, 32 KB body caps, per-IP rate limiting, and optional `OWNER_PIN` protection.

## Quick Start

```bash
cp .env.example .env
npm test
npm start
```

Open `http://localhost:3000`.

## How to Add or Edit a Screen

1. **Add the HTML Panel (`public/index.html`):** Add a `<button class="tab" data-tab="inventory">` in `<nav class="tabs">` and a matching `<section id="tab-inventory" class="panel">` inside `<main class="container">`.
2. **Add Translations (`public/i18n.js`):** Add `tab_inventory` and screen labels under `en`, `lg`, and `nyn`.
3. **Wire Screen Logic (`public/app.js`):** Tab switching is automatic via `data-tab`; add your data loader inside the `tab.addEventListener("click", ...)` handler.
