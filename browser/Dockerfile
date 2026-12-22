FROM node:22-bookworm-slim AS runtime
FROM debian:bookworm-slim
RUN apt-get update && apt-get download libeatmydata1 && dpkg-deb -x libeatmydata1*.deb / && rm libeatmydata1*.deb && LD_PRELOAD=libeatmydata.so.1 apt-get install -y --no-install-recommends chromium chromium-sandbox xvfb x11vnc novnc websockify pulseaudio ffmpeg fonts-liberation ca-certificates socat openbox && rm -rf /var/lib/apt/lists/*
RUN useradd -m -u 1000 player
COPY browser/start.sh /start.sh
ENV DISPLAY=:99
CMD ["bash","/start.sh"]
COPY --from=runtime /usr/local /usr/local
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY index.js ./
USER player
