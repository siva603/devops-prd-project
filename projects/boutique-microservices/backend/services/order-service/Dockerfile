# Order Service Dockerfile (JavaScript service)
FROM node:20-alpine

WORKDIR /app

# Upgrade Alpine OS packages to resolve OS-level CVEs
RUN apk update && apk upgrade --no-cache && rm -rf /var/cache/apk/*

# Copy package files, install production dependencies, and remove npm/corepack/yarn
# (not needed at runtime, eliminates npm internal CVEs)
COPY package*.json ./
RUN npm install --omit=dev \
    && npm cache clean --force \
    && rm -rf /usr/local/lib/node_modules/npm \
              /usr/local/lib/node_modules/corepack \
              /usr/local/bin/npm \
              /usr/local/bin/npx \
              /usr/local/bin/corepack \
              /opt/yarn* \
              /usr/local/bin/yarn \
              /usr/local/bin/yarnpkg \
              /root/.npm

# Copy source code only (avoid copying sensitive/non-runtime files recursively)
COPY src ./src

# Create non-root user
RUN addgroup -g 1001 -S nodejs
RUN adduser -S nodejs -u 1001

USER nodejs

EXPOSE 3004

CMD ["node", "src/server.js"]