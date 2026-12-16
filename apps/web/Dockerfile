# The web app image. Build from the repository root:
#   docker build -f apps/web/Dockerfile -t vet/web .
# CI builds it for linux/arm64 (Fargate on Graviton). The build stage runs on the builder's own
# architecture, since everything it produces is JavaScript; only the runtime stage is arm64.

FROM --platform=$BUILDPLATFORM public.ecr.aws/docker/library/node:26-alpine AS build
# Node 25+ ships no Corepack: install the pnpm pinned in package.json.
RUN npm install --global pnpm@12.26.0
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
# `output: 'standalone'` in next.config.ts leaves a self-contained server in apps/web/.next/standalone.
RUN pnpm exec turbo run build --filter=@vet/web...

FROM public.ecr.aws/docker/library/node:26-alpine AS runtime
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
WORKDIR /app
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
