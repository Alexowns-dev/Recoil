# KICKFLIP game server (SPEC M8). Builds the client and serves it next to the WebSocket
# server on one port; behind a reverse proxy (Caddy, nginx) that adds TLS for wss://.
FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV PORT=8787
EXPOSE 8787
USER node
CMD ["npx", "tsx", "src/server/main.ts", "--static", "dist"]
