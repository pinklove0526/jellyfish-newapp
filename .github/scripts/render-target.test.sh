#!/usr/bin/env bash
# Self-test for render-target.sh: which environment a push deploys to, and that
# a develop push never gets past the settings check with production's settings.
set -u
here="$(cd "$(dirname "$0")" && pwd)"
workflow="$here/../workflows/ci.yml"
out="$(mktemp)"
trap 'rm -f "$out"' EXIT
failures=0
result() { # name ok detail
  if [ "$2" = 0 ]; then echo "PASS $1"; else echo "FAIL $1: $3"; failures=$((failures + 1)); fi
}

maps() { # event ref expected ("" = refused)
  local got
  got="$(GITHUB_EVENT_NAME="$1" GITHUB_REF="$2" "$here/render-target.sh" environment 2>&1)" || got=""
  [ "$got" = "$3" ]; result "$1 $2 -> ${3:-refused}" $? "got '$got'"
}
maps push refs/heads/staging render
maps push refs/heads/develop render-dev
maps push refs/heads/master ""
maps push refs/heads/feature/staging ""
maps push refs/tags/staging ""
maps pull_request refs/heads/staging ""
maps pull_request refs/heads/master ""
maps pull_request refs/pull/1/merge ""
maps workflow_dispatch refs/heads/develop ""

settings() { # name branch environment repo_level hook_is_set url expected(true|false|fail) text
  local log code got
  : > "$out"
  log="$(GITHUB_EVENT_NAME=push GITHUB_REF="refs/heads/$2" DEPLOY_ENVIRONMENT="$3" REPO_LEVEL_SETTINGS="$4" \
    HOOK_IS_SET="$5" RENDER_SERVICE_URL="$6" GITHUB_OUTPUT="$out" GITHUB_STEP_SUMMARY=/dev/null \
    "$here/render-target.sh" settings 2>&1)"; code=$?
  got="$(sed -n 's/^ready=//p' "$out")"
  [ "$code" = 0 ] || got="fail${got:+ but ready=$got}"
  [ "$got" = "$7" ] && grep -qF -- "$8" <<<"$log"; result "$1" $? "got '$got' (want '$7'): $log"
}
url=https://example.onrender.com
settings "production with its settings deploys"          staging render     false true  "$url" true  "to 'render'"
settings "production without the hook fails"             staging render     false false "$url" fail  "secret RENDER_DEPLOY_HOOK_URL"
settings "production without the URL fails"              staging render     false true  ""     fail  "variable RENDER_SERVICE_URL"
settings "production with repository settings deploys"   staging render     true  true  "$url" true  "Move the Render settings"
settings "dev with its settings deploys"                 develop render-dev false true  "$url" true  "to 'render-dev'"
settings "dev without any settings is skipped"           develop render-dev false false ""     false "secret RENDER_DEPLOY_HOOK_URL and variable RENDER_SERVICE_URL"
settings "dev without the hook is skipped"               develop render-dev false false "$url" false "secret RENDER_DEPLOY_HOOK_URL"
settings "dev without the URL is skipped"                develop render-dev false true  ""     false "variable RENDER_SERVICE_URL"
settings "dev never uses a repository-level hook"        develop render-dev true  true  "$url" false "for the whole repository"
settings "dev is skipped if that check gave no answer"   develop render-dev ""    true  "$url" false "for the whole repository"
settings "dev with a non-https URL fails"                develop render-dev false true  http://example.com fail "must be an https:// URL"
settings "develop in the production environment fails"   develop render     false true  "$url" fail  "must deploy to 'render-dev'"
settings "develop without an environment fails"          develop ""         false true  "$url" fail  "must deploy to 'render-dev'"
settings "staging in the dev environment fails"          staging render-dev false true  "$url" fail  "must deploy to 'render'"

# The workflow must take its environment from the mapping and nowhere else.
names="$(grep -A1 -E '^    environment:' "$workflow" | grep -E '^    environment: *[^ ]|^      name:')"
[ "$names" = '      name: ${{ needs.render-target.outputs.environment }}' ]
result "ci.yml has one environment, taken from the mapping" $? "$names"

[ "$failures" = 0 ] && echo "all render-target self-tests passed" || { echo "$failures self-test(s) failed"; exit 1; }
