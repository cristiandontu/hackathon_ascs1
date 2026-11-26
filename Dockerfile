FROM node:20-alpine

WORKDIR /app

# openssl: self-signed HTTPS certificate (phones only grant camera/motion/GPS to secure origins)
# python3: cut the 27 MB map file into AR tiles during the build
RUN apk add --no-cache openssl python3

# Only what the server actually needs (keep the image small)
COPY package.json server.js ./
COPY scripts ./scripts
COPY pipes_map ./pipes_map

# Generate the 500 m AR tiles from the big map file so the phone actually sees pipes
RUN python3 scripts/make-ar-tiles.py pipes_map/utm-sewer-911-10km-v4.html pipes_map/tiles

# Self-signed certificate. Add your PC's LAN IP so the browser does not warn:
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

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD wget -q --no-check-certificate -O /dev/null https://localhost:8080/healthz || exit 1

CMD ["node", "server.js"]
