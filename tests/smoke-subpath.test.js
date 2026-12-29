'use strict';

const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('../parser.js');
const { googleUrl, buildICS } = require('../calendar.js');

const ROOT = path.join(__dirname, '..');
const PREFIX = '/Mishy-Days';
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
    '.json': 'application/manifest+json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

function startServer() {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === PREFIX) {
      res.writeHead(302, { Location: PREFIX + '/' });
      res.end();
      return;
    }
    if (!url.pathname.startsWith(PREFIX + '/')) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    let rel = decodeURIComponent(url.pathname.slice(PREFIX.length + 1));
    if (!rel || rel.endsWith('/')) rel += 'index.html';
    const file = path.normalize(path.join(ROOT, rel));
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      res.writeHead(404);
      res.end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

function get(port, pathname) {
  return new Promise((resolve, reject) => {
    http.get({ hostname: '127.0.0.1', port, path: pathname }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
    }).on('error', reject);
  });
}

describe('static app under /Mishy-Days/', () => {
  let server;
  let port;

  before(async () => {
    server = await startServer();
    port = server.address().port;
  });

  after(() => new Promise((resolve) => server.close(resolve)));

  it('serves the shell, manifest, scripts, styles, icons, and service worker with no 404s', async () => {
    const assets = [
      PREFIX + '/',
      PREFIX + '/index.html',
      PREFIX + '/styles.css',
      PREFIX + '/app.js',
      PREFIX + '/voice.js',
      PREFIX + '/transcribe.js',
      PREFIX + '/parser.js',
      PREFIX + '/calendar.js',
      PREFIX + '/spreadsheet.js',
      PREFIX + '/spreadsheet-ui.js',
      PREFIX + '/recurrence.js',
      PREFIX + '/commands.js',
      PREFIX + '/notes.js',
      PREFIX + '/notes-ui.js',
      PREFIX + '/backup.js',
      PREFIX + '/vendor/xlsx.full.min.js',
      PREFIX + '/manifest.json',
      PREFIX + '/sw.js',
      PREFIX + '/apple-touch-icon.png',
      PREFIX + '/icon-192.png',
      PREFIX + '/icon-512.png',
      PREFIX + '/icon-maskable-512.png'
    ];
    for (const asset of assets) {
      const res = await get(port, asset);
      assert.equal(res.status, 200, asset + ' status ' + res.status);
      assert.ok(res.body.length > 0, asset + ' was empty');
    }
  });

  it('exposes a relative manifest whose icons resolve under the subpath', async () => {
    const res = await get(port, PREFIX + '/manifest.json');
    const manifest = JSON.parse(res.body.toString('utf8'));
    assert.equal(manifest.start_url, './');
    assert.equal(manifest.scope, './');
    for (const icon of manifest.icons) {
      const iconRes = await get(port, PREFIX + '/' + icon.src.replace(/^\.\//, ''));
      assert.equal(iconRes.status, 200, icon.src);
      assert.equal(iconRes.headers['content-type'], 'image/png');
    }
  });

  it('serves HTML that points at relative assets which all exist', async () => {
    const html = (await get(port, PREFIX + '/')).body.toString('utf8');
    const refs = [...html.matchAll(/(?:href|src)="(\.\/[^"]+)"/g)].map((m) => m[1]);
    assert.ok(refs.length >= 6);
    for (const ref of refs) {
      const res = await get(port, PREFIX + '/' + ref.slice(2));
      assert.equal(res.status, 200, ref);
    }
    assert.match(html, /Tomorrow at 10am hair appointment/);
    assert.match(html, /On the 26th is Boxing Day golf/);
    assert.match(html, /Spreadsheets/);
    assert.match(html, /Notes/);
    assert.match(html, /milk, 25 rand/);
    assert.match(html, /\.\/vendor\/xlsx\.full\.min\.js/);
  });

  it('can parse a typed event and build calendar export payloads', () => {
    const event = parse('Tomorrow at 10am hair appointment', new Date(2026, 11, 20, 9, 0, 0));
    const saved = { id: 'smoke', title: event.title, date: event.date, allDay: event.allDay, start: event.start, end: event.end, reminder: 30 };
    const url = googleUrl(saved);
    const ics = buildICS([saved], new Date('2026-12-20T07:00:00Z'));
    assert.match(url, /calendar\.google\.com/);
    assert.match(url, /Africa%2FJohannesburg/);
    assert.match(ics, /BEGIN:VALARM/);
    assert.match(ics, /TZID=Africa\/Johannesburg/);
  });
});
