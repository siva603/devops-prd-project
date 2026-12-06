import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';

const targetRelPath = process.env.APP_ENTRY || process.argv[2];
if (!targetRelPath) {
  throw new Error('Set APP_ENTRY=<path-to-dist/index.js> before running node --test');
}

process.env.NODE_ENV = 'test';
const resolvedTarget = path.resolve(targetRelPath);
const targetRequire = createRequire(resolvedTarget);

// Stub pg Pool.query in test smoke runs so route logic (e.g. pagination parseInt) executes without a live DB
try {
  const pg = targetRequire('pg');
  if (pg?.Pool?.prototype) {
    pg.Pool.prototype.query = async (sql) => {
      if (typeof sql === 'string' && sql.includes('COUNT(*)')) {
        return { rows: [{ total: '1' }] };
      }
      return {
        rows: [
          {
            id: '1',
            name: 'Silk Gown',
            description: 'Test product',
            price: '100.00',
            compare_price: '120.00',
            brand: 'Boutique',
            inventory_quantity: 5,
            is_featured: true,
            category: 'Dresses',
            image_url: '/product-images/placeholder.jpg',
            created_at: '2026-01-01',
            updated_at: '2026-01-01',
          },
        ],
      };
    };
  }
} catch {
  // Services without direct pg dependency (e.g. gateway) continue normally
}

const mod = targetRequire(resolvedTarget);
const app = mod.default || mod;

test(`app smoke & route coverage for ${targetRelPath}`, async () => {
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const port = server.address().port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const notFoundRes = await fetch(`${baseUrl}/__nonexistent__`, {
      headers: { Origin: 'http://localhost:3000' },
    });
    assert.equal(notFoundRes.status, 404);
    assert.equal(notFoundRes.headers.get('x-powered-by'), null);

    if (!targetRelPath.includes('user-service/src/server.js')) {
      const healthRes = await fetch(`${baseUrl}/health`, {
        headers: { Origin: 'http://localhost:3000' },
      });
      assert.equal(healthRes.status, 200);

      const metricsRes = await fetch(`${baseUrl}/metrics`);
      assert.ok([200, 404].includes(metricsRes.status));
    }

    if (targetRelPath.includes('product-service/dist/index.js')) {
      const productsRes = await fetch(`${baseUrl}/?page=1&limit=5`);
      assert.equal(productsRes.status, 200);
    }

    if (targetRelPath.includes('server-fixed.js')) {
      const productsRes = await fetch(`${baseUrl}/products?page=1&limit=5`);
      assert.equal(productsRes.status, 200);
    }
  } finally {
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  }
});
