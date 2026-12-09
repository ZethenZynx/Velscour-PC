# Browser regression testing

## Development efficiency

- Standing priority for every task: complete the requested work as quickly as reasonably possible while minimizing token and compute use. Begin promptly; do not increase reasoning effort or spawn agents to accelerate routine work.
- Keep investigation and implementation limited to the request and directly affected systems. Avoid repeated reads or searches, redundant tool calls, unrelated audits, scope expansion, and unnecessary refactoring or documentation.
- Use the simplest reliable, maintainable solution and reuse existing code, assets, fixtures, dependencies, browser installs, and build outputs.
- Run only relevant validation. Text, documentation, artwork, and cosmetic changes do not need new tests unless the change creates a credible regression risk; use existing integrity checks where sufficient.
- Keep final reports concise. Commit and deploy completed work promptly through the stamped Pages workflow.

## Scope tests to risk

- Before committing a browser-facing change, run only the relevant Node and Playwright regressions. Do not run the complete browser suite for every small change.
- Minor text, documentation, or static cosmetic asset changes need only applicable artifact-integrity checks. Every deployment receives one lightweight smoke test against the published build; do not repeat the same smoke test on the pre-deployment artifact when relevant production regressions already exercise it.
- UI changes run the related Node tests and Playwright tests tagged `@ui` (plus `@inventory` or another affected area when applicable).
- When a changed Playwright spec identifies the affected test case, run that exact case against the stamped artifact; use the whole tag group only when the change affects multiple cases or no focused case exists. A clear `Test-Scope: ui` trailer may classify a non-runtime settings/default edit without forcing the full suite; shared runtime and test-infrastructure changes remain full-suite.
- Gameplay, combat, equipment, inventory, and progression fixes run their mapped Node tests and relevant tagged Playwright regressions.
- Performance fixes run dedicated `@performance` coverage separately and serially so other browser work does not distort measurements.
- Major cross-system changes, shared runtime/lifecycle changes, Playwright configuration/dependency/browser-serving changes, and critical game-breaking fixes run the full Node suite and all production Playwright tests. Regression-scope policy edits paired with tests for the changed selection rules run those focused policy tests and the post-deployment smoke. The scheduled weekly workflow runs the full suite.
- A commit message containing `[major]` or `[critical]`, or a body trailer `Test-Scope: full`, explicitly requests full validation. Use `Test-Scope: performance` when a change needs performance coverage beyond path-based selection.
- When automated scope selection misses an affected area, run the additional targeted tests locally and document the selection in the change report; never treat a narrow automatic selection as a reason to omit known relevant coverage.

## Running tests

- Install development dependencies with `npm ci` and install Chromium with `npx playwright install chromium`.
- `npm run test:node` runs all Node regression tests. For a focused standalone regression, run `node tools/tests/<test-file>.mjs`; Node's built-in test files can also be selected with `node --test <file>`.
- `npm run test:browser` runs the complete source browser suite. Use `npx playwright test --grep '@ui'` (or the relevant tag) for a focused source run.
- `npm run test:browser:production:smoke` checks the stamped local Pages artifact. To test selected production cases, set `VELSCOUR_TEST_ARTIFACT=<artifact>` and run `npm run test:browser:production -- --grep '@ui'` (replace the tag with the relevant area).
- `npm run test:browser:production:regular` runs non-performance production regressions serially by default and excludes the live-only `@release-smoke`; CI may shard a full suite across isolated one-worker runners. `npm run test:browser:production:performance` runs performance tests serially. Use both for full production validation.
- For gameplay/UI changes, test the exact stamped artifact produced by `tools/pages_build.py`, not only source files. GitHub Actions performs one lightweight smoke check against the published site after deployment.
- Before pushing, use `tools/tests/select-browser-regressions.mjs` against the intended commit range and run the selected Node/browser scope locally against the same `pages-<commit-sha>` artifact built by `tools/pages_build.py`; pass that artifact through `VELSCOUR_TEST_ARTIFACT` and the production Playwright config. A source-only pass does not replace this check.
- For an isolated loot-filter feature spanning `lootfilter.js`, ground-loot handling, pickup, and world refresh, use `Test-Scope: loot`: run its mapped Node tests and `@loot` production cases, then rely on the deployment live smoke. Keep the full suite for unrelated shared-engine changes; run `@performance` only when performance behavior or files are in scope. The scope selector has a path whitelist and policy regression so this focused exception cannot apply to general world/game edits.
- When a production job fails, inspect its failing job logs and artifact diagnostics before changing code or rerunning. Separate real runtime/performance regressions from stale expectations invalidated by accepted UI changes; update assertions to the current source of truth without relaxing valid thresholds.

## Test isolation and failure review

