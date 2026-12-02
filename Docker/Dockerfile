# syntax=docker/dockerfile:1

# Stage 1: Ubuntu builder that clones the GitHub repository and builds the frontend
FROM ubuntu:24.04 AS builder

ARG REPO_URL=https://github.com/alitourani/omics-dashboard.git
ARG REPO_REF=main
ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    git \
    gnupg \
  && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \
  && apt-get install -y --no-install-recommends nodejs \
  && rm -rf /var/lib/apt/lists/*

RUN git clone --depth 1 --branch "${REPO_REF}" "${REPO_URL}" /app
WORKDIR /app

RUN npm ci && npm run build

# Stage 2: Standalone Ubuntu-based Python REST API target
FROM ubuntu:24.04 AS api

ENV DEBIAN_FRONTEND=noninteractive \
    PORT=8000 \
    PYTHONUNBUFFERED=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=builder /app/api ./api

EXPOSE 8000
CMD ["python3", "api/omics_api.py"]

# Stage 3: Standalone Ubuntu-based static frontend target
FROM ubuntu:24.04 AS frontend

ENV DEBIAN_FRONTEND=noninteractive \
    PYTHONUNBUFFERED=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    media-types \
    python3 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=builder /app/dist ./dist

EXPOSE 3000
CMD ["python3", "-m", "http.server", "3000", "--directory", "dist", "--bind", "0.0.0.0"]

# Stage 4 (Default): Ubuntu single-container app running both API (8000) and Frontend (3000)
FROM ubuntu:24.04 AS app

ENV DEBIAN_FRONTEND=noninteractive \
    PORT=8000 \
    PYTHONUNBUFFERED=1

RUN apt-get update && apt-get install -y --no-install-recommends \
    media-types \
    python3 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=builder /app/api ./api
COPY --from=builder /app/dist ./dist

EXPOSE 3000 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD ["python3", "-c", "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/api/health'); urllib.request.urlopen('http://127.0.0.1:3000/')"]

CMD ["bash", "-c", "python3 api/omics_api.py & API_PID=$!; python3 -m http.server 3000 --directory dist --bind 0.0.0.0 & WEB_PID=$!; trap 'kill $API_PID $WEB_PID 2>/dev/null || true' EXIT INT TERM; wait -n $API_PID $WEB_PID"]
