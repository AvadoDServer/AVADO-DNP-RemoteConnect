#!/bin/bash
# Test for the ZeroTier watchdog (build/files/watchdog.sh), with stand-ins
# for zerotier-cli and supervisorctl. Runs in seconds, in the same Alpine
# shell tools as the image:
#   docker run --rm -v "$PWD":/w alpine:3.25 sh -c 'apk add -q bash && bash /w/test/watchdog-test.sh'
# Exit code 0 = all passed.
HERE=$(cd "$(dirname "$0")" && pwd)
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
mkdir -p "$T/bin"
cat > "$T/bin/zerotier-cli" <<'EOF'
#!/bin/sh
case "$1" in
  info) [ -f "$STUB/info" ] && cat "$STUB/info" || exit 1 ;;
  peers) cat "$STUB/peers" 2>/dev/null ;;
esac
EOF
cat > "$T/bin/supervisorctl" <<'EOF'
#!/bin/sh
echo "$*" >> "$STUB/supervisorctl"
EOF
chmod +x "$T/bin/"*
export STUB=$T PATH="$T/bin:$PATH"

. "$HERE/../build/files/watchdog.sh" || { echo "FAIL could not load watchdog.sh"; exit 1; }

fail=0; ok() { echo "PASS $*"; }; bad() { echo "FAIL $*"; fail=1; }
reset() { zt_no_answer=0; zt_offline=0; rm -f "$T/supervisorctl" "$T/peers"; }
state() { if [ "$1" = none ]; then rm -f "$T/info"; else echo "200 info 0f59b3d0e3 1.16.2 $1" > "$T/info"; fi; }
device() { printf '200 peers\n<ztaddr>   <ver>  <role> <lat> <link>   <lastTX> <lastRX> <path>\n5323e92991 1.14.2 LEAF       9 DIRECT   41       32       89.142.199.58/35787\n' > "$T/peers"; }
roots_only() { printf '200 peers\n<ztaddr>   <ver>  <role> <lat> <link>   <lastTX> <lastRX> <path>\ncafe04eba9 -      PLANET    20 DIRECT   1158     166396   84.17.53.155/9993\n' > "$T/peers"; }
checks() { for i in $(seq 1 "$1"); do zt_watchdog_check >/dev/null; done; }
restarts() { [ -f "$T/supervisorctl" ] && grep -c "restart zerotier" "$T/supervisorctl" || echo 0; }
expect() { local got; got=$(restarts); [ "$got" = "$1" ] && ok "$2" || bad "$2: $got restart(s), want $1"; }

reset; state ONLINE; checks 30
expect 0 "online: never restarted"

reset; state TUNNELED; checks 30
expect 0 "relaying over TCP (TUNNELED): never restarted"

# The roots not answering for a few minutes made the old watchdog restart
# ZeroTier, which dropped every remote connection, 30-60 times a day.
reset; state OFFLINE; roots_only; checks 11
expect 0 "offline for 55 minutes: not restarted"

reset; state OFFLINE; device; checks 40
expect 0 "offline but a device is connected: never restarted"

reset; state OFFLINE; roots_only; checks 12
expect 1 "offline for an hour with nobody connected: restarted once"
checks 11
expect 1 "after that restart the hour starts again"

reset; state OFFLINE; roots_only; checks 11; state ONLINE; checks 1; state OFFLINE; checks 11
expect 0 "back online in between: the hour starts again"

reset; state none; checks 2
expect 0 "no answer for 10 minutes: not restarted yet"
checks 1
expect 1 "no answer for 15 minutes: restarted"

reset; state none; checks 2; state ONLINE; checks 1; state none; checks 2
expect 0 "an answer in between: the 15 minutes start again"

[ $fail = 0 ] && echo "ALL PASS" || echo "SOME FAILED"
exit $fail
