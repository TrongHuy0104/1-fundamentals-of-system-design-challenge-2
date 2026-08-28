# ==========================================
# Stage 1: Build stage
# ==========================================
FROM node:20-alpine AS builder

WORKDIR /app

# Kích hoạt corepack để sử dụng pnpm
RUN corepack enable && corepack prepare pnpm@latest --activate

# Tận dụng Docker cache: Copy package.json và lockfile trước
COPY package.json pnpm-lock.yaml ./

# Cài đặt tất cả dependencies (gồm cả devDependencies để build)
RUN pnpm install --frozen-lockfile

# Copy toàn bộ mã nguồn
COPY . .

# Build TypeScript -> JavaScript
RUN pnpm run build

# Loại bỏ devDependencies, chỉ giữ lại production dependencies
RUN pnpm prune --prod

# ==========================================
# Stage 2: Production runtime stage
# ==========================================
FROM node:20-alpine AS runner

WORKDIR /app

# Đặt môi trường production
ENV NODE_ENV=production

# Sử dụng user non-root 'node' có sẵn trong alpine để tăng tính bảo mật
USER node

# Copy các artifacts cần thiết từ stage builder
COPY --chown=node:node --from=builder /app/package.json ./
COPY --chown=node:node --from=builder /app/node_modules ./node_modules
COPY --chown=node:node --from=builder /app/dist ./dist

# Expose port service
EXPOSE 3000

# Lệnh khởi chạy ứng dụng
CMD ["node", "dist/main"]
