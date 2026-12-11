# Copy-Paste Prompt for Devin

Once you connect this GitHub repository to Devin (`https://devin.ai/`), paste this prompt:

> You are working on the `dukasafe` repository for the TechX Uganda 2026 Hackathon.
> 1. Inspect `server.js`, `public/index.html`, `public/i18n.js`, and `public/app.js`.
> 2. Add a Notion database auto-setup/verification script (`scripts/check_notion.mjs`) that verifies `NOTION_TOKEN` and `NOTION_DATABASE_ID` and prints clear beginner-friendly error messages if any required property (`Item`, `Quantity`, `Unit Price (UGX)`, `Total (UGX)`, `Payment Method`, `Attendant`, `Price Override`, `EFRIS Ready`, `Language`, `Date`) is missing.
> 3. Add a CSV export endpoint (`GET /api/sales/export`) so shop owners can download their daily Notion sales ledger for SACCO loan applications.
> 4. Add basic automated tests for `/api/health`, `/api/sales`, and `/api/coach` (supporting `en`, `lg`, and `nyn`), and ensure `npm start` runs cleanly with zero errors.
