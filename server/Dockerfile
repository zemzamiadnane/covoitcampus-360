FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY package*.json ./
RUN npm install --omit=dev && npm cache clean --force

COPY src ./src

USER node
EXPOSE 4000
# Migrations et données de démonstration au démarrage (le seed ne fait rien si la base est déjà remplie).
CMD ["sh", "-c", "node src/db/migrate.js && node src/db/seed.js && node src/index.js"]
