# Một dịch vụ gồm cả trang game lẫn máy chủ phòng.
# Chạy từ thư mục gốc: docker build -f server/Dockerfile -t tang-gac-dem .
FROM node:24-alpine AS web
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build:web

FROM node:24-alpine
WORKDIR /app
COPY server/package.json ./
RUN npm install --omit=dev
COPY src ./src
COPY server/index.ts server/server.ts ./server/
COPY --from=web /app/dist-web ./dist-web
USER node
EXPOSE 8787
CMD ["node", "server/index.ts"]
