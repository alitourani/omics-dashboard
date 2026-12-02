# Omics Data Visualizer

![Omics](docs/demo.png "Omics")

## 📏 Benchmarking and Unit Tests

The [tests](tests) folder contains unit tests for both the frontend and the Python REST backend:

- **Data feed & CSV parser** ([tests/differentialExpression.test.ts](tests/differentialExpression.test.ts)) to validate adjustments, CSV-based calculations, data simulation, and CSV export/import.
- **Python REST API** ([tests/test_omics_api.py](tests/test_omics_api.py)) to verifies different API functionalities (covering `/api/health`, `/api/datasets`, `/api/datasets/rnaseq-brca`, `/api/analyze`, ...) and 400/404 error responses.

```bash
# Front-end (TypeScript calculations & parser tests)
npx tsx --test tests/differentialExpression.test.ts

# Python Back-end (REST API tests)
python3 -m unittest discover -s tests -p "test_*.py" -v
```

## 🐋 Docker Container

The repository contains a standalone [Docker Setup](Docker/Dockerfile) with `ubuntu:24.04` as the base image that automatically clones the repo, builds the frontend, and enables both the dashboard and the Python backend.

Run `docker compose up --build` in the *Docker* directory to launch the static web frontend at [http://localhost:3000](http://localhost:3000) and the **Python REST API** at [http://localhost:8000](http://localhost:8000) as separate services.

To build and run the single-container image directly from `Docker/Dockerfile`:

```bash
docker build -f Dockerfile -t omics-dashboard . && docker run --rm -p 3000:3000 -p 8000:8000 omics-dashboard
```
