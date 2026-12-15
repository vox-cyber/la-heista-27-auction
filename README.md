# La Heista '27 — Asset Auction

25 January 2027 · Thrissur, Kerala

Three-page static live show app:

- `index.html` — projector stage (read-only; shows title, rules, rounds, situations, mystery boxes and final standings)
- `scoreboard.html` — vertical live scoreboard for a second screen
- `admin.html` — simple auto-saving control room for the operator

## Run locally

```powershell
python -m http.server 8080 --bind 127.0.0.1
```

Then open `http://127.0.0.1:8080/index.html`, `/scoreboard.html` and `/admin.html` in the **same browser**.

## Live sync

All three pages share the same origin and sync live through browser `localStorage` + `storage` events. Admin writes the state; stage and scoreboard update immediately.

Because this is a static build, Admin, Stage and Scoreboard must be open in the same browser on the same device. For a separate phone remote controlling another laptop, a shared backend (for example Firebase) is required.

## Deploy

Deploy the contents of this folder as the site root on GitHub Pages (branch `main`, folder `/ (root)`).