- Keep browser-test characters and saves isolated in fresh Playwright browser contexts. Never read, write, or delete a developer's real browser save.
- Keep Playwright and browser binaries development/CI-only. Do not include test files or dependencies in the published Pages artifact.
- Keep tests deterministic, focused, and reasonably quick. Reuse test helpers/fixtures; avoid duplicating the same setup and assertion across unit, pre-deployment, and post-deployment tests unless each layer verifies a distinct boundary.
- Preserve failure screenshots, traces, and reports in CI. Review browser page errors and same-origin failed requests; document deliberately excluded third-party requests or coverage gaps.
- Do not weaken or remove meaningful regression coverage to reduce runtime. Select tests by risk and cache dependencies/browser downloads. Keep browser tests serial within each runner to avoid rendering contention. For full critical CI runs only, distribute the complete production browser suite across four isolated runners with one worker each; let Playwright shard individual tests, while keeping performance tests serial on a separate runner. Do not increase local browser workers based on CI results.
- Reuse one commit-stamped production artifact across all pre-deployment browser jobs and deployment; do not rebuild it per shard. Full pre-deployment regressions exclude `@release-smoke` because the live post-deployment smoke is the distinct release-boundary check. Preserve failure screenshots, traces and reports; upload diagnostics only from failed shards.
- Keep ordinary deployments risk-scoped. For full runs, use bounded per-job timeouts sized from observed shard durations and retain the existing five-minute active remote workflow monitoring cap. Review actual workflow logs before changing shard count, retries or timeouts; do not blindly rerun a failed workflow. Node test files run through Node's test runner and can execute independently.
- Every fix for a reproducible browser bug must add or update a focused Playwright regression test that reproduces the failure and verifies the correction.

## Performance engineering

- Profile representative gameplay before optimizing; use wall-clock frame gaps, tail percentiles, and long callbacks alongside average FPS. Do not treat a good average as evidence that freezes are fixed.
- In hot loops, perform cheap bounds, state, and squared-distance rejection before collision, pathfinding, rendering, or asset work. Avoid repeated full-collection scans when a local/indexed query preserves behavior.
- Keep expensive generation, rendering preparation, and UI work bounded or incremental where practical. Reuse transient buffers/resources and keep optional diagnostics low-overhead when recording is off.
- Re-profile the same scenario after each material performance change, and run the dedicated serial `@performance` tests. Report remaining measured spikes and profiler limitations instead of claiming a fix from FPS alone.
- Keep engine callback work, requestAnimationFrame wall-clock gaps, browser long tasks, and presentation timing as distinct measurements. Preserve raw gaps for freeze evidence, but attribute them to game code only when processing measurements support that conclusion.

## Deployment

- Continue using the existing uniquely stamped GitHub Pages build identifier (`pages-<commit-sha>`), and verify the live identifier and update detection after deployment.
- Changes to Playwright configuration, dependency versions, or browser serving require full regression. Test-selection implementation changes require full regression unless matching policy tests cover the changed selection rules; in that case run those policy tests and the live smoke test. Pages workflow orchestration and policy documentation use focused validation plus the live smoke test.
- Keep one implementation commit per task, including its Recent Changes entry. Do not add empty or release-only commits or push the same source again to trigger another Pages run.
- Do not manually rerun, repush, or start a second deployment while the matching Pages workflow is queued or running. The workflow keeps the newest branch deployment and cancels obsolete ones; documentation-only Markdown, AGENTS, docs, and wiki pushes do not publish.
- The five-minute Codex limit applies only to active waiting or polling; it must never be copied into GitHub Actions action inputs, step/job timeouts, cancellation rules, or retries. GitHub Actions must continue independently after Codex stops monitoring. After local validation passes and the implementation is pushed, spend no more than five minutes actively waiting for or polling any matching remote GitHub workflow, including regression tests, performance tests, build processing, artifact registration, Pages publication, and live smoke tests. If the workflow has not completed within that limit, report its current status as pending with the run link. Leave it running independently; do not cancel, rerun, repush, create a duplicate commit, or redeploy to accelerate it. Resume remote checks only after the user asks.
- Report release status using four explicit states: Implemented (the requested change is in source), Validated (the required local and pre-deployment checks passed), Deployed (the Pages deployment succeeded), and Live Verified (the published stamp matches the expected pages-<commit-sha>, live smoke passes, and the requested behavior was checked on the live site). Do not call an assignment complete before every requested state is verified.
- If the five-minute monitoring window ends before deployment succeeds, report IMPLEMENTED — DEPLOYMENT PENDING with the commit, workflow link, expected stamp, current status, and remaining checks. If Pages succeeds but live checks remain, report DEPLOYED — LIVE VERIFICATION PENDING. Describe pending as pending, not as failure. Local production tests alone do not establish live verification.
- After publication, verify the live build stamp, update check, and requested behavior. For a stamp mismatch, investigate cache and update detection before changing game code or starting another deployment. Keep Deploy Pages and live smoke as distinct named steps, preserve failure diagnostics, and report the exact failing step.
- Treat the Pages job's stamped build and single live smoke as the release boundary. Do not rebuild or repeat a successful verification; report the same commit SHA, live `pages-<sha>` identifier, workflow result, and update-check result.
