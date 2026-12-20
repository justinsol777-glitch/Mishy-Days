'use strict';

const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const FILES = ['index.html', 'manifest.json', 'sw.js', 'app.js', 'calendar.js', 'styles.css', 'parser.js'];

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
    assert.match(html, /src="\.\/app\.js"/);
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
    assert.doesNotMatch(sw, /['"]\/(?:index\.html|styles\.css|app\.js|parser\.js|calendar\.js|manifest\.json|sw\.js|icon-|apple-touch)/);

    const app = read('app.js');
    assert.match(app, /serviceWorker\.register\('\.\/sw\.js', \{ scope: '\.\/' \}\)/);
  });

  it('does not use root-absolute asset paths in audited source files', () => {
    const banned = /(?:href|src)\s*=\s*['"]\/(?!\/)|register\(\s*['"]\/(?!\/)|url\(\s*['"]?\/(?!\/)|['"]\/(?:index\.html|styles\.css|app\.js|parser\.js|calendar\.js|manifest\.json|sw\.js|icon-|apple-touch)/;
    for (const file of FILES) {
      const text = read(file);
      assert.equal(banned.test(text), false, file + ' contains a root-absolute asset path');
    }
  });

  it('ships the GitHub Pages helper files', () => {
    assert.equal(fs.existsSync(path.join(ROOT, '.nojekyll')), true);
    for (const asset of ['icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'apple-touch-icon.png']) {
      assert.equal(fs.existsSync(path.join(ROOT, asset)), true, asset);
    }
  });
});
