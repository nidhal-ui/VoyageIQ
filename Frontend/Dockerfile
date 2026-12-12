# Stage 1: Build React/Vite app
FROM node:20-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

ARG VITE_API_URL=http://localhost:8000
ENV VITE_API_URL=$VITE_API_URL

RUN npm run build

# Stage 2: Serve using Nginx
FROM nginx:alpine

ARG VITE_API_URL=http://localhost:8000
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

# When building with an external backend URL (e.g. Cloud Run), remove Docker Compose /api/ proxy so Nginx doesn't fail resolving "backend"
RUN if echo "$VITE_API_URL" | grep -qE '^https?://'; then \
      awk '/location \/api\/ \{/{skip=1; next} skip && /\}/{skip=0; next} !skip' /etc/nginx/conf.d/default.conf > /tmp/default.conf && mv /tmp/default.conf /etc/nginx/conf.d/default.conf; \
    fi

EXPOSE 80

CMD ["sh", "-c", "sed -i \"s/listen 80;/listen ${PORT:-80};/g\" /etc/nginx/conf.d/default.conf && exec nginx -g 'daemon off;'"]
