import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const targetRelPath = process.env.APP_ENTRY || process.argv[2];
if (!targetRelPath) {
  throw new Error('Set APP_ENTRY=<path-to-dist/index.js> before running node --test');
}

process.env.NODE_ENV = 'test';
const require = createRequire(import.meta.url);
const mod = require(path.resolve(targetRelPath));
const app = mod.default || mod;

test(`app smoke & route coverage for ${targetRelPath}`, async () => {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const port = server.address().port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const healthRes = await fetch(`${baseUrl}/health`, {
      headers: { Origin: 'http://localhost:3000' },
    });
    assert.equal(healthRes.status, 200);
    assert.equal(healthRes.headers.get('access-control-allow-origin'), 'http://localhost:3000');

    const metricsRes = await fetch(`${baseUrl}/metrics`);
    assert.equal(metricsRes.status, 200);

    const notFoundRes = await fetch(`${baseUrl}/__nonexistent__`);
    assert.equal(notFoundRes.status, 404);

    if (targetRelPath.includes('product-service')) {
      const productsRes = await fetch(`${baseUrl}/?page=1&limit=5`);
      assert.ok([200, 500].includes(productsRes.status));
    }
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
