#!/usr/bin/env bash
# Decides where a Render deploy goes. This is the only branch-to-environment
# mapping: staging -> render (production), develop -> render-dev.
#
#   render-target.sh environment   prints the GitHub Environment for $GITHUB_REF
#   render-target.sh settings      checks that environment's settings and writes
#                                  ready=true or ready=false to $GITHUB_OUTPUT
#
# "settings" gets facts about the deploy hook secret, never its value:
#   DEPLOY_ENVIRONMENT    the environment the job is running in
#   REPO_LEVEL_SETTINGS   true if a setting of the same name exists outside the
#                         environments. GitHub falls back to it when the
#                         environment has none, so for dev it could be
#                         production's: dev does not deploy at all then.
#   HOOK_IS_SET           true if the job sees a RENDER_DEPLOY_HOOK_URL secret
#   RENDER_SERVICE_URL    the service's public URL
# Missing settings fail production and skip dev.
set -u

fail() { echo "::error::$1"; exit 1; }

target() {
  [ "${GITHUB_EVENT_NAME:-}" = push ] || return 1
  case "${GITHUB_REF:-}" in
    refs/heads/staging) echo render ;;
    refs/heads/develop) echo render-dev ;;
    *) return 1 ;;
  esac
}

environment="$(target)" || fail "Nothing deploys from ${GITHUB_EVENT_NAME:-?} on ${GITHUB_REF:-?}"

case "${1:-}" in
  environment) echo "$environment"; exit 0 ;;
  settings) ;;
  *) fail "usage: render-target.sh environment|settings" ;;
esac

[ "${DEPLOY_ENVIRONMENT:-}" = "$environment" ] ||
  fail "$GITHUB_REF must deploy to '$environment', not '${DEPLOY_ENVIRONMENT:-}'"

skip() {
  echo "::warning title=Dev site not deployed::$1 See the README."
  echo "Dev site not deployed: $1" >> "${GITHUB_STEP_SUMMARY:-/dev/null}"
  echo "ready=false" >> "$GITHUB_OUTPUT"
  exit 0
}

# Anything but an explicit "false" counts as true.
if [ "${REPO_LEVEL_SETTINGS:-}" != false ]; then
  message="RENDER_DEPLOY_HOOK_URL or RENDER_SERVICE_URL is set for the whole repository or organization. Keep them only in the environments, so that dev can never use production's."
  [ "$environment" = render ] || skip "$message"
  echo "::warning title=Move the Render settings::$message Until then the dev site is not deployed. See the README."
fi

missing=""
[ "${HOOK_IS_SET:-}" = true ] || missing="secret RENDER_DEPLOY_HOOK_URL"
[ -n "${RENDER_SERVICE_URL:-}" ] || missing="${missing:+$missing and }variable RENDER_SERVICE_URL"
if [ -n "$missing" ]; then
  message="The '$environment' environment is missing: $missing."
  [ "$environment" = render ] || skip "$message"
  fail "$message See the README."
fi
case "$RENDER_SERVICE_URL" in
  https://*) ;;
  *) fail "RENDER_SERVICE_URL of the '$environment' environment must be an https:// URL; see the README." ;;
esac

echo "Deploying $GITHUB_REF to '$environment'"
echo "ready=true" >> "$GITHUB_OUTPUT"
