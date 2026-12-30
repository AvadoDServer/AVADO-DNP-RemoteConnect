#!/bin/bash
# Container test for the Remote Access image. Run it before every release,
# and always after changing the ZeroTier or Node base images:
#   docker buildx build --platform linux/amd64 -t rc-test --load build/
#   test/container-test.sh rc-test 1.16.2
# Usage: container-test.sh <image> [expected zerotier version]
# Checks: ZeroTier runs with its default settings (port mapping on), the
# version, the network controller answers and can create a network and a
# member, the monitor (wizard API) answers, the watchdog leaves a running
# ZeroTier alone, only the Remote Connect page can allow a device
# (test/api-test.js), ZeroTier survives restarts without crashing, and docker
# stop is quick. Watchdog decisions: test/watchdog-test.sh. Exit code 0 = all passed.
IMG=$1; WANT=${2:-}
N=rc-test-$$; V=rc-test-vol-$$; D=rc-test-data-$$
fail=0; ok() { echo "PASS $*"; }; bad() { echo "FAIL $*"; fail=1; }
cleanup() { docker rm -f $N >/dev/null 2>&1; docker volume rm -f $V $D >/dev/null 2>&1; }
trap cleanup EXIT
run() { docker run -d --name $N --platform linux/amd64 --privileged --cap-add NET_ADMIN --cap-add SYS_ADMIN \
  --device /dev/net/tun -v $V:/var/lib/zerotier-one -v $D:/data "$@" >/dev/null; }
wait_up() {
  for i in $(seq 1 90); do
    docker exec $N sh -c 'zerotier-cli -j info 2>/dev/null' | grep -q '"address"' && return 0; sleep 2
  done; return 1
}
check_pm() {
  pm=$(docker exec $N sh -c 'zerotier-cli -j info' | tr -d ' \n' | grep -o '"portMappingEnabled":[a-z]*' | cut -d: -f2)
  [ "$pm" = true ] && ok "$1: port mapping on (ZeroTier default)" || bad "$1: port mapping is '$pm', want true"
}

run "$IMG" || { echo "FAIL could not start $IMG"; exit 1; }
wait_up && ok "zerotier answers" || { bad "zerotier did not start"; docker logs --tail 30 $N; exit 1; }
check_pm "first start"

# The monitor (Remote Connect wizard API on :81) starts ~5 s after ZeroTier
mon() {
  for i in $(seq 1 30); do
    docker exec $N wget -S -O /dev/null http://127.0.0.1:81/ping 2>&1 | grep -q "200 OK" && return 0; sleep 2
  done; return 1
}
mon && ok "monitor answers /ping ($(docker exec $N node -v))" || { bad "monitor not answering"; docker logs $N 2>&1 | grep -A3 -iE "^Error|throw" | head -8; }
docker exec $N sh -c 'cat /var/lib/zerotier-one/local.conf 2>/dev/null' | tr -d ' \n'; echo
v=$(docker exec $N zerotier-one -v 2>/dev/null | tr -d '\r')
[ -z "$WANT" ] || { [ "$v" = "$WANT" ] && ok "zerotier $v" || bad "zerotier $v, want $WANT"; }

TOK=$(docker exec $N cat /var/lib/zerotier-one/authtoken.secret)
api() { if [ -n "${2:-}" ]; then docker exec $N wget -q -O - --header "X-ZT1-Auth: $TOK" --post-data="$2" "http://127.0.0.1:9993$1" 2>&1; else docker exec $N wget -q -O - --header "X-ZT1-Auth: $TOK" "http://127.0.0.1:9993$1" 2>&1; fi; }
api /controller | grep -q '"controller": *true' && ok "controller answers" || bad "controller: $(api /controller | head -c 200)"
ID=$(docker exec $N sh -c 'zerotier-cli -j info' | tr -d ' \n' | grep -o '"address":"[0-9a-f]*"' | cut -d'"' -f4)
NET=$(api "/controller/network/${ID}______" '{}' | tr -d ' \n' | grep -o '"id":"[0-9a-f]\{16\}"' | head -1 | cut -d'"' -f4)
[ -n "$NET" ] && ok "controller created network $NET" || bad "controller could not create a network"
[ -z "$NET" ] || api "/controller/network/$NET/member/0123456789" '{"authorized":true}' | grep -q '"authorized": *true' \
  && ok "controller added a member" || bad "controller could not add a member"

