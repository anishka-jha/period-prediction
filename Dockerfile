FROM node:24-bookworm-slim
WORKDIR /app
COPY --chown=node:node package.json server.mjs accounts.mjs cycle.mjs database.mjs ./
COPY --chown=node:node web ./web
RUN mkdir /app/data && chown node:node /app/data
USER node
ENV PORT=8090 HERA_DB=/app/data/diary.sqlite
EXPOSE 8090
CMD ["node", "server.mjs"]
