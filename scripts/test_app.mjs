import assert from 'node:assert/strict';
import { createReadStream } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { chromium } from 'playwright';

const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json' };
const server = createServer((req, res) => {
  const path = normalize(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html');
  createReadStream(join('docs', path))
    .on('open', () => res.setHeader('content-type', types[extname(path)] || 'text/plain'))
    .on('error', () => { res.statusCode = 404; res.end(); })
    .pipe(res);
}).listen(0);

const browser = await chromium.launch({
  executablePath: process.env.CHROME || undefined,
  args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(`http://localhost:${server.address().port}/`);
  await page.waitForSelector('#status', { state: 'hidden', timeout: 15000 });

  await page.fill('#q', 'גבעתיים 11');
  await page.press('#q', 'Enter');
  assert.match(await page.textContent('#card'), /74%.*2,286/s);
  await page.click('#bins button:nth-child(20)');
  assert.equal(await page.getAttribute('#bins button:nth-child(20)', 'aria-pressed'), 'true');
  assert.equal(await page.inputValue('#transparency'), '60');
  await page.fill('#transparency', '20');
  assert.match(await page.evaluate(() => JSON.stringify(window.statsMap.map.getPaintProperty('fill', 'fill-opacity'))), /0\.8/);
  assert.deepEqual(errors, []);
  console.log('app ok');
} finally {
  await browser.close();
  server.close();
}
