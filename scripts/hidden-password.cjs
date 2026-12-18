const { emitKeypressEvents } = require('node:readline');

function hiddenPassword(
  label,
  { input = process.stdin, output = process.stdout, mask = false } = {},
) {
  if (!input.isTTY || typeof input.setRawMode !== 'function')
    throw Error('Run this command in an interactive terminal for private password entry.');
  return new Promise((resolve, reject) => {
    let value = '',
      finished = false;
    const wasRaw = Boolean(input.isRaw);
    const finish = (error) => {
      if (finished) return;
      finished = true;
      input.off('keypress', read);
      input.off('end', ended);
      input.pause();
      input.setRawMode(wasRaw);
      output.write('\n');
      error ? reject(error) : resolve(value);
    };
    const ended = () => finish(Error('Password input ended; no records changed.'));
    function read(c, key) {
      if (c === '\u0003' || c === '\u0004') return finish(Error('Cancelled; no records changed.'));
      if (c === '\r' || c === '\n') return finish();
      if (c === '\u0016' && mask) {
        output.write(
          '\nCtrl+V did not paste text. Type directly or use the terminal Paste menu.\n',
        );
        output.write(label + '*'.repeat(Array.from(value).length));
        return;
      }
      if (key.name === 'backspace') {
        if (value) {
          value = Array.from(value).slice(0, -1).join('');
          if (mask) output.write('\b \b');
        }
        return;
      }
      // Ignore navigation keys, escape sequences and bracketed-paste delimiters.
      if (!c || key.ctrl || key.meta || c < ' ') return;
      value += c;
      if (Buffer.byteLength(value) > 4096) return finish(Error('Password input is too long.'));
      if (mask) output.write('*');
    }
    input.setRawMode(true);
    emitKeypressEvents(input);
    input.on('keypress', read);
    input.once('end', ended);
    output.write(label);
    input.resume();
  });
}
module.exports = hiddenPassword;
