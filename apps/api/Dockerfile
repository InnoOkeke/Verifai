FROM node:22-alpine AS base
RUN corepack enable && corepack prepare pnpm@10.28.2 --activate
WORKDIR /app

COPY pnpm-workspace.yaml package.json pnpm-lock.yaml* ./
COPY apps/api/package.json apps/api/

RUN pnpm install --frozen-lockfile --filter @verifai/api

COPY apps/api apps/api
RUN pnpm --filter @verifai/api build

ENV NODE_ENV=production
EXPOSE 4200
CMD ["node", "apps/api/dist/index.js"]
