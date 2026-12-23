FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production
ENV NPM_CONFIG_REGISTRY=https://registry.npmjs.org/

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts \
    && node -e "Promise.all([import('dotenv'), import('discord.js'), import('axios'), import('form-data')]).then(() => console.log('Dependency check passed.'))" \
    && npm cache clean --force

COPY bot.js llm-provider.js ./

RUN mkdir -p /app/data /app/quarantine && chown -R node:node /app
USER node

CMD ["node", "bot.js"]
