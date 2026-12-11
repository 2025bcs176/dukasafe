# DukaSafe

**Offline-Resilient Attendant Ledger, Credit-Readiness & Multilingual Microinsurance Companion for Ugandan Shops**

Built for **TechX Uganda 2026** (using **Devin** + **Notion API**) and aligned with the **MUST CITT** commercialization framework.

---

## 1. The Problem

1. **Attendant Pilferage & Unrecorded Cash in Fixed-Price Shops:** Owners of hardware stores, auto-spare shops, pharmacies, and mini-marts in Uganda frequently leave day-to-day operations to attendants. Without real-time tracking, owners lose stock and cash to unrecorded sales and unauthorized price changes.
2. **Zero Formal Records = Expensive Credit & 96%+ Uninsured MSMEs:** Over 96% of Ugandan MSMEs operate without microinsurance, and low financial/insurance literacy keeps shop owners skeptical of digital policies.
3. **URA EFRIS Resistance:** Informal and semi-formal traders resist mandatory tax-reporting hardware (UGX 1.1M EFD machines) out of fear of immediate tax surveillance.

## 2. The Solution: DukaSafe

DukaSafe puts the **shop owner's protection first**, using **Notion** as a cloud-synced, structured ledger:

- **Attendant Quick-Sale & Price-Override Alerts:** Attendants log fixed-price sales (Cash or Mobile Money) in seconds. Any manual price override is automatically flagged in Notion for the owner.
- **Trilingual Accessibility (`English` | `Luganda` | `Runyankole`):** Full UI translation toggle + **DukaCoach**, a multilingual Q&A assistant that explains microinsurance, claims, and credit-building in plain local language.
- **Loan & Microinsurance Readiness Score:** Converts 30-day sales consistency into a simple readiness score that unlocks SACCO/bank working capital and low-cost microinsurance tiers (modeled on real Ugandan mobile-money pricing: UGX 1,000–5,000/month).
- **Optional URA EFRIS Mode (OFF by Default):** Traders keep 100% private records by default. VAT/EFRIS-registered hardware and wholesale shops can toggle EFRIS formatting **ON** as a low-cost, phone-based alternative to UGX 1.1M EFD devices.

## 3. Tech Stack

- **Backend:** Node.js (v18+), Express.js, Official `@notionhq/client` SDK
- **Frontend:** Vanilla HTML5, CSS3, ES6 JavaScript (zero build step, fast on low-end Android phones)
- **Database / Workspace:** Notion API (`POST /v1/pages`, `POST /v1/databases/{id}/query` with automatic `429` rate-limit retry)
- **AI Engineering:** Built and extensible via Devin

## 4. Notion Database Schema (`Sales & Stock Ledger`)

Create a **Full-Page Database** in your personal Notion workspace with these exact property names and types:

| Property Name | Notion Property Type | Notes |
| :--- | :--- | :--- |
| `Item` | **Title** | Product name (e.g., `Tororo Cement 50kg`) |
| `Quantity` | **Number** | Units sold |
| `Unit Price (UGX)` | **Number** | Actual price charged per unit |
| `Total (UGX)` | **Number** | `Quantity * Unit Price` |
| `Payment Method` | **Select** | Options: `Cash`, `MTN MoMo`, `Airtel Money` |
| `Attendant` | **Rich text** | Attendant name or ID |
| `Price Override` | **Checkbox** | Checked automatically if price differs from catalog |
| `EFRIS Ready` | **Checkbox** | Checked only if shop enabled Optional EFRIS Mode |
| `Language` | **Select** | Options: `English`, `Luganda`, `Runyankole` |
| `Date` | **Date** | ISO timestamp of sale |

## 5. Step-by-Step Setup (Beginner Guide)

### Step 1: Create Your Notion Internal Connection
1. Open `https://www.notion.so/profile/integrations` in a **desktop browser** (or Chrome Desktop Mode on phone).
2. Click **New integration** -> select **Internal** -> name it `DukaSafe` -> copy your **Internal Integration Secret** (`secret_...` or `ntn_...`).
3. Open your `Sales & Stock Ledger` database in Notion -> click `...` (top right) -> **Connections** -> **Connect to** -> select `DukaSafe`.
4. Copy the **Database ID** from the Notion URL (`https://www.notion.so/<workspace>/<DATABASE_ID>?v=...`).

### Step 2: Run Locally
```bash
git clone <your-github-repo-url>
cd dukasafe
npm install
cp .env.example .env
# Edit .env and paste NOTION_TOKEN and NOTION_DATABASE_ID
npm start
```
Open `http://localhost:3000` in your browser. *(Note: Even before you add `.env` keys, DukaSafe runs in **Demo Mode** so your pitch demo never crashes!)*

### Step 3: Verify Your Notion Database
```bash
npm run check:notion          # checks your .env keys and every required property
npm run check:notion -- --fix # also creates missing properties / renames look-alikes for you
```
The checker explains in plain language what is wrong (bad secret, database not shared with your integration, missing or mistyped property) and how to fix it.

### Step 4: Run the Tests
```bash
npm test
```
Tests run in Demo Mode and never touch your Notion workspace.

### Export Sales for a SACCO Loan Application
Open the **Owner & Credit** tab and tap **Download Today's Ledger (CSV)**, or call the API directly:
```bash
curl -OJ http://localhost:3000/api/sales/export                  # today (Uganda time)
curl -OJ "http://localhost:3000/api/sales/export?date=2026-12-11" # a specific day
```
The CSV opens in Excel / Google Sheets with columns `Date, Item, Quantity, Unit Price (UGX), Total (UGX), Payment Method, Attendant, Price Override, EFRIS Ready, Language` (dates in Uganda time, EAT).

## 6. Business Model & CITT Alignment

- **Beachhead Market:** Attendant-run fixed-price shops (hardware stores, auto-spares, pharmacies, mini-marts).
- **Revenue Streams:**
  1. Shop Owner SaaS / Cloud Sync (UGX 10,000–20,000/month for multi-attendant anti-theft alerts).
  2. Microinsurance Distribution Commission (partnering with licensed insurers/aggregators on UGX 1,000–5,000/month hospital/stock protection plans).
  3. B2B Credit-Scoring API for SACCOs & MFIs.

## 7. Team

- **[Team Member 1 — Role, e.g., Lead Developer / MUST BSc CS/SE]** (`[Email]`)
- **[Team Member 2 — Role]** (`[Email]`)
- **[Team Member 3 — Role]** (`[Email]`)

## License

MIT License
