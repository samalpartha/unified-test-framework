FROM node:22-bookworm
ARG PLAYWRIGHT_BROWSERS=chromium
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci && npx playwright install --with-deps ${PLAYWRIGHT_BROWSERS}
COPY --chown=node:node . .
RUN chown -R node:node /app /ms-playwright
USER node
CMD ["npm","run","test:enterprise"]
