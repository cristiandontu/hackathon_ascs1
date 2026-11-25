FROM node:20-alpine

WORKDIR /app

# openssl for self-signed cert (needed for phone camera/motion permissions)
RUN apk add --no-cache openssl

COPY package.json server.js ./
COPY pipes_map ./pipes_map

# generate a self-signed cert so the server runs HTTPS out of the box
RUN mkdir -p certs && \
    openssl req -x509 -newkey rsa:2048 \
      -keyout certs/key.pem -out certs/cert.pem \
      -days 365 -nodes -subj "/CN=ar-pipes" \
      -addext "subjectAltName=DNS:localhost,IP:127.0.0.1"

EXPOSE 8080
ENV PORT=8080
ENV HOST=0.0.0.0

CMD ["node", "server.js"]
