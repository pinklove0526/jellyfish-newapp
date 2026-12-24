# jellyfish-newapp

[![CI](https://github.com/pinklove0526/jellyfish-newapp/actions/workflows/ci.yml/badge.svg?branch=develop)](https://github.com/pinklove0526/jellyfish-newapp/actions/workflows/ci.yml?query=branch%3Adevelop)
[![Deploy](https://github.com/pinklove0526/jellyfish-newapp/actions/workflows/ci.yml/badge.svg?branch=staging&event=push)](https://github.com/pinklove0526/jellyfish-newapp/actions/workflows/ci.yml?query=branch%3Astaging)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue.svg)](LICENSE)

A Windows 8 "Metro"-style Start screen served by Spring Boot, and a small
**micro-frontend (MFE) concept lab**: a place to try out the moving parts of a
micro-frontend architecture with no framework and no bundler, just Spring MVC,
vanilla JavaScript and [w3.css](https://www.w3schools.com/w3css/).

> **Status:** every micro-frontend feature in the table below is built. The
> manifest endpoint, its validation and the home page have MockMvc and unit tests
> (`mvn verify`), and the browser side (every tile, the failure paths, the
> diagnostics tiles, the mobile layout) has Playwright end-to-end tests in
> [`e2e/`](e2e/README.md).

> **Production** is the Spring Boot app on a Render free web service, deployed
> from `staging`. A second free service, the dev site, is deployed from `develop`.
> See [Deployment (Render)](#deployment-render).

## Micro-frontend concept mapping

| Concept | In this project | Status |
|---|---|---|
| **Shell** | `static/js/main.js`: fetches the manifest, renders a frame per enabled tile, loads each tile, and owns the detail panel and status bar | built |
| **Manifest** | `GET /api/manifest` lists each tile's id, title, versions, active version, module URL and enabled flag (plus group, size and colour), read from `mfe.tiles` in `application.yml` and validated at startup | built |
| **Independently loaded remotes** | Each tile is an ES module under `static/tiles/<id>/v1/`, loaded with dynamic `import()` and exposing `mount(el, ctx)` / `unmount()` (and an optional `detail()`) | built |
| **Versioned paths** | Tiles are served from `/tiles/<id>/v1/...`; each tile shows its version, and the detail panel shows its module path | built |
| **Independent release and rollback** | One environment variable switches one tile to another version; if that version fails to load, the shell falls back to the default (see [Releasing and rolling back a tile](#releasing-and-rolling-back-a-tile)) | built |
| **Cross-tile messaging** | A tiny `CustomEvent` bus (`static/js/bus.js`, handed to tiles as `ctx.bus`); the Tasks tile publishes `tasks:changed` and the Calendar tile shows it | built |
| **Fault isolation** | Each tile loads, renders its detail panel and runs its actions inside its own `try/catch`, and loading times out after 5 s. A tile that throws, hangs or 404s, with no other version to fall back to, becomes an "unavailable" frame (the Broken demo tile always does) and the rest keep running | built |
| **Runtime graph** | The Runtime graph tile draws shell → manifest → tiles with live/failed/fallback status and the running version, from the `shell:runtime` snapshot the shell publishes on the bus | built |
| **Deployed apps** | The Deployed apps tile lists each tile's running version, status (including fallback) and module path, plus the app version, git SHA and build time that `/api/manifest` reports | built |

## Writing a tile

A tile is `static/tiles/<id>/v<major>/index.js` plus an entry in `mfe.tiles` in
`application.yml`, which lists the tile's `versions` and its `default-version`.
The module exports:

```js
export function mount(el, ctx) {}   // render into el, start timers
export function unmount() {}        // stop timers, unsubscribe from the bus
export function detail() {}         // optional: { body, actions: [{ label, onClick }] }
```

`ctx` is `{ id, title, version, setStatus(message), flip(el, text), bus }`.
`detail()` may also return a DOM `node` to show in the panel.
`ctx.bus.emit(type, detail)` and `ctx.bus.on(type, handler, { replay })` carry
cross-tile messages; name events `<tile-id>:<what-happened>`. `replay: true`
delivers the last event to a tile that starts after the publisher.

## Releasing and rolling back a tile

Every version of a tile stays in the app, and the manifest says which one is
active: the tile's `default-version`, unless an override names another. Weather
has `v1` (default) and `v2` (adds a short simulated forecast).

**Release a new version**

1. Add `static/tiles/weather/v2/index.js`. Do not change `v1`.
2. Add `v2` under the tile's `versions` in `application.yml` and leave
   `default-version: v1`. Merge and deploy as usual. Nothing changes for users.
3. Switch it on with an environment variable on the Render service, the dev site
   first:

   ```
   MFE_VERSIONOVERRIDES_WEATHER=v2
   ```

   There is **no underscore between `VERSION` and `OVERRIDES`**. Spring Boot
   drops the dash of `mfe.version-overrides`, and silently ignores
   `MFE_VERSION_OVERRIDES_WEATHER`.
4. In Render, choose **Save and deploy**. It restarts the app from the existing
   build, so the git SHA stays the same.
5. Check it: the log has `Tile 'weather' is overridden: active version 'v2'`, and
   `/api/manifest` shows `"activeVersion":"v2"`. Pages that are already open keep
   the old version until they are reloaded.

**Roll back:** delete the variable (or set it to `v1`) and choose **Save and
deploy** again. No code change, no build, and no other tile is touched.

**Make it permanent:** change `default-version` to `v2` in `application.yml`,
deploy, then delete the variable. A tile on its default version has nothing to
fall back to.

**When something is wrong**

- *The override names an unknown tile or version:* the app starts, logs a `WARN`
  with the valid names, and uses the default.
- *The active version does not load* (404, longer than 5 s, no `mount()`, or
  `mount()` throws): the shell cleans up and loads the default version in that
  browser. The tile, the Runtime graph and Deployed apps say "fallback". If the
  default fails too, the tile is "unavailable". This does not catch a version that
  loads but misbehaves: roll that back.
- *`MFE_VERSIONOVERRIDES` without a tile name* is not a valid map, and the app
  does not start. Render then keeps the previous deploy running.
- *A tile id with a dash* cannot be named in an environment variable (`MY_TILE`
  becomes `my.tile`). No tile has one today.

**Render and Auto-Deploy off:** setting an override with **Save and deploy**
works with Auto-Deploy off, confirmed on this project's Render service by the
repository owner. Render's
[documentation](https://render.com/docs/configure-environment-variables) lists
the choices ("Save, rebuild, and deploy", "Save and deploy", "Save only") but does
not mention Auto-Deploy there. It does say that a plain *Restart* does
[not pick up](https://render.com/docs/deploys#restarting-a-service) changed
variables, and that a changed *environment group* redeploys only services that
have auto-deploy on. So set the variable on the service, not in a group. Which
commit "Save, rebuild, and deploy" builds is not stated; avoid it here.

## Server status tile

`v1` (default) shows simulated numbers. `v2` shows real ones from the server.
Enable it like any other version (see above):

```
MFE_VERSIONOVERRIDES_SERVER=v2
```

**Endpoint:** `GET /api/server-status`, sent with `Cache-Control: no-store`:

```json
{"uptimeMs": 11520000, "heapUsedBytes": 52428800, "heapMaxBytes": 259522560,
 "liveThreadCount": 23, "availableProcessors": 1, "timestamp": "2026-01-02T03:04:05.678Z"}
```

It is public, also while the tile is on `v1`, so it returns these six fields and
nothing that identifies the machine or its configuration. A test fails if a field
is added. It logs one line at startup and nothing per request.

**States:** *loading* (no answer yet), *data*, *stale* (the last request failed;
the last good values stay, with their time) and *error* (never had an answer). The
tile keeps retrying and recovers by itself. A failing endpoint is never a version
fallback; that is only for a tile version that does not load.

**Polling and the free hours:** every request keeps a free Render instance awake,
and both sites share the monthly hours. So the tile

- asks every 30 seconds, never twice at once, and gives up on a request after 10;
- pauses while the browser tab is hidden;
- stops after 5 minutes without mouse, touch or keyboard input on the page, and
  continues only with **Resume updates** in its panel. Render then spins the
  service down 15 minutes after the last request, if nothing else calls it.

After a spin-down, the first request after resuming can take longer than 10
seconds. The tile then shows *stale* and catches up on a later try.

## Run locally

Requires JDK 17 and Maven.

```bash
mvn spring-boot:run
```

Then open <http://localhost:8080>. Run the build and tests with `mvn verify`.
This is the same app that runs in production.

To try another tile version: `MFE_VERSIONOVERRIDES_WEATHER=v2 mvn spring-boot:run`.

## Branch flow

```text
master -> feature branch -> PR to develop (test on the dev site)
              |
              +-----------> PR to staging, squash merge (production release)
                                 |
                                 +-> fast-forward master -> merge master into develop
```

| Branch | What it is for |
|---|---|
| feature branches | One change each, cut from the latest `master`. Kept until the change is released. |
| `develop` | Testing only. **A merge to `develop` deploys the dev site.** It is never merged into `staging`, `master` or a feature branch. |
| `staging` | The production branch. It receives one squashed commit per release, from a feature branch, and **a merge to `staging` deploys production** (see [Deployment (Render)](#deployment-render)). |
| `master` | The default branch and the base for new work: the last released `staging` commit. Nothing deploys from it. |

> **Naming quirk:** the branch is called `staging`, but this is not a
> pre-production stage. The site that `staging` produces *is* production
> (GitHub Environment `render`). The dev site comes from `develop` (GitHub
> Environment `render-dev`).

To release a change:

1. Cut a feature branch from the latest `master`.
2. Open a PR from it to `develop`. When CI is green, merge it with a merge
   commit, then test the change on the dev site. Make fixes on the feature
   branch and open another PR to `develop`.
3. Open a PR from the **same feature branch** to `staging`. When CI is green,
   **squash merge** it. That push runs the pipeline again on the new commit and
   deploys it to production.
4. The owner fast-forwards `master` to `staging`, once `render-deploy` has passed:

   ```bash
   git fetch origin
   git push origin origin/staging:master
   ```

   Do not use a pull request for this: GitHub would add a merge commit that
   `staging` does not have, and the next fast-forward would be rejected.
5. The owner merges `master` into `develop` with a merge commit. This deploys the
   dev site again.

The owner opens and merges the PRs to `staging`, and does steps 4 and 5.

**If the PR to `develop` has conflicts,** do not use GitHub's "Update branch" or
"Resolve conflicts" there: both merge `develop` into the feature branch, and the
next release would then carry untested or unreleased work to production. Instead,
cut a temporary branch from `develop`, merge the feature branch into it, resolve
the conflicts there and open the PR to `develop` from that branch.

## Build and deploy

- **Container:** the `Dockerfile` builds the jar with Microsoft Build of
  OpenJDK 17 and Maven, and runs it on the OpenJDK 17 distroless image as a
  non-root user, listening on `$PORT` (8080 when unset). CI builds and
  smoke-tests it; Render builds its own copy from the same file.
- **Render:** production and the dev site; see [Deployment (Render)](#deployment-render).
- **Build info:** `/api/manifest` includes the app version, build time and the
  git SHA the build was made from. Pass the SHA with `-Dgit.sha=<sha>` for Maven
  or `--build-arg GIT_SHA=<sha>` for `docker build`; without `GIT_SHA`, the
  image build uses `RENDER_GIT_COMMIT`. With neither it shows `unknown`.
- **CI** (`.github/workflows/ci.yml`) has seven jobs:
  - `build`: `mvn verify` inside the OpenJDK 17 image.
  - `container-image`: builds the image and smoke-tests it at Render free
    limits (512 MB, 0.1 CPU).
  - `sbom`: [BomLens](https://github.com/sktelecom/bomlens) generates an SBOM,
    notice, and security and license reports (uploaded as the `sbom`
    artifact). Vulnerabilities are report-only; a known malicious package
    fails the job.
  - `scripts`: self-tests the post-deploy smoke test, the Render trigger and the
    branch-to-environment mapping.
  - `e2e`: runs the Playwright tests in [`e2e/`](e2e/README.md) (Chromium only)
    against the jar built by `build`. On failure the HTML report, traces and
    screenshots are uploaded as the `e2e-report` artifact.
  - `render-target`: on a push to `staging` or `develop`, picks the GitHub
    Environment to deploy to.
  - `render-deploy`: deploys to it, after the six jobs above passed on that same
    commit. Both are skipped on pull requests.

  Pull requests to `develop`, `staging` and `master` run the first five. Pushes to
  `develop` and `staging` run all seven. A push to `master` runs nothing.

## Deployment (Render)

Two [Render](https://render.com) **free** web services run the real Spring MVC
app, built from the `Dockerfile`:

| | Production | Dev site |
|---|---|---|
| Deployed on a push to | `staging` | `develop` |
| GitHub Environment | `render` | `render-dev` |
| Settings missing | the job fails | the deploy is skipped with a warning |

- **It sleeps when idle.** A free service spins down after 15 minutes without
  inbound traffic. The next request wakes it, which Render puts at about one
  minute; browsers see a loading page meanwhile
  ([Render: free](https://render.com/docs/free)). Whether that minute includes
  Spring Boot's start (30 to 60 s at 0.1 CPU in local tests) is unconfirmed.
- **Limits** ([Render: free](https://render.com/docs/free),
  [build pipeline](https://render.com/docs/build-pipeline)): 512 MB RAM and
  0.1 CPU; 750 instance hours per workspace per month, after which free services
  are suspended until the next month; no persistent disk; Render may restart it
  at any time; on a Hobby workspace, 500 build minutes per month. Render says not
  to use free instances for production applications.
- **Both services share those hours and minutes** if they are in the same Render
  workspace. A month has up to 744 hours, so 750 cover one service that never
  sleeps, not two. If the hours run out, Render suspends **both**, production
  included. If the build minutes run out and there is no payment method (or the
  spend limit is reached), neither can deploy until the next month. Every merge to
  `develop` or `staging` uses build minutes, and one release has at least three
  of them (steps 2, 3 and 5 of the [branch flow](#branch-flow)), so do not keep the dev site awake with a
  pinger.

### How a deploy happens

`render-deploy` calls the service's
[deploy hook](https://render.com/docs/deploy-hooks) with `ref=<commit SHA>`, so
Render builds the commit CI tested, not whatever is newest. It then polls
`/api/manifest` for up to 15 minutes until it answers HTTP 200 with
`build.gitSha` equal to that commit. The log names which of the two checks is
failing. Render keeps serving the previous version until the new one passes its
health check. Deploys to one environment never overlap; the two environments do
not wait for each other.

The SHA reaches the image because Render passes a service's environment
variables to Docker builds as build arguments, and sets `RENDER_GIT_COMMIT`
([Docker](https://render.com/docs/docker),
[default variables](https://render.com/docs/environment-variables)). The docs
do not say that this default variable is passed as a build argument; the first
deploy (2026-12-23) showed that it is, and that with `ref` it holds the
requested commit.

### Why a `develop` push cannot reach production

Both sites use the same job and the same setting names, so the environment
decides which hook is called:

1. `.github/scripts/render-target.sh` holds the only mapping: `staging` ->
   `render`, `develop` -> `render-dev`, anything else is refused. GitHub gives a
   job the secrets of its own environment only.
2. GitHub falls back to a **repository or organization secret** of the same name
   when an environment has none. `render-target` runs without an environment, so
   it sees exactly those; if it finds one, the dev site is not deployed.
3. Before the hook is called, the script checks again that the branch and the
   environment belong together.

`render-target.test.sh` tests all three. Two things remain with the owner:
restrict `render` to the `staging` branch (below), which also stops a changed
workflow on another branch, and do not paste production's hook URL into
`render-dev`. CI cannot detect that.

### One-time setup (you do this)

Do this once per service. In Render:

1. New **Web Service** from this repository, language **Docker**, branch
   `staging` (production) or `develop` (dev), compute plan **Free**.
2. **Auto-Deploy: Off.** Otherwise Render deploys on push without waiting for CI.
   Do not use "After CI Checks Pass": it waits for every check on the commit,
   which includes `render-deploy` itself.
3. **Health check path:** `/api/manifest`.
4. Environment variable `PORT=10000`. 10000 is Render's documented default;
   whether Render sets `PORT` itself is unconfirmed.
5. Copy the **deploy hook URL** (service Settings). Treat it as a password.

In GitHub (Settings -> Environments), create the environment, `render` or
`render-dev`. Restrict its deployment branches to `staging` or `develop`
respectively, and add to it:

- **secret** `RENDER_DEPLOY_HOOK_URL`: that service's deploy hook URL. It must be
  a secret, not a variable: a variable is shown in plain text.
- **variable** `RENDER_SERVICE_URL`: that service's public URL, as shown in
  Render. It is on `onrender.com`, not `render.com`.

Do not create either of them under Settings -> Secrets and variables -> Actions
as a *repository* secret or variable. If production's are there now, add them to
`render` first, then delete the repository ones; until then production deploys
with a warning and the dev site is skipped.

### Branch protection (owner)

| Branch | Rules |
|---|---|
| `staging` | Require a pull request, squash merge only, and the status checks below; block force pushes and deletion |
| `develop` | Require a pull request, merge commit only, and the status checks below; block force pushes and deletion |
| `master` | Block force pushes and deletion. Do not require a pull request, which would also block the fast-forward |

The status checks are `build`, `container-image`, `sbom`, `scripts` and `e2e`. Do
not require `render-target` or `render-deploy`: they are skipped on pull
requests. A required check that no job reports, such as the former `worker`,
`pages-build` or `pages-e2e`, leaves a pull request waiting forever.

On `develop`, do not require branches to be up to date before merging: that
would mean merging `develop` into the feature branch. Keep "Automatically delete
head branches" off, or a feature branch is gone before it is released.

### Memory settings

The image sets `JAVA_TOOL_OPTIONS`; a variable of the same name in Render
replaces all of it.

| Flag | Why |
|---|---|
| `-XX:MaxRAMPercentage=50` | 256 MB heap of 512 MB; the rest is for metaspace, code and thread stacks |
| `-XX:+UseSerialGC` | smallest collector; the host's CPU count does not change the choice |
| `-Xss512k` | halves the stack reserved per thread |
| `-XX:ReservedCodeCacheSize=64m`, `-XX:MaxMetaspaceSize=128m` | caps on non-heap memory |
| `-XX:TieredStopAtLevel=1` | C1 compiler only: faster start, lower peak throughput |
| `-XX:+ExitOnOutOfMemoryError` | exit, so that Render restarts it |

Measured locally with Docker, `--memory 512m --cpus 0.1`, no swap: about 30 s
to start (about 55 s without the C1 flag) and about 165 MB peak during 3000
requests. Render's hardware will differ.

### First deploy troubleshooting

In the order to check. These failures have not been reproduced on Render, so
how they look there is unconfirmed.

1. **`render-deploy` is skipped.** It runs only for a push to `staging` or
   `develop` whose `needs` jobs all passed.
2. **"Check the Render settings" fails, or warns "Dev site not deployed".** A
   secret or variable is missing or in the wrong place; the message says which.
   A skipped dev deploy leaves the job green, and GitHub still lists it as a
   `render-dev` deployment.
3. **"Trigger the Render deploy" fails.** 401 or 404: copy the hook URL again.
   409: the service is suspended (for example, out of free hours). "No response":
   check Render's Events page before re-running.
4. **Smoke test: `check 'HTTP 200' failed`.** If it is HTTP 404 throughout, check
   `RENDER_SERVICE_URL`. Otherwise open the deploy in Render:
   - build failed: read the build log; check remaining build minutes;
   - no open port or health check failing: check `PORT` and the health check
     path (Render cancels a deploy that is not healthy within 15 minutes);
   - out of memory: see the memory settings above;
   - still building: the build outran the 15 minutes. Wait for Render, then
     re-run the job.
5. **Smoke test: `check 'build.gitSha' failed`.**
   - `unknown`: `RENDER_GIT_COMMIT` did not reach the build (see above).
     Workarounds: build the image in Actions with `GIT_SHA`, push it to GHCR and
     switch Render to an image-backed service.
   - an older SHA: the new deploy has not gone live. It is still building, or it
     failed and Render kept the old version.

Re-running `render-deploy` deploys **that run's** commit again, so re-running an
old run rolls that site back. If the commit is already live, the smoke test
passes at once and says nothing about the new build.

## Roadmap

An option that was considered for later, not a commitment:

- **Publishing the image to GHCR:** have CI publish the container image to the
  GitHub Container Registry, so it can be pulled and run anywhere.

## Inspiration

The architecture (shell, manifest, independently loaded remotes, fault
isolation, runtime graph) is inspired by a micro-frontend demo that was
published at `tg-labs-mfe.gioitv-dev.workers.dev`. That site is now private, so
its license could not be verified. This project takes inspiration from the
architecture only. It is an independent implementation: no code, copy or
content from that site was copied or used.

## License

Licensed under the [Apache License, Version 2.0](LICENSE).

Copyright 2026 Jellyfish Ng; see [NOTICE](NOTICE).

Third-party components are listed in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Note that `w3.css` and
`w3-colors-win8.css` are bundled in this repository on purpose, so the page
has no external runtime dependency, even though
their licensing is unclear: W3Schools says W3.CSS is free to use but publishes
no license text.
