FROM node:22-alpine

WORKDIR /app
COPY app/package.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force
COPY app/ ./

CMD ["node", "/app/monitor.mjs"]
