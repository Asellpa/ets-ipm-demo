// Exercise an extracted, trusted release without Azure access or a real account.
// TLS terminates on loopback, modelling a single App Service front end.
const assert = require('node:assert/strict');
const { fork, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { randomBytes } = require('node:crypto');
const http = require('node:http');
const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { setTimeout: delay } = require('node:timers/promises');
const { chromium } = require('playwright');

async function verify(archive) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ipm-azure-qa-')));
  const dir = path.join(home, 'release');
  fs.mkdirSync(dir);
  let api, ingress, browser;
  async function stop() {
    if (api && api.exitCode === null && !api.signalCode) {
      api.kill('SIGTERM');
      await once(api, 'exit');
    }
  }
  try {
    const files = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' }).trim().split('\n');
    for (const file of files) {
      assert.match(
        file,
        /^\.\/(?:[\w-]+\.(?:js|cjs)|azure-dev-release\.json|production\/(?:[\w-]+\.cjs)?|react\/(?:dist\/(?:index\.html|licenses\/(?:inter-OFL\.txt)?|assets\/(?:[\w-]+\.(?:woff2|js|css))?)?)?)?$/,
      );
    }
    execFileSync('tar', ['-xzf', archive, '-C', dir]);
    const dev = require(path.join(dir, 'launch.cjs'));
    const { revision } = require(path.join(dir, 'azure-dev-release.json'));
    const config = dev.settings(
      {
        WEBSITE_SITE_NAME: 'ets-ipm-dev-example',
        WEBSITE_HOSTNAME: 'ets-ipm-dev-example-abc.westus3-01.azurewebsites.net',
      },
      home,
    );
    const password = randomBytes(24).toString('hex');
    dev.initialise(config, password);
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-days',
        '1',
        '-subj',
        '/CN=localhost',
        '-keyout',
        'key.pem',
        '-out',
        'cert.pem',
      ],
      { cwd: home, stdio: 'ignore' },
    );
    const port = await reservePort();
    const origin = 'http://127.0.0.1:' + port;
    ingress = https.createServer(
      {
        key: fs.readFileSync(path.join(home, 'key.pem')),
        cert: fs.readFileSync(path.join(home, 'cert.pem')),
      },
      (req, res) => {
        const upstream = http.request(
          origin + req.url,
          { method: req.method, headers: req.headers },
          (response) => {
            res.writeHead(response.statusCode, response.headers);
            response.pipe(res);
          },
        );
        upstream.on('error', () => {
          res.writeHead(503);
          res.end();
        });
        req.pipe(upstream);
      },
    );
    ingress.listen(0, '127.0.0.1');
    await once(ingress, 'listening');
    config.origin = 'https://127.0.0.1:' + ingress.address().port;
    async function start() {
      dev.check(config);
      api = fork(path.join(dir, 'server.js'), [], {
        cwd: dir,
        env: { ...dev.childSettings(config, port, revision), HOST: '127.0.0.1' },
        execArgv: [],
      });
      for (let n = 0; n < 100; n++) {
        const ready = await fetch(origin + '/health/ready').catch(() => null);
        if (ready?.ok) break;
        assert.equal(api.exitCode, null);
        await delay(100);
      }
      assert.equal((await fetch(origin + '/health/ready')).status, 200);
      assert.equal((await (await fetch(origin + '/health/live')).json()).revision, revision);
    }
    await start();
    const post = (route, data, headers = {}) =>
      fetch(origin + '/api/' + route, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(data),
      });
    const credentials = { user: 'azuredev', id: '9101', password };
    const headers = { Origin: config.origin };
    assert.equal((await post('login', credentials)).status, 403);
    assert.equal((await post('login', credentials, { Origin: 'https://other.invalid' })).status, 403);
    assert.equal((await post('login', { ...credentials, password: 'incorrect' }, headers)).status, 401);
    assert.equal((await fetch(origin + '/api/bootstrap')).status, 401);
    const index = await fetch(origin + '/');
    assert(index.headers.has('content-security-policy'));
    const html = await index.text();
    assert.match(html, /ETS IPM · Azure DEV/);
    for (const route of [
      '/db.json',
      '/data/db.json',
      '/server.js',
      '/production/config.cjs',
      '/azure-dev-release.json',
    ])
      assert.equal(await (await fetch(origin + route)).text(), html);

    browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
    const context = await browser.newContext({ ignoreHTTPSErrors: true });
    const page = await context.newPage();
    await page.route('**/*', (route) =>
      new URL(route.request().url()).origin === config.origin ? route.continue() : route.abort(),
    );
    page.setDefaultTimeout(12000);
    async function login() {
      await page.goto(config.origin);
      await page.getByText(/Azure DEV · Use synthetic/).waitFor();
      await page.getByLabel('Username', { exact: true }).fill(credentials.user);
      await page.getByLabel('User ID', { exact: true }).fill(credentials.id);
      await page.getByLabel('Password', { exact: true }).fill(password);
      await page.getByRole('button', { name: 'Sign in', exact: true }).click();
      await page.locator('#page-heading').waitFor();
      await page.getByText('Azure DEV · Synthetic data only', { exact: true }).waitFor();
    }
    await login();
    const cookie = (await context.cookies()).find((c) => c.name === '__Host-ets_azure_dev');
    assert(cookie?.secure && cookie.httpOnly && cookie.sameSite === 'Lax');
    headers.Cookie = cookie.name + '=' + cookie.value;
    for (const endpoint of ['admin/users', 'users', 'import', 'demo/clear-records'])
      assert.equal((await post(endpoint, {}, headers)).status, 403, endpoint);
    assert.equal(
      (
        await post(
          'feedback',
          {
            type: 'Question',
            description: 'Synthetic question',
            screenshot: {
              mime: 'image/png',
              data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
            },
          },
          headers,
        )
      ).status,
      403,
    );
    const button = (name) => page.getByRole('button', { name, exact: true });
    await button('Project Register').click();
    await button('+ New project').click();
    await page.getByLabel('Project type', { exact: true }).selectOption('internal_eer');
    const title = 'Synthetic restart check';
    await page.getByLabel('Record name (optional)').fill(title);
    await button('Save project').click();
    await page.getByRole('dialog', { name: 'Project: ' + title, exact: true }).waitFor();
    await page.goto('about:blank');
    await stop();
    await start();
    assert.equal((await fetch(origin + '/api/bootstrap', { headers })).status, 401);
    await login();
    await button('Project Register').click();
    await page.getByText(title, { exact: true }).first().waitFor();
    console.log(
      'PASS',
      revision,
      'archive, React, secure cookie, permissions, project creation, restart and session expiry',
    );
  } finally {
    await browser?.close();
    ingress?.close();
    await stop();
    fs.rmSync(home, { recursive: true, force: true });
  }
}
async function reservePort() {
  const listener = http.createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise((resolve) => listener.close(resolve));
  return port;
}
verify(process.argv[2]).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
