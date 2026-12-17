function hiddenPassword(label) {
  if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function')
    throw Error(
      'Run in an interactive terminal for hidden password entry, or use --password-stdin with a secure local input source.',
    );
  return new Promise((resolve, reject) => {
    let value = '',
      finished = false;
    const wasRaw = Boolean(process.stdin.isRaw);
    process.stdout.write(label);
    const finish = (error) => {
      if (finished) return;
      finished = true;
      process.stdin.off('data', read);
      process.stdin.off('end', ended);
      process.stdin.setRawMode(wasRaw);
      process.stdin.pause();
      process.stdout.write('\n');
      error ? reject(error) : resolve(value);
    };
    const ended = () => finish(Error('Password input ended; no records changed.'));
    function read(chunk) {
      for (const c of chunk.toString('utf8')) {
        if (c === '\u0003') {
          finish(Error('Cancelled; no records changed.'));
          return;
        }
        if (c === '\r' || c === '\n') {
          finish();
          return;
        }
        if (c === '\u007f' || c === '\b') value = Array.from(value).slice(0, -1).join('');
        else if (c >= ' ') value += c;
        if (Buffer.byteLength(value) > 4096) {
          finish(Error('Password input is too long.'));
          return;
        }
      }
    }
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on('data', read);
    process.stdin.once('end', ended);
  });
}
module.exports = hiddenPassword;