# The monitor creates the box's own network and joins it, so start.sh gets
# its ZeroTier IP and reaches the watchdog loop
wd() { docker logs $N 2>&1 | grep -E "^ZeroTier (online|root servers|is not)" | head -1; }
for i in $(seq 1 60); do [ -n "$(wd)" ] && break; sleep 2; done
[ -n "$(wd)" ] && ok "start.sh runs the watchdog: $(wd)" || { bad "start.sh never reached the watchdog"; docker logs --tail 15 $N; }
docker inspect -f '{{.State.Running}}' $N | grep -q true && ok "container still running" || bad "container exited"

# The watchdog, with the real zerotier-cli, must not restart a running ZeroTier
zpid() { docker exec $N sh -c 'pidof zerotier-one'; }
p0=$(zpid); out=$(docker exec $N bash -c '. /opt/watchdog.sh && zt_watchdog_check')
[ "$(zpid)" = "$p0" ] && ok "watchdog left ZeroTier running: $out" || bad "watchdog restarted ZeroTier: $out"

# Only the Remote Connect page may change the allowed devices
docker cp "$(dirname "$0")/api-test.js" $N:/tmp/api-test.js >/dev/null
docker exec $N node /tmp/api-test.js || fail=1
IP=$(docker inspect -f '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}' $N)
docker run --rm --platform linux/amd64 --entrypoint wget "$IMG" -q -T 5 -O /dev/null "http://$IP:80/" && ok "other containers reach the page" || bad "the page does not answer"
docker run --rm --platform linux/amd64 --entrypoint nc "$IMG" -z -w 5 "$IP" 80 && ok "port 80 is open (control for the next check)" || bad "port 80 is closed"
docker run --rm --platform linux/amd64 --entrypoint nc "$IMG" -z -w 5 "$IP" 81 && bad "port 81 is still open" || ok "port 81 is closed to others"
docker logs $N 2>&1 | grep -qF "$TOK" && bad "the ZeroTier token is in the log" || ok "the ZeroTier token is not in the log"
m=$(docker exec $N stat -c %a /data/authtoken.secret); [ "$m" = 600 ] && ok "token file is private" || bad "token file mode is $m"
docker exec $N addmember 00000000aa >/dev/null 2>&1
own=$(docker exec $N getnetwork)
api "/controller/network/$own/member/00000000aa" | grep -q '"authorized": *true' && ok "addmember (command line on the box) works" || bad "addmember does not work"

# Restarts must not crash ZeroTier (1.16.0 sometimes crashed while stopping)
# or could not start again after the page was used (localhost = ::1, until 0.0.55)
r=0; for i in 1 2 3 4 5; do
  p0=$(zpid); docker exec $N supervisorctl restart zerotier 2>&1 | grep -q "zerotier: started" || r=1; sleep 3
  p1=$(zpid); [ -n "$p1" ] && [ "$p1" != "$p0" ] || r=1
done
[ $r = 0 ] && ok "5 restarts all worked" || bad "a restart did not work: $(docker exec $N supervisorctl status zerotier)"
wait_up && ok "zerotier answers after 5 restarts" || bad "zerotier down after restarts"
c=$(docker logs $N 2>&1 | grep -cE "SIGSEGV|SIGBUS|SIGABRT|core dumped")
[ "$c" = 0 ] && ok "no crash in 5 restarts" || bad "$c crash(es) in 5 restarts"

t0=$(date +%s); docker stop -t 180 $N >/dev/null; t=$(( $(date +%s) - t0 ))
[ $t -lt 20 ] && ok "docker stop took ${t}s" || bad "docker stop took ${t}s"
docker start $N >/dev/null && wait_up && ok "restarts with its data" || bad "no restart"
check_pm "after restart"
mon && ok "monitor answers after restart" || bad "monitor not answering after restart"
[ -z "$NET" ] || { api /controller/network | grep -q "$NET" && ok "network kept after restart" || bad "network lost after restart"; }
docker logs $N 2>&1 | grep -iE "segfault|general protection|exited: zerotier" | head -3
[ $fail = 0 ] && echo "ALL PASS" || echo "SOME FAILED"
exit $fail
