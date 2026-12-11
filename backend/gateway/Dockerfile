# Use the same npm version as CI to read the committed lockfile.
FROM node:22-alpine AS base
RUN npm install --global npm@12.2.2

# ---------- Build stage ----------
FROM base AS builder

WORKDIR /app

COPY package*.json ./

RUN npm ci

COPY . .

RUN npm run build


# ---------- Production stage ----------
FROM base AS production

WORKDIR /app

ENV NODE_ENV=production

COPY package*.json ./

RUN npm ci --omit=dev

COPY --from=builder /app/dist ./dist

EXPOSE 5008

CMD ["node", "dist/server.js"]
