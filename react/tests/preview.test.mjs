import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath, URL } from 'node:url';
import { preview } from 'vite';

test('the built demo page carries its own browser protections', async t => {
  const server = await preview({
    root: fileURLToPath(new URL('../', import.meta.url)),
    preview: { host: '127.0.0.1', port: 0, strictPort: true },
  });
  t.after(() => server.close());
  const { port } = server.httpServer.address();
  const response = await globalThis.fetch('http://127.0.0.1:' + port + '/', {
    headers: { Origin: 'https://other.example' },
  });
  assert.equal(response.status, 200);
  assert.match(await response.text(), /ETS IPM/);
  const headers = response.headers;
  assert.equal(headers.get('access-control-allow-origin'), null);
  assert.equal(headers.get('x-frame-options'), 'DENY');
  assert.equal(headers.get('x-content-type-options'), 'nosniff');
  assert.equal(headers.get('referrer-policy'), 'same-origin');
  assert.match(headers.get('permissions-policy'), /camera=\(\)/);
  const policy = headers.get('content-security-policy').split(';').map(s => s.trim());
  for (const directive of ["script-src 'self'", "frame-ancestors 'none'", "object-src 'none'"]) {
    assert.ok(policy.includes(directive), directive);
  }
});
