FROM node:22-bookworm
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci && npx playwright install --with-deps chromium
COPY --chown=node:node . .
RUN chown -R node:node /app /ms-playwright
USER node
CMD ["npm","run","test:enterprise"]
