# The online game server (apps/server) as one small image: works on Render, Fly.io, Railway or any VPS.
#   docker build -t manducat-server . && docker run -p 8080:8080 manducat-server
FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages ./packages
COPY apps/server ./apps/server
# npm needs every workspace's package.json to match the lockfile; the client itself is not built here
COPY apps/client/package.json ./apps/client/package.json
RUN npm ci --workspace @manducat/server --ignore-scripts --no-audit --no-fund
RUN npm run build --workspace @manducat/server

FROM node:24-alpine
WORKDIR /app
COPY --from=build /app/apps/server/dist/server.cjs ./server.cjs
ENV NODE_ENV=production PORT=8080
EXPOSE 8080
USER node
CMD ["node", "server.cjs"]
