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
> from `staging`; see [Production (Render)](#production-render).

## Micro-frontend concept mapping

| Concept | In this project | Status |
|---|---|---|
| **Shell** | `static/js/main.js`: fetches the manifest, renders a frame per enabled tile, loads each tile, and owns the detail panel and status bar | built |
| **Manifest** | `GET /api/manifest` lists each tile's id, title, version, module URL and enabled flag (plus group, size and colour), read from `mfe.tiles` in `application.yml` and validated at startup | built |
| **Independently loaded remotes** | Each tile is an ES module under `static/tiles/<id>/v1/`, loaded with dynamic `import()` and exposing `mount(el, ctx)` / `unmount()` (and an optional `detail()`) | built |
| **Versioned paths** | Tiles are served from `/tiles/<id>/v1/...`; each tile shows its version, and the detail panel shows its module path | built |
| **Cross-tile messaging** | A tiny `CustomEvent` bus (`static/js/bus.js`, handed to tiles as `ctx.bus`); the Tasks tile publishes `tasks:changed` and the Calendar tile shows it | built |
| **Fault isolation** | Each tile loads, renders its detail panel and runs its actions inside its own `try/catch`, and loading times out after 5 s. A tile that throws, hangs or 404s becomes an "unavailable" frame (the Broken demo tile always does) and the rest keep running | built |
| **Runtime graph** | The Runtime graph tile draws shell → manifest → tiles with live/failed status, from the `shell:runtime` snapshot the shell publishes on the bus | built |
| **Deployed apps** | The Deployed apps tile lists each tile's version, status and module path, plus the app version, git SHA and build time that `/api/manifest` reports | built |

## Writing a tile

A tile is `static/tiles/<id>/v<major>/index.js` plus an entry in `mfe.tiles` in
`application.yml`. The module exports:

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

## Run locally

Requires JDK 17 and Maven.

```bash
mvn spring-boot:run
```

Then open <http://localhost:8080>. Run the build and tests with `mvn verify`.
This is the same app that runs in production.

## Branch flow

feature branch -> PR to `develop` -> PR from `develop` to `staging`

| Branch | What it is for |
|---|---|
| feature branches | One change each, branched off `develop` and merged only through a PR to `develop`. |
| `develop` | Where changes are integrated and tested. CI runs on every push and pull request. **Nothing deploys from `develop`.** |
| `staging` | The production branch and the source of truth for the live site. It only receives changes through a PR from `develop`, and **a merge to `staging` deploys to Render** (see [Production (Render)](#production-render)). |

> **Naming quirk:** the branch is called `staging`, but this is not a
> pre-production stage and there is no separate production. The site that
> `staging` produces *is* production. The deployment uses the GitHub
> Environment `render`.

To release a change:

1. Open a PR from a feature branch to `develop`. CI runs (`render-deploy` is
   skipped on pull requests). Merge when it is green.
2. Open a PR from `develop` to `staging`. CI runs again on that PR. Merge when it
   is green.
3. The merge is a push to `staging`. The pipeline runs on the resulting commit
   and, when the jobs it needs pass, `render-deploy` has Render deploy that
   commit and smoke-tests it. The deployed SHA is the SHA of the commit on
   `staging`.

`staging` is meant to be protected so that it can only change through such a PR;
see [Branch protection](#branch-protection-owner). Nothing is
pushed to it directly.

## Build and deploy

- **Container:** the `Dockerfile` builds the jar with Microsoft Build of
  OpenJDK 17 and Maven, and runs it on the OpenJDK 17 distroless image as a
  non-root user, listening on `$PORT` (8080 when unset). CI builds and
  smoke-tests it; Render builds its own copy from the same file.
- **Render (production):** see [Production (Render)](#production-render).
- **Build info:** `/api/manifest` includes the app version, build time and the
  git SHA the build was made from. Pass the SHA with `-Dgit.sha=<sha>` for Maven
  or `--build-arg GIT_SHA=<sha>` for `docker build`; without `GIT_SHA`, the
  image build uses `RENDER_GIT_COMMIT`. With neither it shows `unknown`.
- **CI** (`.github/workflows/ci.yml`) has six jobs:
  - `build`: `mvn verify` inside the OpenJDK 17 image.
  - `container-image`: builds the image and smoke-tests it at Render free
    limits (512 MB, 0.1 CPU).
  - `sbom`: [BomLens](https://github.com/sktelecom/bomlens) generates an SBOM,
    notice, and security and license reports (uploaded as the `sbom`
    artifact). Vulnerabilities are report-only; a known malicious package
    fails the job.
  - `scripts`: self-tests the post-deploy smoke test and the Render trigger
    against local stubs.
  - `e2e`: runs the Playwright tests in [`e2e/`](e2e/README.md) (Chromium only)
    against the jar built by `build`. On failure the HTML report, traces and
    screenshots are uploaded as the `e2e-report` artifact.
  - `render-deploy`: runs only on a push to `staging`, after the five jobs above
    passed on that same commit.

## Production (Render)

Production is the real Spring MVC app, built from the `Dockerfile` by a
[Render](https://render.com) **free** web service and deployed from `staging`.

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

### How a deploy happens

`render-deploy` calls the service's
[deploy hook](https://render.com/docs/deploy-hooks) with `ref=<commit SHA>`, so
Render builds the commit CI tested, not whatever is newest. It then polls
`/api/manifest` for up to 15 minutes until it answers HTTP 200 with
`build.gitSha` equal to that commit. The log names which of the two checks is
failing. Render keeps serving the previous version until the new one passes its
health check.

The SHA reaches the image because Render passes a service's environment
variables to Docker builds as build arguments, and sets `RENDER_GIT_COMMIT`
([Docker](https://render.com/docs/docker),
[default variables](https://render.com/docs/environment-variables)). The docs
do not say that this default variable is passed as a build argument; the first
deploy (2026-12-23) showed that it is, and that with `ref` it holds the
requested commit.

### One-time setup (you do this)

In Render:

1. New **Web Service** from this repository, language **Docker**, branch
   `staging`, compute plan **Free**.
2. **Auto-Deploy: Off.** Otherwise Render deploys on push without waiting for CI.
   Do not use "After CI Checks Pass": it waits for every check on the commit,
   which includes `render-deploy` itself.
3. **Health check path:** `/api/manifest`.
4. Environment variable `PORT=10000`. 10000 is Render's documented default;
   whether Render sets `PORT` itself is unconfirmed.
5. Copy the **deploy hook URL** (service Settings). Treat it as a password.

In GitHub (Settings -> Environments), create an environment named `render`,
restrict its deployment branches to `staging`, and add:

- **secret** `RENDER_DEPLOY_HOOK_URL`: the deploy hook URL. It must be a
  secret, not a variable: a variable is shown in plain text.
- **variable** `RENDER_SERVICE_URL`: the service's public URL, as shown in
  Render. It is on `onrender.com`, not `render.com`. (A repository variable
  works too.)

### Branch protection (owner)

On `staging` (a ruleset or a branch protection rule): require a pull request,
block force pushes and deletion, and require these status checks: `build`,
`container-image`, `sbom`, `scripts`, `e2e`. Do not require `render-deploy`: it
is skipped on pull requests. A required check that no job reports, such as the
former `worker`, `pages-build` or `pages-e2e`, leaves a pull request waiting
forever.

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

1. **`render-deploy` is skipped.** It runs only for a push to `staging` whose
   five `needs` jobs passed.
2. **"Check the Render settings" fails.** The secret or variable above is missing.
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
old run rolls production back. If the commit is already live, the smoke test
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
