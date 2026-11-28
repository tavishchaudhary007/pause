# Stage 1: Build the Expo Web bundle into dist/
FROM node:20 AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npx expo export -p web

# Stage 2: Minimal runtime image serving dist/ + /api routes on port 3000
FROM node:20-slim AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000

COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server ./server
RUN cd server && npm install --omit=dev --no-audit --no-fund

EXPOSE 3000
CMD ["node", "server/index.js"]
