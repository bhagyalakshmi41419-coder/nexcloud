FROM node:20-bookworm-slim

ENV NODE_ENV=production
ENV PORT=4000
WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund

COPY --chown=node:node . .
USER node

EXPOSE 4000
CMD ["npm", "start"]
