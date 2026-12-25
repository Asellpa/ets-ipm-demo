const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PassThrough } = require('node:stream');
const { setImmediate: nextTurn } = require('node:timers/promises');
const hiddenPassword = require('../scripts/hidden-password.cjs');
const { promptTestPassword } = require('../scripts/staging-data.cjs');

function terminal() {
  const input = new PassThrough();
  input.isTTY = true;
  input.setRawMode = (enabled) => {
    input.isRaw = enabled;
  };
  let screen = '';
  const output = {
    write: (text) => {
      screen += text;
    },
  };
  const send = async (text) => {
    input.write(text);
    await nextTurn();
  };
  return { input, output, send, screen: () => screen };
}

test('TEST distinguishes a shortcut, missing input and short input before asking for confirmation', async () => {
  const { input, output, send, screen } = terminal();
  const result = promptTestPassword(input, output);
  const value = randomUUID().replaceAll('-', '').slice(0, 12);
  await send('\u0016\r');
  assert.match(screen(), /Ctrl\+V did not paste/);
  assert.match(screen(), /No characters received/);
  await send(' ' + value.slice(0, 11) + ' \r');
  assert.match(screen(), /at least 12 characters/);
  assert.doesNotMatch(screen(), /Confirm TEST password/);
  // Terminal paste boundaries and arrow keys must not become part of the password.
  await send('\x1b[200~' + value + '\x1b[201~\x1b[Ax\b\r');
  assert.ok(screen().includes('*'.repeat(13) + '\b \b'));
  assert.match(screen(), /Confirm TEST password/);
  await send(value + '\r');
  assert.ok((await result) === value);
  assert.ok(!screen().includes(value.slice(0, 11)));
  assert.equal(input.isRaw, false);
  assert.equal(input.listenerCount('keypress'), 0);
});

test('TEST retries mismatches privately and cancellation restores the terminal', async () => {
  const { input, output, send, screen } = terminal();
  const value = randomUUID();
  const result = promptTestPassword(input, output);
  await send(value + '\r');
  await send('\r');
  assert.match(screen(), /No confirmation received/);
  await send(value + '\r');
  await send(value + 'x\r');
  assert.match(screen(), /Passwords did not match/);
  assert.ok(!screen().includes(value));
  const cancelled = assert.rejects(result, /Cancelled/);
  await send('\u0003');
  await cancelled;
  assert.equal(input.isRaw, false);
  assert.equal(input.listenerCount('keypress'), 0);
});

test('diagnostic prompts still hide all input including its length', async () => {
  const { input, output, send, screen } = terminal();
  const result = hiddenPassword('Existing password: ', { input, output });
  const value = randomUUID() + 'é';
  const bytes = Buffer.from(value);
  await send(bytes.subarray(0, -1));
  await send(bytes.subarray(-1));
  await send('\n');
  assert.ok((await result) === value);
  assert.equal(screen(), 'Existing password: \n');
});
