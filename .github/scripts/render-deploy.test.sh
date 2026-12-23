#!/usr/bin/env bash
# Self-test for render-deploy.sh against a local stub of the deploy hook.
set -u
here="$(cd "$(dirname "$0")" && pwd)"
sha="0123456789abcdef0123456789abcdef01234567"
work="$(mktemp -d)"
server_pid=
stop_server() { [ -n "$server_pid" ] && kill "$server_pid" 2>/dev/null; server_pid=; }
trap 'stop_server; rm -rf "$work"' EXIT

cat > "$work/stub.py" <<'PY'
import http.server, sys
status, log = int(sys.argv[2]), sys.argv[3]
class H(http.server.BaseHTTPRequestHandler):
    def do_GET(self):  # readiness probe
        self.send_response(404); self.send_header("Content-Length", "0"); self.end_headers()
    def do_POST(self):
        open(log, "a").write("POST " + self.path + "\n")
        body = b'{"deploy":{"id":"dep-test"}}' if status == 200 else b'{"message":"SECRETBODY"}'
        self.send_response(status); self.send_header("Content-Length", str(len(body)))
        self.end_headers(); self.wfile.write(body)
    def log_message(self, *a): pass
http.server.HTTPServer(("127.0.0.1", int(sys.argv[1])), H).serve_forever()
PY

failures=0
run() { # name expected_exit expected_text status [env...]
  local name="$1" want="$2" text="$3" status="$4"; shift 4
  local port=$((20000 + RANDOM % 20000)) log="$work/requests"
  : > "$log"
  if [ "$status" != "NOSERVER" ]; then
    python3 "$work/stub.py" "$port" "$status" "$log" & server_pid=$!
    for _ in $(seq 1 50); do curl -s -o /dev/null "http://127.0.0.1:$port/" && break; sleep 0.1; done
  fi
  out="$(env RENDER_DEPLOY_HOOK_URL="http://127.0.0.1:$port/deploy/srv-SECRETSERVICE?key=SECRETKEY" \
        DEPLOY_SHA="$sha" "$@" "$here/render-deploy.sh" 2>&1)"; got=$?
  stop_server; wait 2>/dev/null
  if [ "$got" != "$want" ] || ! grep -qF -- "$text" <<<"$out"; then
    echo "FAIL $name: exit $got (want $want), wanted text '$text'"; echo "$out" | sed 's/^/    /'; failures=$((failures + 1))
  elif grep -q SECRET <<<"$out"; then
    echo "FAIL $name: output leaks the hook URL or the response body"; failures=$((failures + 1))
  elif [ "$status" != "NOSERVER" ] && [ "$want" != 2 ] &&
       [ "$(cat "$log")" != "POST /deploy/srv-SECRETSERVICE?key=SECRETKEY&ref=$sha" ]; then
    echo "FAIL $name: expected exactly one POST with ref=<sha>"; failures=$((failures + 1))
  else echo "PASS $name (exit $got)"; fi
}

run "200 starts a deploy, pinned to the commit" 0 "deploy dep-test"      200
run "202 means queued and is accepted"          0 "queued a deploy"      202
run "404 fails"                                 1 "HTTP 404"             404
run "409 fails"                                 1 "suspended"            409
run "500 fails"                                 1 "HTTP 500"             500
run "no response fails"                         1 "No response"          NOSERVER
run "a short SHA is refused"                    2 "full commit SHA"      200 DEPLOY_SHA=abc1234
run "a non-https hook is refused"               2 "does not look like"   200 RENDER_DEPLOY_HOOK_URL=http://example.com/deploy/SECRET?key=SECRET
run "an empty hook is refused"                  2 "is required"          200 RENDER_DEPLOY_HOOK_URL=

[ "$failures" = 0 ] && echo "all render-deploy self-tests passed" || { echo "$failures self-test(s) failed"; exit 1; }
