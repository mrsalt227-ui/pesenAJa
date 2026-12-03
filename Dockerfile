# PesenAja — Dockerfile (Node.js runtime)
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install
COPY . .
RUN npm run build

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8787
COPY package.json ./
COPY server ./server
COPY --from=build /app/client/dist ./client/dist
VOLUME ["/app/data"]
EXPOSE 8787
CMD ["node", "server/index.mjs"]
