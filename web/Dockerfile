FROM node:24-alpine AS dependencias
WORKDIR /web
COPY package.json package-lock.json ./
RUN npm ci

FROM dependencias AS codigo
COPY . .

# Roda os testes sem precisar do Node instalado na máquina.
FROM codigo AS testes
ENTRYPOINT ["npm", "test"]

FROM codigo AS publicado
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.31-alpine AS web
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=publicado /web/dist /usr/share/nginx/html
