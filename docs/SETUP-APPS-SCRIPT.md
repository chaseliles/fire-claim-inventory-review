# Connect the site to your Google Sheet (one time, about 5 minutes)

The script asks only for **this one spreadsheet** (`spreadsheets.currentonly`) and **Drive files it creates itself** (`drive.file`, for receipt uploads). It doesn't get full Drive or full Sheets access.

1. Make the inventory sheet. Row 1 holds totals and row 2 holds headers. Columns A–K are `# | Item | Replacement Value | Description | Qty | Damage | Photo (Drive links) | Value source | Room/Location | Clean/Replace | Private notes`. Name the tab `Fire Damage Inventory - Items`, or change `MAIN_TAB` in `Code.gs`.
2. Open the sheet and go to **Extensions → Apps Script**.
3. Open **Project Settings** and tick **Show "appsscript.json" manifest file in editor**.
4. Replace `appsscript.json` with [`apps-script/appsscript.json`](../apps-script/appsscript.json), and replace `Code.gs` with [`apps-script/Code.gs`](../apps-script/Code.gs). Edit `REVIEWERS` and, optionally, `SHEET_ID`.
5. Pick **setup** in the function dropdown, click **Run**, and approve the permissions. The consent screen should list only the two narrow scopes above.
6. Go to **Deploy → New deployment → Web app**. Set Execute as **Me** and Who has access **Anyone**, then click **Deploy** and copy the `/exec` URL.
7. Copy `site/config.example.json` to `site/config.json` and paste the URL into `apiUrl`.

`setup` also creates an add-only folder called "Review site receipts (add-only)" in your Drive for receipt uploads.

Column K (private notes) is never read or returned by the API.
