// Account purpose is separate from permission profiles: an administrator may also
// be an engineer, but the dedicated sysadmin account must never book work.
/**
 * Keep the dedicated administration-only account out of allocation/time/capacity, independently of its permission profile.
 */
function isResource(user) {
  return (
    !!user &&
    user.resourceEnabled !== false &&
    String(user.username || user.name)
      .trim()
      .toLowerCase() !== 'sysadmin'
  );
}
module.exports = { isResource };
