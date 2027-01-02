FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund \
    && mkdir -p /data \
    && chown node:node /data
COPY server.js profile-schedule.mjs appearance-palettes.js photo-frame.mjs photo-library.mjs home-os-management.mjs health-history.mjs plex.mjs plex-source.mjs news.mjs random-facts.mjs stock-logos.mjs smart-calendar.mjs package-tracking.mjs chores.mjs household-dates.mjs myvoyageboard.mjs ./
ENV NODE_ENV=production
USER node
EXPOSE 3001
CMD ["node", "server.js"]
