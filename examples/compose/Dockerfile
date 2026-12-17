# syntax=docker/dockerfile:1
FROM node:24-trixie-slim AS release

ADD --checksum=sha256:983d5d60f1ac081dbd5f64be175c40249437b603e3a76d056a4a8b9ff9574b08 \
    https://github.com/tcm151/dox/releases/download/v2026.8.1/forum-2026.8.1-linux-x64.tar.gz \
    /tmp/classicforum.tar.gz
RUN mkdir -p /opt/classicforum \
    && tar -xzf /tmp/classicforum.tar.gz -C /opt/classicforum --strip-components=2 \
    && test -f /opt/classicforum/server/index.mjs

FROM node:24-trixie-slim

ENV NODE_ENV=production
WORKDIR /opt/classicforum
COPY --from=release /opt/classicforum/ ./
RUN mkdir -p /var/lib/classicforum/data/database \
    && chown -R node:node /var/lib/classicforum
USER node
CMD ["node", "server/index.mjs"]
