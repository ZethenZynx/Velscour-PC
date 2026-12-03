# Playwright browser tests

Playwright is a development-only dependency. It does not load in the game; package files, browser binaries, tests, and reports are excluded from the GitHub Pages artifact.

## Setup and commands

Use Node.js 20 or newer and npm:

```sh
npm ci
npx playwright install chromium
npm run test:browser
```

The suite uses a fresh browser context and serves the checkout under `/Velscour-PC/`, so its temporary character and localStorage save cannot affect a player's real profile.

For release testing, first create the same stamped artifact used by Pages, then run:

```sh
VELSCOUR_TEST_ARTIFACT=/path/to/stamped-site npm run test:browser:production
```

In PowerShell set `$env:VELSCOUR_TEST_ARTIFACT='C:\path\to\stamped-site'`. The live smoke test accepts `PLAYWRIGHT_BASE_URL` and runs with `npm run test:browser:live`.

`npm run test:browser:perf` selects frame timing probes; `npm run test:browser:keep` runs the isolated Tessariel's Keep performance probe. JSON attachments record frame percentiles, long tasks, and observed UI mutations; these are comparative diagnostics, not a hardware-independent performance SLA.

The runner prints specs and errors. `test-results/` contains failure screenshots, video, and traces; `playwright-report/` contains the HTML report (`npx playwright show-report playwright-report`). GitHub Actions uploads both as `playwright-diagnostics`, including failures.

Initial coverage includes title/build startup and local assets, update checking, isolated hero creation/selection/loading/saving, core HUD windows, right-click equipment, town frame timing and UI mutations, Tessariel's Keep idle/open-interface performance, and live Pages startup/build detection. Exhaustive merchant and quest reward cases, all portal/environment permutations, every gear family, and Customize UI drag/scale persistence still need deterministic fixtures; add focused tests as those fixtures or regressions are addressed.
