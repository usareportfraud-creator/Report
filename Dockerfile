FROM node:22-slim

WORKDIR /app

# Install build tools in case better-sqlite3 needs native compilation
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .

RUN mkdir -p /app/data

ENV PORT=1010
EXPOSE 1010

CMD ["npm", "start"]
