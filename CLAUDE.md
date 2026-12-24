# jellyfish-newapp

Spring Boot app with vanilla JavaScript micro-frontend tiles. See `README.md`;
the browser tests are described in `e2e/README.md`.

## Branch flow

1. Cut feature branches from the latest `master`.
2. PR feature branch -> `develop`: testing only, deploys the dev site.
3. After testing, PR the **same** feature branch -> `staging`, squash merge. This
   is the production release.
4. The owner fast-forwards `master` to `staging`.
5. The owner merges `master` -> `develop` with a merge commit.

Rules:

- `develop` is never merged into `staging`, `master` or a feature branch. That
  includes GitHub's "Update branch" and "Resolve conflicts" on a PR to `develop`;
  the README says what to do about conflicts instead.
- Keep feature branches until they are released.
- The owner opens and merges the PRs to `staging` and does steps 4 and 5. Do not
  do these for them.
- Never push directly to `develop`, `staging` or `master`.
- A push to `develop` or `staging` deploys. Nothing deploys from `master`.

## Checks

- `mvn verify`
- `.github/scripts/*.test.sh`
- Playwright tests in `e2e/`
