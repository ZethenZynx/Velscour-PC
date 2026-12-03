# Browser regression testing

- For browser-facing gameplay or UI changes, run relevant existing Node tests and Playwright regressions before committing.
- When fixing a reproducible browser bug, add or update a Playwright test that reproduces the failure and verifies the correction.
- Keep test characters and saves isolated in fresh Playwright browser contexts. Never read, write, or delete a developer's real browser save.
- Run `npm ci`, `npx playwright install chromium`, then `npm run test:browser` for source testing. Release checks should exercise the stamped artifact with `VELSCOUR_TEST_ARTIFACT=<artifact> npm run test:browser:production`.
- Playwright and browser binaries are development/CI dependencies only. Keep test files and dependencies out of the published Pages artifact.
- Browser tests should be deterministic, focused, and reasonably quick. Preserve failure screenshots, traces, and reports in CI.
- Review page errors and same-origin failed requests; document deliberately excluded third-party requests or coverage gaps.
