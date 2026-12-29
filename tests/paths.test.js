'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const FILES = ['index.html', 'manifest.json', 'sw.js', 'app.js', 'voice.js', 'transcribe.js', 'calendar.js', 'styles.css', 'parser.js', 'spreadsheet.js', 'spreadsheet-ui.js', 'recurrence.js', 'commands.js', 'notes.js', 'notes-ui.js', 'backup.js'];

function read(name) {
  return fs.readFileSync(path.join(ROOT, name), 'utf8');
}

describe('GitHub Pages subpath safety', () => {
  it('keeps app shell, manifest, and service worker paths relative', () => {
    const html = read('index.html');
    assert.match(html, /href="\.\/manifest\.json"/);
    assert.match(html, /href="\.\/styles\.css"/);
    assert.match(html, /src="\.\/parser\.js"/);
    assert.match(html, /src="\.\/calendar\.js"/);
    assert.match(html, /src="\.\/vendor\/xlsx\.full\.min\.js"/);
    assert.match(html, /src="\.\/spreadsheet\.js"/);
    assert.match(html, /src="\.\/spreadsheet-ui\.js"/);
    assert.match(html, /src="\.\/transcribe\.js"/);
    assert.match(html, /src="\.\/voice\.js"/);
    assert.match(html, /src="\.\/app\.js"/);
    assert.match(html, /src="\.\/recurrence\.js"/);
    assert.match(html, /src="\.\/commands\.js"/);
    assert.match(html, /src="\.\/notes\.js"/);
    assert.match(html, /src="\.\/notes-ui\.js"/);
    assert.match(html, /src="\.\/backup\.js"/);
    assert.match(html, /Spreadsheets/);
    assert.match(html, /theme-color" content="#F6D0DC"/);
    assert.match(html, /href="\.\/apple-touch-icon\.png"/);
    assert.doesNotMatch(html, /(?:href|src)="\/(?!\/)/);

    const manifest = JSON.parse(read('manifest.json'));
    assert.equal(manifest.start_url, './');
    assert.equal(manifest.scope, './');
    for (const icon of manifest.icons) {
      assert.match(icon.src, /^\.\//);
    }

    const sw = read('sw.js');
    assert.match(sw, /'\.\/index\.html'/);
    assert.match(sw, /'\.\/icon-maskable-512\.png'/);
    assert.match(sw, /'\.\/spreadsheet\.js'/);
    assert.match(sw, /'\.\/transcribe\.js'/);
    assert.match(sw, /'\.\/voice\.js'/);
    assert.match(sw, /'\.\/recurrence\.js'/);
    assert.match(sw, /'\.\/notes-ui\.js'/);
    assert.match(sw, /'\.\/backup\.js'/);
    assert.match(sw, /'\.\/vendor\/xlsx\.full\.min\.js'/);
    assert.match(sw, /mishy-days-v7/);
    assert.doesNotMatch(sw, /mishy-days-v6/);
    assert.doesNotMatch(sw, /['"]\/(?:index\.html|styles\.css|app\.js|voice\.js|transcribe\.js|parser\.js|calendar\.js|spreadsheet\.js|recurrence\.js|commands\.js|notes\.js|backup\.js|manifest\.json|sw\.js|icon-|apple-touch|vendor\/)/);

    const app = read('app.js');
    assert.match(app, /serviceWorker\.register\('\.\/sw\.js', \{ scope: '\.\/' \}\)/);
  });

  it('does not use root-absolute asset paths in audited source files', () => {
    const banned = /(?:href|src)\s*=\s*['"]\/(?!\/)|register\(\s*['"]\/(?!\/)|url\(\s*['"]?\/(?!\/)|['"]\/(?:index\.html|styles\.css|app\.js|voice\.js|transcribe\.js|parser\.js|calendar\.js|spreadsheet\.js|spreadsheet-ui\.js|recurrence\.js|commands\.js|notes\.js|backup\.js|manifest\.json|sw\.js|icon-|apple-touch|vendor\/)/;
    for (const file of FILES) {
      const text = read(file);
      assert.equal(banned.test(text), false, file + ' contains a root-absolute asset path');
    }
  });

  it('ships the GitHub Pages helper files', () => {
    assert.equal(fs.existsSync(path.join(ROOT, '.nojekyll')), true);
    for (const asset of ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png', 'vendor/xlsx.full.min.js', 'spreadsheet.js', 'spreadsheet-ui.js']) {
      assert.equal(fs.existsSync(path.join(ROOT, asset)), true, asset);
    }
    const manifest = JSON.parse(read('manifest.json'));
    assert.equal(manifest.theme_color, '#F6D0DC');
    assert.equal(manifest.background_color, '#F8D5E2');
  });

  it('does not depend on a CDN for fonts or the Excel library', () => {
    const html = read('index.html');
    assert.doesNotMatch(html, /fonts\.googleapis\.com|cdn\.sheetjs\.com|unpkg\.com|cdnjs\.cloudflare\.com/);
    assert.match(html, /vendor\/xlsx\.full\.min\.js/);
  });
});
