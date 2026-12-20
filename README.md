# Mishy Days

Mishy Days is a warm, mobile-first voice calendar and spreadsheet helper for Mishy. Tap the microphone, say the plan, check the card, and save it. Events stay on the device, and each one can also be added to Google Calendar or Apple Calendar. The Spreadsheets section opens Excel and CSV files, starter templates, and a simple editor.

**Live app:** [https://justinsol777-glitch.github.io/Mishy-Days/](https://justinsol777-glitch.github.io/Mishy-Days/)

## What it does

- Voice or typed event capture in South African English (`en-ZA`, default), UK English, US English, and Afrikaans (`af-ZA`), with a language fallback if the phone rejects a locale
- Spoken dates and times such as “Tomorrow at 10am hair appointment”, “On the 26th is Boxing Day golf”, and “coming Wednesday at 11”
- Afrikaans phrases such as “môre om 10 haar afspraak”, “komende Woensdag om 11”, and “op die 26ste is Tweede Kersdag gholf”
- Today, weekly, and upcoming views, plus read-aloud for the day
- Client-side Google Calendar links and Apple Calendar `.ics` export with `VALARM` reminders in `Africa/Johannesburg`
- Spreadsheets with `.xlsx` / `.xls` / `.csv` import, starter templates, cell editing, formulas such as `=SUM(B2:B6)`, local auto-save, and Excel/CSV download
- Installable PWA with offline caching under the GitHub Pages subpath `/Mishy-Days/`

No account, server, or API key is required. The site is plain HTML, CSS, and JavaScript. Excel reading and writing uses a local copy of [SheetJS](https://sheetjs.com/) in `vendor/`.

## Use it

1. Open [Mishy Days](https://justinsol777-glitch.github.io/Mishy-Days/) in Safari on iPhone, or Chrome on Android.
2. Choose the voice language if needed.
3. Tap **Tap to talk**, or type the plan, then confirm the card. On iPhone, Tap to talk needs Safari; Chrome, in-app browsers, and some Home Screen installs should use the keyboard microphone instead.
4. Save it in Mishy Days, then tap **Google** or **Apple** to put it on the phone calendar.
5. Tap **Spreadsheets** to open a budget, shopping list, meal plan, or an imported Excel file.

On iPhone, add it to the Home Screen from Safari’s Share menu. On Android, use Chrome’s **Add to Home screen** or **Install app**.

## GitHub Pages

This repository is a static site. GitHub Pages should publish the `main` branch from the repository root.

- Project URL: `https://justinsol777-glitch.github.io/Mishy-Days/`
- `.nojekyll` keeps GitHub Pages from rewriting the static files
- Asset, icon, manifest, and service-worker paths are relative (`./…`) so they resolve under `/Mishy-Days/`

If the live URL is not serving yet, enable Pages for this repository: **Settings → Pages → Deploy from a branch → `main` / `/ (root)`**.

## Local preview

From the repository root, serve the files under the same subpath GitHub Pages uses:

```bash
python3 - <<'PY'
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from pathlib import Path
import os

ROOT = Path('.').resolve()

class Handler(SimpleHTTPRequestHandler):
    def translate_path(self, path):
        path = path.split('?', 1)[0].split('#', 1)[0]
        if path == '/Mishy-Days':
            path = '/Mishy-Days/'
        if path.startswith('/Mishy-Days/'):
            path = path[len('/Mishy-Days'):]
        return str(ROOT / path.lstrip('/'))

ThreadingHTTPServer(('127.0.0.1', 8080), Handler).serve_forever()
PY
```

Then open [http://127.0.0.1:8080/Mishy-Days/](http://127.0.0.1:8080/Mishy-Days/).

## Tests

Parser, calendar, spreadsheet, voice, and path checks use Node’s built-in test runner and need no extra packages:

```bash
node --test tests/*.test.js
```

The suite covers English and Afrikaans speech parsing, Google Calendar links, `.ics` export, spreadsheet templates/import/export, voice recognition start/stop, language fallback, error recovery, unsupported-browser fallback, relative PWA paths, and a smoke test of the static app under `/Mishy-Days/`.
