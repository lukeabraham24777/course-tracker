FROM node:22-slim
RUN apt-get update && apt-get install -y openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx prisma generate && npm run build
ENV NODE_ENV=production
EXPOSE 3000
# Default: web server. docker-compose runs the worker from the same image.
CMD ["sh", "-c", "npx prisma db push --skip-generate && npx next start -p 3000"]
