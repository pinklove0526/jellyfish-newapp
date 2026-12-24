# End-to-end checks

Playwright (`@playwright/test`, Chromium only) tests that drive the running
Spring Boot app in a real browser. This folder has its own `package.json`.

What is covered: every tile renders and opens its detail panel, tile actions,
the Tasks -> Calendar event-bus demo, the Runtime graph and Deployed apps tiles,
a 390 px mobile layout, and the failure paths. The failure paths (a module that
hangs, 404s, has no `mount()`, a `detail()` or action that throws, a failed
`/api/manifest`) are injected from the tests with `page.route()`; the app is
never modified.

`tile-versions.spec.js` covers the versions of the weather tile: v1 by default, v2
through the override, and v2 falling back to v1. It needs a second instance of the
app with the override set. Without `OVERRIDE_BASE_URL` those tests are skipped
locally and fail in CI.

`server-status.spec.js` does the same for the Server status tile's v2, with a third
instance and `SERVER_V2_BASE_URL`. It answers `/api/server-status` from the test and
uses Playwright's fake clock, so the real intervals are tested without waiting.

## Run locally

```bash
mvn -B clean verify -Dgit.sha=$(git rev-parse HEAD)
java -jar target/jellyfish-newapp-*.jar --server.port=8080 &
MFE_VERSIONOVERRIDES_WEATHER=v2 java -jar target/jellyfish-newapp-*.jar --server.port=8081 &
MFE_VERSIONOVERRIDES_SERVER=v2 java -jar target/jellyfish-newapp-*.jar --server.port=8082 &

cd e2e
npm ci
npx playwright install chromium     # once
OVERRIDE_BASE_URL=http://localhost:8081 SERVER_V2_BASE_URL=http://localhost:8082 npx playwright test
npx playwright show-report          # after a failure
```

Set `BASE_URL` if the app is not on `http://localhost:8080`. Set
`E2E_EXPECTED_SHA` to also assert the commit baked into the build.

CI (`e2e` job in `.github/workflows/ci.yml`) runs the same tests against the jar
built by the `build` job and uploads the HTML report, traces and screenshots when
a check fails.
