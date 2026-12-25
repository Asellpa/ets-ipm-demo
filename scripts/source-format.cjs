/** Format owned application sources without walking operator data, backups or generated files. */
const fs = require('node:fs');
const path = require('node:path');
const prettier = require('../react/node_modules/prettier');

const root = path.resolve(__dirname, '..');
const write = process.argv.includes('--write');

function collect(directory, pattern) {
  return fs.readdirSync(path.join(root, directory), { withFileTypes: true }).flatMap((entry) => {
    const relative = path.join(directory, entry.name);
    return entry.isDirectory()
      ? collect(relative, pattern)
      : pattern.test(entry.name)
        ? [relative]
        : [];
  });
}

async function main() {
  const config = JSON.parse(fs.readFileSync(path.join(root, 'react/.prettierrc.json'), 'utf8'));
  const files = [
    ...fs.readdirSync(root).filter((file) => file.endsWith('.js')),
    ...collect('production', /\.cjs$/),
    ...collect('scripts', /\.cjs$/),
    ...collect('public', /\.(js|css)$/),
    ...collect('react/src', /\.(ts|tsx|css|json)$/),
  ].sort();
  let changed = 0;

  for (const relative of files) {
    const file = path.join(root, relative);
    const source = fs.readFileSync(file, 'utf8');
    const formatted = await prettier.format(source, { ...config, filepath: file });
    if (source === formatted) continue;
    changed++;
    if (write) fs.writeFileSync(file, formatted);
    else console.error('Formatting required: ' + relative);
  }

  console.log(
    `${files.length} application source files checked; ${changed} ${write ? 'formatted' : 'need formatting'}.`,
  );
  if (!write && changed) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
