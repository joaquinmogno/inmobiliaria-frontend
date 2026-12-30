FROM node:24-alpine AS builder

WORKDIR /app

# Browser and build tools stay in the builder. Only dist goes into Nginx.
RUN apk add --no-cache chromium font-liberation
ENV PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=/usr/bin/chromium

COPY package*.json ./

RUN npm ci

COPY . .
ARG VITE_API_URL
ENV VITE_API_URL=${VITE_API_URL}

RUN npm run test:release

FROM nginx:alpine

COPY --from=builder /app/dist /usr/share/nginx/html

ENV API_PROXY_PASS=http://backend:3000/api/
ENV API_PROXY_HOST=backend
COPY nginx.conf.template /etc/nginx/templates/default.conf.template

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
