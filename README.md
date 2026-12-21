# DukaSafe

### Offline-first shop ledger and stock protection for Ugandan businesses

DukaSafe helps shop owners and attendants keep sales, stock, and customer credit records in one place—even when mobile internet is unreliable.

**Flutter · Dart · Drift/SQLite · Supabase · GitHub Pages · MIT License**

## Overview

Built for Ugandan retailers, hardware and electronics shops, and wholesalers, DukaSafe is designed around the realities of daily shop operations: quick sales entry, clear owner/attendant responsibilities, and records that remain available offline.

The Android app is distributed through GitHub Releases. The public GitHub Pages site provides product information, the APK link, privacy policy, and update metadata used by the app.

## Core features

| Feature | Description |
| --- | --- |
| Offline-first sales | Record cash, Mobile Money, and Banja credit sales from the device. |
| Inventory accountability | Track products, stock changes, restocks, and shelf checks. |
| Owner and attendant roles | Separate shop-owner controls from attendant workflows. |
| Customer credit | Keep track of Banja balances and payments. |
| Supplier receipts | Capture receipts for verification and line-item extraction workflows. |
| Mobile Money records | Store transaction IDs and verification details with sales. |
| Shop data isolation | Isolate shared records through Supabase Row Level Security (RLS). |
| Ugandan languages | English, Luganda, Runyankole/Rukiga, Acholi, Ateso, Lugbara, and Kiswahili. |
| Voice sales | Support voice-to-sale entry where available. |
| Shop reports | Export monthly PDFs and six-month bank/SACCO/SBF credit-readiness reports. |
| Android updates | Check the root `version.json` endpoint for release information. |

## System architecture

| Layer | Technology | Purpose |
| --- | --- | --- |
| Mobile app | Flutter (Dart) | Android client and application UI |
| Local storage | Drift with SQLite | Offline records and local persistence |
| Backend | Supabase | PostgreSQL, authentication, RLS, database triggers, and Edge Functions |
| Public website | GitHub Pages | Product page, privacy policy, APK link, and app update metadata |

DukaSafe's backend is Supabase—not FastAPI or Python. Keep authorization enforcement in Supabase RLS and trusted Edge Functions; client-side role checks alone are not access control.

## Repository layout

The GitHub Pages files currently live at the repository root. Keep their paths stable while Pages is configured to publish from the root.

```text
d ukasafe/
├── .github/workflows/       # Website, Flutter, Supabase, and security CI
├── frontend/                # Flutter app (Dart, Drift/SQLite)
│   ├── lib/
│   ├── android/
│   ├── assets/
│   └── test/
├── supabase/                # Backend configuration and implementation
│   ├── migrations/          # PostgreSQL schema, triggers, and RLS policies
│   └── functions/           # Supabase Edge Functions
├── docs/                    # Architecture, pilot operations, and privacy guidance
├── scripts/                 # Build and release helpers
├── index.html               # GitHub Pages product page (keep at root)
├── privacy.html             # Public privacy policy (keep at root)
└── version.json             # Android updater metadata (keep at root)
```

The app/backend paths describe the intended organization. Add and maintain Flutter or Supabase project files there as those components are developed; do not move the Pages files into a subdirectory without deliberately changing the Pages source and app update URLs.

## Getting started

### Requirements for app/backend development

- Flutter SDK (stable) and Android SDK
- Android device or emulator
- Supabase CLI
- Docker or Podman for running Supabase locally
- Git

No backend runtime or database installation is required to edit the static GitHub Pages files.

### Preview the public website

From the repository root:

```bash
python3 -m http.server 8080
```

Open <http://localhost:8080>. The Pages site is static; no backend runtime is needed to preview it.

### Flutter application

When the Flutter project is present under `frontend/`:

```bash
cd frontend
flutter pub get
flutter analyze
flutter test
flutter run
```

Use the configured Android device or emulator. Keep local environment configuration and credentials outside version control.

### Supabase backend

When the Supabase project is configured:

```bash
supabase start
supabase db lint --local --level warning
supabase functions serve
```

Put schema changes in reviewed, ordered migrations under `supabase/migrations/`; keep Edge Functions under `supabase/functions/`. Test RLS for both allowed and denied access, including boundaries between shops and roles.

## GitHub Pages and app updates

Keep these files at the repository root unless the GitHub Pages publishing source is intentionally changed:

- `index.html`
- `privacy.html`
- `version.json`

The app update endpoint is:

<https://2025bcs176.github.io/dukasafe/version.json>

The current update metadata is build `42` (`1.0.42`) and links to the latest Android APK release. Update `version.json` together with the corresponding release, preserve the schema expected by the app, and verify the public endpoint after deployment. The APK download link is also available on the [DukaSafe website](https://2025bcs176.github.io/dukasafe/).

## Offline data and synchronization

The local database is essential to DukaSafe's offline-first workflow. Version Drift schema changes and test migrations. Synchronization should use stable identifiers and idempotent writes so retries do not duplicate sales or stock changes. Define conflict resolution explicitly for sales, restocks, stock adjustments, and credit records; do not silently discard local changes.

## Security and privacy

- Enable and test Supabase RLS on every user-facing table.
- Validate identity, role, shop membership, and input in trusted backend code.
- Never commit service-role keys, database passwords, Android signing keys, or release credentials.
- Minimize personal and customer data in logs, analytics, screenshots, and exports.
- Document data retention, account deletion, lost-device handling, and incident response.
- Review dependency changes and scan for accidentally committed secrets.

The public [privacy policy](privacy.html) describes the app's data practices. Uganda DPPA engineering guidance should be documented for the project; this is not legal advice or a claim of regulatory certification.

## Pilot roadmap

1. **Pre-pilot:** Confirm participating shops, roles, opening stock, support contacts, data practices, and reconciliation procedures.
2. **Closed pilot:** Exercise sales, credit, stock, receipt, and reporting workflows with a small number of shop devices, including offline use and later synchronization.
3. **Controlled rollout:** Resolve pilot issues, verify shop/role isolation, and expand gradually.
4. **Evaluation:** Review usability, data accuracy, operational outcomes, and support needs; confirm retention and deletion procedures.

## Contributing

Keep changes focused and preserve the root Pages URLs. Add Drift migration tests for local schema changes, Flutter tests for app behavior, and Supabase tests for authorization and database changes. Verify offline operation and update metadata when changes affect sales, stock, synchronization, or releases. Do not commit credentials, signing material, private shop records, or production exports.

## License

DukaSafe is licensed under the MIT License; see [LICENSE](LICENSE).

## Support

DukaSafe · Mbarara, Uganda. For support and privacy information, visit the [official website](https://2025bcs176.github.io/dukasafe/).
