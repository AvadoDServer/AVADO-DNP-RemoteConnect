# AVADO-DNP-RemoteConnect

## Testing a release

Before every release, and always after changing the ZeroTier or Node base images, build the image and run the container test:

```
docker buildx build --platform linux/amd64 -t rc-test --load build/
test/container-test.sh rc-test 1.16.2
```

It checks that ZeroTier runs with port mapping off, the controller can create a network and add a member, the wizard API answers, settings survive a restart and `docker stop` is quick. Then run the new version on a test box for at least an hour and check the kernel log for crashes: `journalctl -k | grep -E "traps:|segfault"`.
