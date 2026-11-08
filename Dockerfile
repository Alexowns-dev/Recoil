# RECOIL game server (SPEC M8). Builds the client and serves it next to the WebSocket
# server on one port; behind a reverse proxy (Caddy, see compose.yaml) that adds TLS for wss://.
FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Online play is on for this build; the client talks to the host it was loaded from.
ENV VITE_KICKFLIP_SERVER=same-host
RUN npm run build
ENV PORT=8787
EXPOSE 8787
# Friendships live on a volume mounted here; it takes over this folder's owner.
RUN mkdir -p /data && chown node /data
USER node
# Directly with node, not npx: it needs no writable home and receives stop signals itself.
CMD ["node", "--import", "tsx", "src/server/main.ts", "--static", "dist"]
