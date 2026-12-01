# Al Mawadda — Pre-Marital Course Registration

**അൽ മവദ്ദ (المَوَدَّة) | പ്രീ മാരിറ്റൽ കോഴ്സ്**  
**December 2026 • Wayanad Resort**  
Organized by **കൊളപ്പ മഹല്ല് മുസ്ലിം ജമാഅത്ത് കമ്മിറ്റി** (Kolappa Mahallu Muslim Jama-ath Committee)

---

## Architecture Overview

This project combines two complementary layers so registrants get a clean short link with a rich WhatsApp/social preview while preserving secure Google Apps Script + Google Sheets integration:

1. **GitHub Pages Portal (`index.html`, `preview.jpg`, favicons, manifest)**
   - Hosted at `https://afvndesigns.github.io/al-mawadda/`
   - Serves complete Open Graph (`og:*`), Twitter/X, canonical, and favicon metadata for WhatsApp and social sharing.
   - Automatically redirects visitors to the deployed Google Apps Script Web App (`/exec`) while providing a manual fallback button.
2. **Google Apps Script Web App (`gas/Code.gs`, `gas/Index.html`, `gas/appsscript.json`)**
   - Uses `HtmlService` + `google.script.run` to render the Islamic-inspired bilingual registration form and write validated records directly into Google Spreadsheet `1u0F4xXS4TkYyeTXXJ0p8O0xR5DFayKPZhsRWJSQIQoA`.
   - Keeps spreadsheet access private under the deploying Google account (`Execute as: Me`, `Who has access: Anyone`).

---

## Directory Structure

```text
al-mawadda/
├── index.html                  # GitHub Pages portal & WhatsApp Open Graph preview
├── preview.jpg                 # Social sharing artwork (1230x644)
├── favicon.ico                 # Multi-size favicon (16x16 + 32x32)
├── favicon.svg                 # Scalable vector favicon
├── favicon-16x16.png           # 16x16 PNG favicon
├── favicon-32x32.png           # 32x32 PNG favicon
├── apple-touch-icon.png        # 180x180 iOS touch icon
├── manifest.webmanifest        # Web App Manifest
├── assets/
│   ├── al-mawadda-logo.svg     # Vector brand logo
│   ├── icon-192.png            # PWA icon (192x192)
│   └── icon-512.png            # PWA icon (512x512)
├── gas/
│   ├── Code.gs                 # Apps Script backend (validation, locking, sheet append)
│   ├── Index.html              # Apps Script registration UI (google.script.run)
│   └── appsscript.json         # Apps Script manifest (Asia/Kolkata, V8)
├── tests/
│   └── validate_project.py     # Local structural, asset, metadata, and logic tests
├── .clasp.json                 # clasp project config (rootDir: "gas")
├── .gitignore                  # Excludes credentials, secrets, and data exports
└── README.md
```

---

## Registration Fields & Safeguards

Mandatory fields stored in the existing Google Spreadsheet:

1. **പേര് / Full Name**
2. **ജനനത്തീയതി / Date of Birth** (rejects future dates and invalid dates)
3. **ഫോൺ നമ്പർ / Contact Number** (10-digit Indian mobile validation `^[6-9]\d{9}$`)
4. **വാട്സാപ്പ് നമ്പർ / WhatsApp Number** (10-digit Indian mobile validation + one-click copy/sync from Contact Number)
5. **സ്ഥലം / Place**

Additional safeguards in `gas/Code.gs`:
- Fixes the `HtmlOutput.addMetaTag` exception by restricting Apps Script `addMetaTag` strictly to `viewport`.
- Uses `LockService.getScriptLock()` to prevent race conditions.
- Generates unique registration IDs (`AMW-2026-0001`, etc.) checked against existing rows.
- Prevents duplicate registrations by normalized Contact Number.
- Sanitizes text cells against spreadsheet formula injection.
- Supports `testMode: true` (writes to `Test_Registrations`) and `dryRun: true` (validates without writing) so testing never pollutes production records.

---

## Deployment Instructions

### 1. GitHub Pages (Frontend Portal & Assets)

Push changes to `main` on `afvndesigns/al-mawadda`:

```bash
git add .
git commit -m "Update Al Mawadda portal and Apps Script source"
git push origin main
```

GitHub Pages serves from branch `main` (`/` root) at:
`https://afvndesigns.github.io/al-mawadda/`

### 2. Google Apps Script (Backend & Registration Form) via `clasp`

Install `clasp` (if not already installed) and authenticate once as the Apps Script owner (`farhan.vn.005@gmail.com`):

```bash
npm install -g @google/clasp
clasp login
```

Push the updated `gas/` files to Script ID `1FEbnIsXjCfopd4COI6zi_hC6rRET2mpUH03BvIRr5BGifCHIUtQSjl-p`:

```bash
clasp push
```

Update the existing production deployment (`AKfycbzo-N5H5yOTxhlWlAeX6s80A0nrK4Tcbz8hWpPdfpaq372j89CQiyw-eaxUt6cnh15D`) without changing the `/exec` URL:

```bash
clasp deploy --deploymentId AKfycbzo-N5H5yOTxhlWlAeX6s80A0nrK4Tcbz8hWpPdfpaq372j89CQiyw-eaxUt6cnh15D --description "Al Mawadda registration UI & backend update"
```

*(Never commit `~/.clasprc.json` or any OAuth tokens to Git.)*
