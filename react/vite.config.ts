import { defineConfig } from 'vite';

const allowedHosts = ['demo.etsdwc.com'];
const proxy = { '/api': { target: 'http://127.0.0.1:5174', changeOrigin: false } };

// The demo document is served by preview, so API response headers alone
// cannot protect the page. Keep scripts local and allow React inline styles.
const previewHeaders = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

// The TEST launcher supplies its own origin and the port of its isolated API.
// Never fall back to the Windows demo proxy when running TEST.
export default defineConfig(({mode}) => mode === 'staging' ? {
  envDir: false,
  preview: { cors: false, headers: previewHeaders },
} : {
  server: { allowedHosts, proxy, cors: false },
  preview: { allowedHosts, proxy, cors: false, headers: previewHeaders },
});
