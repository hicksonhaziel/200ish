# Release 200ish

Vercel builds the static playground from `main`. GitHub Pages redirects legacy links. Publish the npm package separately, then push the versioned web commands after the registry serves the new archive.

## Build and review

1. Set the new version with `npm version <version> --no-git-tag-version`. The web commands and MCP server use the package version. Update example commands in the README, local guide and MCP guide.
2. Use Node.js 22.13+ in a clean checkout. Run `npm ci` and `npx playwright install chromium`, or point `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to an installed browser.
3. Run `npm run kit` and `npm run screenshots`. Review the screenshots, social preview, offline HTML and generated SDK traces.
4. Run `npm run check` and `npm run test:package`. This covers both SDK and SDK-free consumer projects. Run `npm pack --json` and keep its integrity value. Inspect the file list for the lab HTML, examples, declarations, licenses and any unintended files.
5. Install the exact archive and the pinned Solami peer in an empty project. Start `200ish lab` and check that the footer shows the intended release. Run a failing scan, a clean restart and both copied example commands from a separate directory. Test `setup codex` in an isolated profile and confirm that a second setup preserves its settings.

## Publish with the owner's authorization

Confirm `npm whoami` matches a maintainer on the public registry. Follow [npm's publishing authentication guide](https://docs.npmjs.com/creating-and-publishing-unscoped-public-packages/). Keep account credentials and verification codes out of the repo and chat.

For a reviewed archive run `npm publish ./200ish-<version>.tgz --access public --dry-run`, then repeat without `--dry-run`. Publishing a tarball skips the source checkout's lifecycle checks, so complete those tests before packing.

## Verify discovery

Compare the registry's `dist.integrity`, version and latest tag with the reviewed archive. Start the lab using the README command in a fresh directory with an empty npm cache. Test `npx --yes 200ish@<version> setup codex` with a fresh home and Codex profile. Verify six tools and the page 3 SDK example with 2,000 missing IDs before recovery and 10,000 unique IDs afterwards. Check the deployed installation buttons and offline kit.
