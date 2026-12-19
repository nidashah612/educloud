FROM node:20-alpine
ARG VERSION=1.0
ENV APP_VERSION=$VERSION
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev
COPY server.js .
EXPOSE 3000
CMD ["node", "server.js"]
