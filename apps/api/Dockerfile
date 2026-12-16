# The API and worker image. Build from the repository root:
#   docker build -f apps/api/Dockerfile -t vet/api .
# CI builds it for linux/arm64 (Fargate on Graviton). The build stage runs on the builder's own
# architecture, since everything it produces is JavaScript; only the runtime stage is arm64.

FROM --platform=$BUILDPLATFORM public.ecr.aws/docker/library/node:26-alpine AS build
# Node 25+ ships no Corepack: install the pnpm pinned in package.json.
RUN npm install --global pnpm@12.26.0
WORKDIR /repo
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm exec turbo run build --filter=@vet/api...
# Keep production dependencies of the API and its workspace packages only.
RUN pnpm install --prod --frozen-lockfile --filter "@vet/api..."
# The Amazon RDS certificate bundle, so the API verifies the database's certificate (DB_SSL_CA_FILE).
ADD --chmod=644 https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem /rds-global-bundle.pem

FROM public.ecr.aws/docker/library/node:26-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /rds-global-bundle.pem /app/rds-global-bundle.pem
COPY --from=build /repo/package.json /app/package.json
COPY --from=build /repo/node_modules /app/node_modules
COPY --from=build /repo/packages /app/packages
COPY --from=build /repo/apps/api/package.json /app/apps/api/package.json
COPY --from=build /repo/apps/api/node_modules /app/apps/api/node_modules
COPY --from=build /repo/apps/api/dist /app/apps/api/dist
USER node
WORKDIR /app/apps/api
EXPOSE 3000
# The worker runs the same image with: node dist/worker.js
CMD ["node", "dist/main.js"]
