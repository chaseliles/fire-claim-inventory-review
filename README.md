# Fire Claim Inventory Review

A mobile-first web app for reviewing a fire or smoke **contents insurance inventory** with the homeowners. Every damaged item lives in a Google Sheet with photos, a replacement price, damage notes and a clean-or-replace call. Reviewers open a private link on their phone, swipe through the photos, and **approve, flag, or correct** each item. Every tap saves back to the sheet.

It was built for real claims with well over 1,000 line items. This repo is the tooling only, with **fictional sample data**.

| Desktop | Phone |
|---|---|
| ![Desktop](docs/screenshot-desktop.png) | <img src="docs/screenshot-mobile.png" width="300"> |

## Features

- **Photo-first deck:** one card per photo with every item in that photo. Swipe right to approve, swipe left to flag, or open an item for details. A list view is also available.
- **Approve and flag:** flags come with reasons ("Not in this photo", "Wrong price", "Wrong quantity", "Can be cleaned"…) and a note.
- **Inline corrections:** fix the item name, price, quantity or description. The original value stays on the sheet and edits can be reverted.
- **Claim fields adjusters ask for:** age, condition at the time of loss, cost type (replacement / actual loss / repair), and purchase details with a **receipt upload** on items over $100.
- **Clean or replace:** reviewers can override the sheet's call, and the override is tracked separately.
- **Live totals:** approved, flagged and not-reviewed dollars, filters by location and reviewer, and sorting.
- **Admin-only "hide for retake"** for items whose photo needs to be shot again.
- **Accessible and fast:** 48 px tap targets, keyboard support, reduced-motion support, and no framework (vanilla JS, about 70 KB).

## How it works

```
 Google Sheet (inventory tab, never modified)        site/  (static: index.html, app.js, styles.css)
        │  read live on every request                    │  fetch ?action=data / POST save, upload
        ▼                                                ▼
 apps-script/Code.gs  ── Apps Script web app ──────────► JSON API
        │
        ├─ "Site Review" tab: one row per item (status, reviewer, edits, age, condition, receipts…)
        └─ add-only Drive folder for receipt uploads (drive.file scope)
```

- **The source of truth is never edited.** All review data goes to a separate "Site Review" tab, keyed by item number, so the inventory can't be damaged by the site.
- **Narrow OAuth scopes:** the script only uses `spreadsheets.currentonly` and `drive.file`, with no `UrlFetchApp` and no full Drive access.
- **Private column:** the owner's notes column (K) is never read, so it can't leak into the payload.
- **Photos:** served as resized static copies (`tools/make_photos.py`, which also strips EXIF/GPS), with Drive thumbnails as a fallback.

## Try the demo (no Google account needed)

```bash
pip install pillow
python3 tools/make_sample_data.py      # fictional sheet + placeholder photos
node test/mock-server.cjs              # runs the REAL Code.gs against fake Google services
# open http://localhost:8787/          (admin view: http://localhost:8787/?k=demo-admin)
```

`test/mock-server.cjs` loads `apps-script/Code.gs` in a Node VM with in-memory stand-ins for SpreadsheetApp, Drive, LockService and PropertiesService. It deliberately has no `UrlFetchApp` or `DriveApp`, so any use of a broader API fails loudly.

## Deploy for real

1. Follow [docs/SETUP-APPS-SCRIPT.md](docs/SETUP-APPS-SCRIPT.md) to bind `Code.gs` to your sheet and deploy it as a web app.
2. Put the `/exec` URL in `site/config.json`.
3. Host `site/` on any static host (GitHub Pages, Netlify, your own server). Add a `robots.txt` disallow and share the link privately.
4. Optionally, set your own access keys. The admin and view-only keys are stored as SHA-256 hashes in `KEYH` at the top of `site/app.js`. This only gates the UI and isn't real authentication, so treat the link itself as the secret.

## Tools

- `tools/clean_replace.py`: a first-pass CLEAN vs REPLACE suggestion for each row, based on damage notes and materials. Water or heat damage, electronics and porous goods get REPLACE, and hard non-porous items with surface soot get CLEAN. A human always reviews the result.
- `tools/make_photos.py`: makes card-size and zoom-size web copies of claim photos.
- `tools/make_sample_data.py`: builds the fictional demo data.

See [DESIGN.md](DESIGN.md) for the visual system (type, color, spacing, motion, components).

## License

MIT
