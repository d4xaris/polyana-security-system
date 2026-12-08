FROM docker.io/oven/bun:1.4.5

WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY prisma.config.ts tsconfig.json ./
COPY prisma ./prisma
COPY src ./src
COPY test ./test
RUN bunx --bun prisma generate
