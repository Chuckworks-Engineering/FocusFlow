# FocusFlow sync server. No dependencies beyond Node itself.
FROM node:22-alpine
WORKDIR /app
COPY package.json server.mjs ./
RUN mkdir -p /data && chown node:node /data
ENV NODE_ENV=production PORT=8787 HOST=0.0.0.0 DATA_DIR=/data
VOLUME ["/data"]
EXPOSE 8787
USER node
CMD ["node", "server.mjs", "serve"]
