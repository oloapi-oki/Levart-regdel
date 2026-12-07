const express = require('express');
const path = require('path');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const PUBLIC_FILES = new Map([
  ['/', { file: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/index.html', { file: 'index.html', type: 'text/html; charset=utf-8' }],
  ['/styles.css', { file: 'styles.css', type: 'text/css; charset=utf-8' }],
  ['/fx.js', { file: 'fx.js', type: 'application/javascript; charset=utf-8' }],
  ['/ledger-math.js', { file: 'ledger-math.js', type: 'application/javascript; charset=utf-8' }],
  ['/manifest.json', { file: 'manifest.json', type: 'application/manifest+json; charset=utf-8' }],
  ['/sw.js', { file: 'sw.js', type: 'application/javascript; charset=utf-8', noCache: true }],
  ['/github_icon_180x180.PNG', { file: 'github_icon_180x180.PNG', type: 'image/png' }],
  ['/pwa-192x192.png', { file: 'pwa-192x192.png', type: 'image/png' }],
  ['/pwa-512x512.png', { file: 'pwa-512x512.png', type: 'image/png' }],
  ['/pwa-maskable-512x512.png', { file: 'pwa-maskable-512x512.png', type: 'image/png' }]
]);

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.get(/.*/, (req, res) => {
  const entry = PUBLIC_FILES.get(req.path);
  if (entry) {
    if (entry.noCache) {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    }
    res.type(entry.type);
    res.sendFile(path.join(__dirname, entry.file));
    return;
  }

  // Only allow extensionless SPA navigation routes to fall back to index.html
  if (!path.posix.basename(req.path).includes('.')) {
    res.sendFile(path.join(__dirname, 'index.html'));
    return;
  }

  res.status(404).send('Not found');
});

app.listen(PORT, HOST, () => {
  console.log(`Travel Ledger listening on http://${HOST}:${PORT}`);
});
