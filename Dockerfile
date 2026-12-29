FROM node:lts-slim AS development

ENV PORT=7860
EXPOSE $PORT

ARG USERNAME=node
ARG HOME_DIR=/home/${USERNAME}
ARG APP_DIR=${HOME_DIR}/app

# The slim base ships `npm`'s dependency tree at stale releases, and npm
# pins that tree exactly, so neither `npm install -g npm@latest` nor a
# clean-prefix install lifts the bundled copies off flagged versions.
# The patched releases are installed into a scratch project here, and
# scripts/npm-bundle-overlay.cjs copies them over every stale copy under
# /usr/local/lib/node_modules after verifying every declaration in the
# tree accepts them; it then re-walks the tree and fails the build if any
# flagged version survives. The scratch install is outside the app lockfile,
# so these pins are the only place the versions live. npm itself is pinned:
# an unpinned `npm@latest` would let an upstream release break this build
# at any moment.
COPY scripts/npm-bundle-overlay.cjs /tmp/npm-bundle-overlay.cjs

RUN npm install --global npm@12.0.2 && \
  mkdir -p /tmp/overlay && \
  printf '{"name":"overlay","private":true}' > /tmp/overlay/package.json && \
  npm install --prefix /tmp/overlay --no-audit --no-fund --ignore-scripts \
    tar@7.5.22 \
    brace-expansion@5.0.12 \
    ip-address@10.7.6 \
    undici@6.29.1 \
    postcss-selector-parser@7.1.6 && \
  node /tmp/npm-bundle-overlay.cjs && \
  node -e "const r=require, p='/usr/local/lib/node_modules/npm/node_modules/'; for (const m of ['tar','brace-expansion','ip-address','undici','postcss-selector-parser']) r(p+m); console.log('overlay require smoke ok')" && \
  npm cache clean --force && \
  rm -rf /root/.npm /tmp/overlay /tmp/npm-bundle-overlay.cjs

# The slim base omits tools the full `node` image ships implicitly: `git` for
# the build's commit hash, `curl` for the HEALTHCHECK below, and `ca-certificates`
# for HTTPS requests. `apt-get upgrade` pulls the patched Debian releases of
# libraries the base pins (libpcre2, liblzma5, ...).
RUN apt-get update && \
  apt-get upgrade -y && \
  apt-get install -y --no-install-recommends \
  ca-certificates \
  curl \
  git && \
  apt-get clean && \
  rm -rf /var/lib/apt/lists/*

# Create the app directory while still root and hand it to the app user:
# the legacy (non-BuildKit) builder creates WORKDIR directories as root even
# under USER, which then breaks `npm ci`'s mkdir of node_modules.
RUN mkdir -p ${APP_DIR} && chown ${USERNAME}:${USERNAME} ${APP_DIR}

USER ${USERNAME}

WORKDIR ${APP_DIR}

COPY --chown=${USERNAME}:${USERNAME} ./package.json ./package-lock.json ./.npmrc ./

RUN npm ci && npm cache clean --force

COPY --chown=${USERNAME}:${USERNAME} . .

# The public mount point is compiled into the client and recorded in the build
# output, so the preview server reads it without needing this variable at run
# time. Rebuild to move the application to another path.
ARG BASE_PATH=/

# The commit hash is optional build metadata, so a build context without a
# usable repository must not fail the build. This happens when building from a
# git worktree, where `.git` is a file pointing at a gitdir outside the context;
# git then treats every command as fatal, including `config --global`.
# Dev-only packages (the native TypeScript compiler, Playwright, ...)
# are build-time tools the running server never loads; pruning them keeps
# most advisory surface out of the shipped image. `vite-plus` stays in the
# dependencies because the server starts through `vp preview`, and the `vite`
# alias carries no CLI binary; its own dependencies (Oxlint, Oxfmt, Vitest,
# tsrs) ride along inert, and the server hooks load with the config.
RUN git config --global --add safe.directory ${APP_DIR} 2>/dev/null || true; \
  { git rev-parse --short HEAD >/dev/null 2>&1 || [ -f .source-commit ]; } || \
  echo "WARNING: no usable git repository and no .source-commit in the build context, so the app will report an empty commit hash."; \
  npm run build && \
  npm prune --omit=dev && \
  rm -rf .git

HEALTHCHECK --start-period=60s --interval=30s --timeout=10s --retries=3 CMD curl -fsS http://localhost:${PORT}/status || exit 1

ENTRYPOINT [ "/bin/sh", "-c" ]

CMD ["npm start -- --host"]

# The published image is this last stage. The running server never calls npm,
# and npm's bundled tree carries flagged packages whose fixes npm's own
# version ranges reject (glob 13 needs 14.0.6 for CVE-2026-137196), so npm is
# removed here and the server starts through the vp CLI directly. The development
# stage above keeps npm for `docker compose` (`npm run dev`, `npm run lint`).
FROM development AS production

ARG USERNAME=node

USER root

RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx

USER ${USERNAME}

CMD ["node_modules/.bin/vp preview --host"]
