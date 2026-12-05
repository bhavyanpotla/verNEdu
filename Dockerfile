# Any Node host: Render, Railway, Fly.io, Cloud Run, a VPS, Docker.
FROM node:20-alpine

WORKDIR /app

# No dependencies to install — the server is plain Node.
COPY package.json ./
COPY server.js ./
COPY lib ./lib
COPY public ./public

ENV NODE_ENV=production
ENV PORT=3000
# Accounts + classes live here. Mount a volume on it or they are lost on redeploy:
#   docker run -v vedu-data:/data ...
ENV DATA_DIR=/data
VOLUME ["/data"]
EXPOSE 3000

CMD ["node", "server.js"]
