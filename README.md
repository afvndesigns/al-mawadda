# അൽ മവദ്ദ — പ്രീ മാരിറ്റൽ കോഴ്സ്

**2026 ഡിസംബർ • വയനാട് റിസോർട്ട്**  
**സംഘാടകർ:** കൊളപ്പ മഹല്ല് മുസ്ലിം ജമാഅത്ത് കമ്മിറ്റി

---

## Live URLs

- **Registration Page:** `https://afvndesigns.github.io/al-mawadda/`
- **Admin Dashboard:** `https://afvndesigns.github.io/al-mawadda/admin`

---

## Google Sheets & Apps Script Setup Steps

1. Open your Google Spreadsheet and go to **Extensions → Apps Script** (or open Script ID `1FEbnIsXjCfopd4COI6zi_hC6rRET2mpUH03BvIRr5BGifCHIUtQSjl-p`).
2. Keep `gas/Code.gs` and `gas/appsscript.json` synced via `clasp push`:
   ```bash
   clasp push
   clasp deploy --deploymentId AKfycbzo-N5H5yOTxhlWlAeX6s80A0nrK4Tcbz8hWpPdfpaq372j89CQiyw-eaxUt6cnh15D --description "Update backend API"
   ```
3. To enable Admin login at `/admin`, open **Project Settings → Script Properties → Add script property** in Apps Script:
   - **Property:** `ADMIN_PASSWORD`
   - **Value:** your chosen password *(minimum 6 characters)*
4. Sign in at `https://afvndesigns.github.io/al-mawadda/admin`. On first login, the backend automatically converts `ADMIN_PASSWORD` into a salted SHA-256 hash (`ADMIN_PASSWORD_HASH` + `ADMIN_PASSWORD_SALT`) and deletes the plaintext property.
5. Deploy frontend updates by pushing to `main`:
   ```bash
   git add -A
   git commit -m "Update Al Mawadda site"
   git push origin main
   ```
