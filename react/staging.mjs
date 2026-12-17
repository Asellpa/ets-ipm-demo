// One TEST process owns a separate Vite build and a private loopback API.
import process from 'node:process';
import console from 'node:console';
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath, URL } from 'node:url';
import { build, preview } from 'vite';
import hiddenPassword from '../scripts/hidden-password.cjs';
import staging from '../scripts/staging-data.cjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const project = path.resolve(root, '..');
const port = 5275;
const cloud = process.argv.includes('--cloud');
const cloudHost = cloud ? process.env.CODEX_PREVIEW_HOST : undefined;
const host = cloudHost ? '0.0.0.0' : '127.0.0.1';
const origin = cloudHost ? 'https://' + cloudHost : 'http://127.0.0.1:' + port;

async function password() {
  if (process.argv.includes('--password-stdin'))
    return fs.readFileSync(0, 'utf8').replace(/\r?\n$/, '');
  const value = await hiddenPassword(
    'New TEST-only password for tester, 12+ characters (hidden): ',
  );
  if (value !== (await hiddenPassword('Confirm TEST password (hidden): ')))
    throw Error('Passwords did not match.');
  return value;
}

async function start() {
  if (
    cloud &&
    (!cloudHost ||
      !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(cloudHost) ||
      cloudHost === 'demo.etsdwc.com')
  )
    throw Error('Use the exact hostname of a private Cloud preview.');
  const probe = net.createServer();
  probe.listen(port, host);
  await once(probe, 'listening');
  await new Promise((resolve) => probe.close(resolve));

  const paths = await staging.prepareTestData(project, password);
  const options = {
    root,
    mode: 'staging',
    envDir: false,
    build: { outDir: 'dist-test' },
    logLevel: 'warn',
  };
  await build({
    ...options,
    plugins: [
      {
        name: 'label-test-only',
        transformIndexHtml(html) {
          return html
            .replace('ETS IPM · Demo', 'ETS IPM · TEST')
            .replace(
              '<body>',
              '<body><div role="note" style="padding:7px;text-align:center;background:#ffdf8f;color:#382000;font-weight:600">TEST · Use synthetic data only</div>',
            );
        },
      },
    ],
  });

  const api = fork(path.join(project, 'server.js'), [], {
    cwd: project,
    env: staging.testEnvironment(paths, origin),
    execArgv: [],
  });
  let frontend;
  let stopping = false;
  async function stop(code) {
    if (stopping) return;
    stopping = true;
    process.exitCode = code;
    if (api.connected) api.disconnect();
    if (frontend) await frontend.close();
  }
  api.once('exit', () => {
    if (!stopping) {
      console.error('TEST API stopped.');
      void stop(1);
    }
  });
  for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => void stop(0));
  try {
    const [{ port: apiPort }] = await Promise.race([
      once(api, 'message'),
      once(api, 'exit').then(() => {
        throw Error('TEST API failed to start.');
      }),
    ]);
    if (!Number.isInteger(apiPort) || apiPort <= 0) throw Error('Invalid TEST API port.');
    frontend = await preview({
      ...options,
      preview: {
        host,
        port,
        strictPort: true,
        allowedHosts: cloudHost ? [cloudHost] : [],
        proxy: { '/api': { target: 'http://127.0.0.1:' + apiPort, changeOrigin: false } },
      },
    });
    if (stopping) return frontend.close();
    console.log('ETS IPM TEST ready at ' + origin + ' · tester / ID 9001 · synthetic data only');
  } catch (error) {
    await stop(1);
    throw error;
  }
}
start().catch((error) => {
  console.error(
    error.code === 'EADDRINUSE'
      ? 'Port 5275 is already in use. Check the running TEST instance.'
      : 'TEST startup failed. ' + error.message,
  );
  process.exitCode = 1;
});
