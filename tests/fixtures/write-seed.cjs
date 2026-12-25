const crypto = require('node:crypto');
const fs = require('node:fs');

// Only give the disposable fixture the login expected by the regression suite.
// Never change the source seed, overwrite an existing file or set a server default.
function writeTestSeed(source, destination) {
  const db = JSON.parse(fs.readFileSync(source, 'utf8'));
  const admin = db.users.find(user => user.name === 'Stephan');
  if (!admin || admin.passwordHash || admin.passwordSalt) throw Error('Unexpected test seed');
  admin.passwordSalt = crypto.randomBytes(16).toString('hex');
  admin.passwordHash = crypto.scryptSync('Testing', admin.passwordSalt, 64).toString('hex');
  fs.writeFileSync(destination, JSON.stringify(db), {flag: 'wx', mode: 0o600});
}

module.exports = {writeTestSeed};
