FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY bot.js llm-provider.js misskey-vision.js web-page.js ./

RUN chown -R node:node /app
USER node

CMD ["node", "bot.js"]
