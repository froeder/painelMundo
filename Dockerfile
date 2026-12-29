FROM node:22-alpine
ENV NODE_ENV=production DATA_DIR=/app/dados TZ=America/Sao_Paulo
WORKDIR /app
COPY package.json server.js ./
COPY lib ./lib
COPY data ./data
COPY public ./public
RUN mkdir -p /app/dados && chown node:node /app/dados
USER node
EXPOSE 3000
CMD ["node", "--max-old-space-size=224", "server.js"]
