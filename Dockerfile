FROM node:22-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        python3 \
        python3-pip \
        ffmpeg \
        ca-certificates \
        curl \
    && pip3 install --no-cache-dir --break-system-packages -U "yt-dlp[default]" \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY server ./server

RUN mkdir -p /app/downloads

ENV HOST=0.0.0.0
ENV PORT=3001

EXPOSE 3001

CMD ["node", "server/index.mjs"]
