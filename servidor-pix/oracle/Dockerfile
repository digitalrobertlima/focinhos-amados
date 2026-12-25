# Site de teste + serviço do Pix. Leve de propósito, e sem instalar dependências.
FROM node:22-alpine AS montar
WORKDIR /repo
COPY . .
RUN PIX_API=/api/pix/loja node tools/versao-teste.js && node tools/build-dist.js

FROM node:22-alpine
WORKDIR /app
COPY --from=montar /repo/dist /site
COPY servidor-pix/packages/pix/loja ./packages/pix/loja
COPY servidor-pix/oracle/servidor.mjs servidor-pix/oracle/dona.mjs ./oracle/
RUN mkdir /registros && chown node:node /registros && chmod 700 /registros
ENV REGISTROS=/registros
USER node
CMD ["node", "oracle/servidor.mjs"]
