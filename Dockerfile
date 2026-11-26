FROM node:20-alpine

WORKDIR /app

# openssl: self-signed certificate (phones only give camera / motion / GPS to HTTPS pages)
RUN apk add --no-cache openssl

COPY package.json server.js ./
COPY pipes_map ./pipes_map

# Optional: the PC's LAN address, so the certificate also matches https://<ip>:8080
#   docker compose build --build-arg CERT_IP=192.168.1.20
ARG CERT_IP=""
RUN mkdir -p certs && \
    SAN="DNS:localhost,IP:127.0.0.1"; \
    if [ -n "$CERT_IP" ]; then SAN="$SAN,IP:$CERT_IP"; fi; \
    openssl req -x509 -newkey rsa:2048 \
      -keyout certs/key.pem -out certs/cert.pem \
      -days 365 -nodes -subj "/CN=ar-pipes" \
      -addext "subjectAltName=$SAN" && \
    chown -R node:node /app

USER node
EXPOSE 8080
ENV PORT=8080 HOST=0.0.0.0

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s \
  CMD wget -q --no-check-certificate -O /dev/null https://localhost:8080/healthz || exit 1

CMD ["node", "server.js"]
