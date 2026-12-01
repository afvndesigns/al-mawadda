# Al Mawadda — Pre-Marital Course Registration & Admin Portal

**അൽ മവദ്ദ (المَوَدَّة) | പ്രീ മാരിറ്റൽ കോഴ്സ്**  
Organized by **കൊളപ്പ മഹല്ല് മുസ്ലിം ജമാഅത്ത് കമ്മിറ്റി**

---

## Live URLs

- **Public Registration Portal**: `https://afvndesigns.github.io/al-mawadda/`
- **Password-Protected Admin Dashboard**: `https://afvndesigns.github.io/al-mawadda/admin`

All user-facing pages run directly on GitHub Pages (`afvndesigns.github.io/al-mawadda`), while Google Apps Script (`gas/Code.gs`) serves solely as the secure backend API connected to the existing Google Spreadsheet.

---

## Directory Structure

```text
al-mawadda/
├── index.html                  # Public landing & registration form + Open Graph metadata
├── admin/
│   └── index.html              # Password-protected Admin dashboard (manage & share)
├── preview.jpg                 # Social sharing artwork (1230x644)
├── favicon.ico                 # Multi-size favicon (16x16 + 32x32)
├── favicon.svg                 # Vector favicon
├── favicon-16x16.png           # 16x16 PNG favicon
├── favicon-32x32.png           # 32x32 PNG favicon
├── apple-touch-icon.png        # 180x180 iOS touch icon
├── manifest.webmanifest        # Web App Manifest
├── assets/
│   ├── al-mawadda-logo.svg     # Vector brand logo
│   ├── icon-192.png            # PWA icon (192x192)
│   └── icon-512.png            # PWA icon (512x512)
├── gas/
│   ├── Code.gs                 # Apps Script JSON API backend (Sheets + Auth + Settings)
│   └── appsscript.json         # Apps Script manifest (Asia/Kolkata, V8)
├── .clasp.json                 # clasp project config (rootDir: "gas")
├── .gitignore                  # Excludes credentials, secrets, and data exports
└── README.md
```

---

## First-Time Admin Password Setup

1. Open your Google Apps Script project (`https://script.google.com`).
2. Go to **Project Settings -> Script Properties -> Add script property**:
   - Property: `ADMIN_PASSWORD`
   - Value: your chosen admin password (minimum 6 characters)
3. Sign in at `https://afvndesigns.github.io/al-mawadda/admin`. On first login, the backend automatically converts `ADMIN_PASSWORD` into a salted SHA-256 hash (`ADMIN_PASSWORD_HASH` + `ADMIN_PASSWORD_SALT`) and deletes the plaintext property. You can change the password anytime inside the Admin Dashboard under **Share & Security**.

---

## Deployment Commands

### Frontend & Admin Portal (GitHub Pages)

```bash
git add -A
git commit -m "Update Al Mawadda portal"
git push origin main
```

### Apps Script Backend (`clasp`)

```bash
clasp push
clasp deploy --deploymentId AKfycbzo-N5H5yOTxhlWlAeX6s80A0nrK4Tcbz8hWpPdfpaq372j89CQiyw-eaxUt6cnh15D --description "Update backend API"
```
