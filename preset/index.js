// The bundle package itself is not mounted as a plugin by cordis.patch.yml;
// its `./persona` export is what the learning preset references. Re-exporting
// keeps the package importable for inspection and manual checks.
export { apply, inject, name } from './persona/index.js'
