# Omics Data Visualizer

## 📏 Benchmarking and Unit Tests 

## 🐋 Docker Container

The repository contains a standalone [Docker Setup](Docker/Dockerfile) with `ubuntu:24.04` as the base image that automatically clones the repo, builds the frontend, and enables both the dashboard and the Python backend.

Run `docker compose up --build` in the *Docker* directory to launch the static web frontend at [http://localhost:3000](http://localhost:3000) and the **Python REST API** at [http://localhost:8000](http://localhost:8000) as separate services.

To build and run the single-container image directly from `Docker/Dockerfile`:

```bash
docker build -f Dockerfile -t omics-dashboard . && docker run --rm -p 3000:3000 -p 8000:8000 omics-dashboard
```
