# AVADO-DNP-RemoteConnect

## Testing a release

Before every release, and always after changing the ZeroTier or Node base images, build the image and run the container test:

```
docker run --rm -v "$PWD":/w alpine:3.25 sh -c 'apk add -q bash && bash /w/test/watchdog-test.sh'
docker buildx build --platform linux/amd64 -t rc-test --load build/
test/container-test.sh rc-test 1.16.2
```

The watchdog test checks when the watchdog restarts ZeroTier: never because the ZeroTier root servers are slow to answer (OFFLINE), only when ZeroTier stops answering or stays OFFLINE for an hour with no device connected. The container test also runs `test/api-test.js`: only the Remote Connect page itself may change which devices are allowed, never another website. It checks that ZeroTier runs with its default settings, the controller can create a network and add a member, the wizard API answers, start.sh reaches the watchdog, restarts don't crash ZeroTier, settings survive a restart and `docker stop` is quick.

Then run the new version on a test box for at least an hour and check that nothing restarts or crashes ZeroTier:

```
docker logs --since 1h DAppNodeCore-remoteconnect.avado.dnp.dappnode.eth 2>&1 | grep -E "Restarting ZeroTier|spawned: 'zerotier'"
journalctl -k --since -1h | grep -E "traps:|segfault"
```

## Licence

AVADO's own code in this repository is licensed under the [GNU General Public License v3.0](LICENSE). Programs and files from other projects that are used or packaged here keep their own licences.
