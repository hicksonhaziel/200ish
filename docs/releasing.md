# Release 200ish

The Pages workflow deploys only the static build in `web-dist` from `main`. It has no npm credentials. Package publication is a separate, manual maintainer action.

## Review the candidate

1. Confirm the package name, publisher account, version and license with the owner. A missing npm listing does not reserve a name. Keep the source and package license metadata consistent.
2. Use a clean checkout and Node 22.13+. Run `npm ci`, then `npx playwright install chromium` or set `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` to an installed browser.
3. Run `npm publish --dry-run --access public`. The prepublish check runs formatting, builds, Node tests, browser flows and a separate consumer install. Inspect the file list. Keep unrelated examples, project data and private files out.
4. Run `npm pack` and test the resulting file with [one-command setup](mcp.md#one-command-setup) in a fresh Codex profile. Confirm that the SDK example works from another directory and re-running setup preserves the first registration.

## Publish only after owner approval

Use an npm account with [publishing authentication](https://docs.npmjs.com/creating-and-publishing-unscoped-public-packages/). Run `npm login` and `npm whoami` locally. Keep account credentials, verification codes and tokens out of the repo and chat. Check the candidate against the reviewed commit before publishing. Use `npm publish --access public` from that checkout, approve the account challenge and verify the registry version and integrity against the reviewed archive.

## Verify discovery

Check the registry owner and tarball integrity before running a command from npm. For 0.1.0, the intended command **after verification** is `npx --yes 200ish@0.1.0 setup codex`. Test it from an empty folder in a fresh profile. Check all six tools and the SDK result of 2,000 missing before the fix and 10,000 unique afterwards. Then update the README, MCP setup panel, user guides and offline kit together. Keep the local archive and checkout instructions available for development.
