# Omics Data Visualizer

![Omics](docs/demo.png "Omics")

## 🧠 Architecture

The whole system, including the front-end (web interface), the Python back-end, and the linking APIs are deployed and already available at [https://alitourani.github.io/omics-dashboard/](https://alitourani.github.io/omics-dashboard/).
For that, a **GitHub page** architecture with automation workflows are hosted by GitHub and you do not need to run the system locally.

To enable publishing on GitHub pages, the system has a Static Web front-end, built with React, TypeScript, and Tailwind CSS that will be compiled as pure HTML/CSS/JS.
The front-end (`src` folder) will generate an interactive UI with a sidebar and a data display area.
Also, to avoid complexity, the system has a **Client-Side Analysis and Parsing** architecture for calculating omics/gene-related measures (e.g., `log2FC`), data parsers, utility functions, and data presets.
In the back-end, a **Python REST API** with lightweight http.server services is implemented (`api` folder) that processes the front-end request and publishes the results.

## 🚀 Getting Started

> **📹 Check a Quick Guide Video [Here](docs/Demo.mp4)!**

To work with the system, go to the [online system page](https://alitourani.github.io/omics-dashboard/) and follow the steps below:
- **Data Preparation (Optional)**: The system requires a standard data feed with a readable format. In case you want to standardize and feed your data, do as follows:
  - From the Sidebar, and in the **Data Preparation** section, upload a *Gene Expression* (with genes as rows and samples as columns) CSV file.
  - You can download a template or use the simulated data for fast data ingestion, both options available below the Gene Expression data uploader.
  - Then, upload the *Sample Annotation CSV* file, or similar to the previous option, download a template or use the simulated data.
  - Having Genes and Annotations, the *Compute log2FC, p-value, and FDR* will be enabled. Pressing this butten will call the API for computing these values and storing them.
  - You can then download the calculations with their corresponding data as a CSV format using *Download Generated CSV* button.
  - This file can the be fed to the system in the **Data Feed** section.
- **Data Feed and Visualization**: The system uses the standard data feed for visualization. In the sidebar, and from the Data Feed section, you can choose which data to be visualized:
  - You can select and load a standard data file (CSV format) the *Active Dataset* menu. By default, the system has two sythesis data presets for quick usage. One is "Breast Cancer RNA-Seq" and the other is "Hypoxia Carbon Metabolomics". These preset data are AI-generated and are potentially unreliable.
  - If you have *prepared your own data* (through the previous section), you can simply find and upload it to be added to the dataset lists. To do that, press the *Browse File* button and upload your file.
  - Changing the dataset from the menu will automatically update the visualization results.
  - Please note that your data will not be saved anywhere on the web. So, refreshing the web-page will remove the previously uploaded data.
- **Settings and Configurations**: In the Sidebar, you can also change simple parameters, mainly *log2FC* and *P-Value*. The reults will automatically update the charts and tables.
- **REST APIs**: On the top-right, you have a *REST API* tab, which loads the list of sample APIs in the system (with Python backbone). They can be checked on the browser or in the live Python version.

### 🚀 Run Locally

- Install frontend dependencies and start the dev server using `npm install` and `npm run dev` commands
- The dashboard will be available at [http://localhost:3000](http://localhost:3000).
- Start the Python REST API using `python3 api/omics_api.py`
- The API listens on [http://localhost:8000](http://localhost:8000) using only the Python standard library.

### 🐋 Run Docker

The repository contains a standalone [Docker Setup](Docker/Dockerfile) with `ubuntu:24.04` as the base image that automatically clones the repo, builds the frontend, and enables both the dashboard and the Python backend.

Run `docker compose up --build` in the *Docker* directory to launch the static web frontend at [http://localhost:3000](http://localhost:3000) and the **Python REST API** at [http://localhost:8000](http://localhost:8000) as separate services.

To build and run the single-container image directly from `Docker/Dockerfile`:

```bash
docker build -f Dockerfile -t omics-dashboard . && docker run --rm -p 3000:3000 -p 8000:8000 omics-dashboard
```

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
