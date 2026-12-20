# Moonz

Crochet store — one-file web app (`web/index.html`) + Google Apps Script backend (`apps-script/Code.gs`).

```
web/            index.html, sw.js  -> GitHub Pages
apps-script/    Code.gs, appsscript.json -> Apps Script via clasp
.github/        auto-deploy workflows
```

## One-time setup
1. **GitHub:** create a repo, then `git init && git add . && git commit -m "Moonz" && git branch -M main && git remote add origin <URL> && git push -u origin main`.
2. **Pages:** Repo → Settings → Pages → Source = **GitHub Actions**. The site appears at `https://<user>.github.io/<repo>/` (PWA install works there, HTTPS).
3. **clasp (local):** `npm i` → `npx clasp login` → copy `apps-script/.clasp.json.example` to `apps-script/.clasp.json` and put the Script ID (Apps Script → Project Settings). Enable the Apps Script API: https://script.google.com/home/usersettings
4. **Existing project:** first run `cd apps-script && npx clasp pull` if you want to compare, otherwise `npm run gs:push` overwrites the script with this repo's files.
5. **Deployment ID** (keeps the current API URL): Apps Script → Deploy → Manage deployments → the web app one → copy its *Deployment ID* (the part between `/s/` and `/exec` in `CONFIG.API_URL`).

## Auto-deploy of the backend (GitHub Actions)
Repo → Settings → Secrets and variables → Actions → add:
| Secret | Value |
|---|---|
| `CLASPRC_JSON` | full content of `~/.clasprc.json` after `clasp login` |
| `SCRIPT_ID` | Apps Script project ID |
| `DEPLOYMENT_ID` | the web-app deployment ID from step 5 |

Every push that changes `apps-script/**` runs `clasp push` + `clasp deploy -i <id>`, so the `/exec` URL never changes.
`~/.clasprc.json` holds a refresh token — keep it only in Secrets, never commit it.

## Daily flow
Edit → `git commit` → `git push`. Web changes go live on Pages; backend changes go live through clasp.
Local preview: `npm run web:serve`. Manual backend deploy: `DEPLOYMENT_ID=<id> npm run gs:deploy`.

## After a backend deploy
Run `bumpVersion()` from the Apps Script editor if you edited sheet data by hand (so clients refresh their cache).
New OAuth scopes need a one-time re-authorization from the editor (`authorizeDrive`).
