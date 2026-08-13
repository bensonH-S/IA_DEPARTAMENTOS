# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
# Remove demo legado se ainda existir no host (quebra o tsc)
ARG PUBLIC_BASE_PATH=/formulario
ENV PUBLIC_BASE_PATH=$PUBLIC_BASE_PATH
RUN rm -f src/components/FormPhoneDemo.tsx \
  && npm run build

FROM node:22-bookworm-slim
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3004

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY server ./server
COPY --from=build /app/dist ./dist

RUN mkdir -p /app/Logs && chmod 777 /app/Logs

EXPOSE 3004

CMD ["node", "server/index.js"]
