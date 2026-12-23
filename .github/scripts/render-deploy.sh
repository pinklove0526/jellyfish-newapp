#!/usr/bin/env bash
# Asks Render to build and deploy one commit, through the service's deploy hook.
# The hook URL is a credential: nothing here prints it, any part of it, or the
# response body.
#
# Required: RENDER_DEPLOY_HOOK_URL, DEPLOY_SHA (full 40-character commit SHA)
set -u +x

fail() { echo "::error::$1"; exit "${2:-1}"; }

hook="${RENDER_DEPLOY_HOOK_URL:-}"
hook="${hook//[$'\r\n\t ']/}" # a pasted secret often ends in a newline
[ -n "$hook" ] || fail "RENDER_DEPLOY_HOOK_URL is required" 2
[[ "${DEPLOY_SHA:-}" =~ ^[0-9a-f]{40}$ ]] || fail "DEPLOY_SHA must be a full commit SHA" 2
case "$hook" in
  https://*\?*) ;;
  http://127.0.0.1*\?*) ;; # local self-test only
  *) fail "RENDER_DEPLOY_HOOK_URL does not look like a deploy hook URL (https://...?key=...)" 2 ;;
esac

body="$(mktemp)"
trap 'rm -f "$body"' EXIT

# The URL goes in on stdin so that it is not in the process list. No retry: a
# request that got no answer may still have started a deploy.
code="$(printf 'url = "%s&ref=%s"\n' "$hook" "$DEPLOY_SHA" |
  curl -sS -X POST --max-time 60 -o "$body" -w '%{http_code}' --config - 2>/dev/null)" || code=000

case "$code" in
  200)
    id="$(jq -r '.deploy.id // empty' "$body" 2>/dev/null || true)"
    echo "Render started a deploy of $DEPLOY_SHA${id:+ (deploy $id)}" ;;
  202) echo "Render queued a deploy of $DEPLOY_SHA behind the one already running" ;;
  000) fail "No response from the deploy hook. Check the Render dashboard before re-running." ;;
  401 | 404) fail "Deploy hook answered HTTP $code: the key is missing or out of date, the service is gone, or the commit was not found. Copy the hook URL again from Render." ;;
  409) fail "Deploy hook answered HTTP 409: the service is suspended or the workspace cannot deploy." ;;
  *) fail "Deploy hook answered HTTP $code" ;;
esac
