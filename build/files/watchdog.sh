# ZeroTier watchdog: start.sh runs zt_watchdog_check every 5 minutes.
# Tested by test/watchdog-test.sh.
#
# Until 0.0.54 it restarted ZeroTier whenever `zerotier-cli info` did not say
# ONLINE. ZeroTier says OFFLINE when its root servers have not answered for
# about 8 minutes, and since October 2026 that happens many times a day while
# the connections to the owner's devices keep working. Every restart dropped
# all of them: 30-60 times a day on the test box, every ~10 minutes on some
# customer boxes. ZeroTier gets back in touch with its roots by itself, so:
# - ONLINE, or TUNNELED (relaying over TCP): fine.
# - OFFLINE: leave it running. Restart only after an hour of OFFLINE with no
#   device connected, as a last resort for a ZeroTier that is stuck.
# - no answer at all: restart after three checks (15 minutes).

ZT_WATCHDOG_NO_ANSWER_LIMIT=${ZT_WATCHDOG_NO_ANSWER_LIMIT:-3}
ZT_WATCHDOG_OFFLINE_LIMIT=${ZT_WATCHDOG_OFFLINE_LIMIT:-12}
zt_no_answer=0
zt_offline=0

zt_restart() {
  echo "Restarting ZeroTier: $1"
  supervisorctl restart zerotier
  zt_no_answer=0
  zt_offline=0
}

# A device of the owner (a LEAF peer) is talking to this box directly
zt_device_connected() {
  timeout 20 zerotier-cli peers 2>/dev/null |
    awk '$3 == "LEAF" && $5 == "DIRECT" { found = 1 } END { exit !found }'
}

zt_watchdog_check() {
  local info
  info=$(timeout 20 zerotier-cli info 2>/dev/null)
  case "$info" in
    "200 info "*" ONLINE"* | "200 info "*" TUNNELED"*)
      zt_no_answer=0
      zt_offline=0
      echo "ZeroTier online"
      ;;
    "200 info "*)
      zt_no_answer=0
      if zt_device_connected; then
        zt_offline=0
        echo "ZeroTier root servers not answering; a device is connected, leaving ZeroTier running"
      else
        zt_offline=$((zt_offline + 1))
        echo "ZeroTier root servers not answering ($zt_offline of $ZT_WATCHDOG_OFFLINE_LIMIT checks)"
        if [ "$zt_offline" -ge "$ZT_WATCHDOG_OFFLINE_LIMIT" ]; then
          zt_restart "offline for an hour with no device connected"
        fi
      fi
      ;;
    *)
      zt_no_answer=$((zt_no_answer + 1))
      echo "ZeroTier is not answering ($zt_no_answer of $ZT_WATCHDOG_NO_ANSWER_LIMIT checks)"
      if [ "$zt_no_answer" -ge "$ZT_WATCHDOG_NO_ANSWER_LIMIT" ]; then
        zt_restart "not answering"
      fi
      ;;
  esac
}
