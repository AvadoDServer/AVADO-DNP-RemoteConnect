ARG ALPINE_IMAGE=node
ARG ALPINE_VERSION=20.0.0-alpine3.16
# ARG ZT_COMMIT=a872cc341866f84f07fd58a5d26bcfdad6714174
#ARG ZT_VERSION=1.10.6

# FROM --platform=linux/amd64 ${ALPINE_IMAGE}:${ALPINE_VERSION} as builder

# ARG ZT_COMMIT

# RUN apk add --update alpine-sdk linux-headers iptables\
#   && git clone --quiet https://github.com/zerotier/ZeroTierOne.git /src \
#   && git -C src reset --quiet --hard ${ZT_COMMIT} \
#   && cd /src \
#   && make -f make-linux.mk


# build image for monitor & wizard
FROM --platform=linux/amd64 ${ALPINE_IMAGE}:${ALPINE_VERSION} as builder-nodejs
RUN apk add --no-cache --purge --clean-protected --update nodejs

# build monitor
WORKDIR /usr/src/monitor
COPY monitor .
RUN npm i

# build wizard
WORKDIR /usr/src/wizard
COPY wizard .
RUN rm -Rf node_modules
# Install exactly what yarn.lock pins. Deleting the lockfile and adding the
# latest react-scripts made the build depend on whatever npm served that day
# (it broke once sass started requiring a newer Node).
RUN yarn install --frozen-lockfile --network-timeout 600000
# react-scripts 3 (webpack 4) needs the legacy OpenSSL provider on Node >= 17
RUN NODE_OPTIONS=--openssl-legacy-provider yarn build


# Node 22 for the monitor: its web server (restify -> spdy -> http-deceiver)
# needs process.binding('http_parser'), which Node 24 and newer no longer
# have, and Alpine's own nodejs package in the zerotier image is Node 26.
# This image is on the same Alpine release as zyclonite/zerotier:1.16.2.
FROM --platform=linux/amd64 node:22.23.5-alpine AS node22

# FROM --platform=linux/amd64 ${ALPINE_IMAGE}:${ALPINE_VERSION}
FROM --platform=linux/amd64 zyclonite/zerotier:1.16.2

# COPY --from=builder /src/zerotier-one /usr/sbin/
COPY --from=node22 /usr/local/bin/node /usr/local/bin/node

RUN apk add --no-cache --purge --clean-protected --update libc6-compat libstdc++ libgcc supervisor nginx bash iptables \
  && mkdir -p /var/lib/zerotier-one \
  # && ln -s /usr/sbin/zerotier-one /usr/sbin/zerotier-idtool \
  # && ln -s /usr/sbin/zerotier-one /usr/sbin/zerotier-cli \
  && rm -rf /var/cache/apk/*

COPY --from=builder-nodejs /usr/src/monitor /usr/monitor
COPY --from=builder-nodejs /usr/src/wizard/build /usr/www/wizard

COPY files/nginx.conf /etc/nginx/nginx.conf
COPY files/supervisord.conf /etc/supervisord.conf
COPY files/start.sh /opt/start.sh
COPY files/watchdog.sh /opt/watchdog.sh
RUN chmod 755 /opt/start.sh
COPY files/route.list /opt/route.list

# commands to run from the host to add members on a headless machine
COPY files/addmember /bin/addmember
RUN chmod 755 /bin/addmember
COPY files/getnetwork /bin/getnetwork
RUN chmod 755 /bin/getnetwork

ENTRYPOINT ["/opt/start.sh"]
