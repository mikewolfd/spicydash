# The production site: the built pages and the server that reads the live catalog.
FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY server.ts tsconfig.json ./
COPY src ./src
COPY third_party ./third_party
USER node
ENV NODE_ENV=production
# The command of `npm start`, without npm between Docker's stop signal and the server.
CMD ["node", "--max-old-space-size=3072", "--import", "tsx", "server.ts"]
