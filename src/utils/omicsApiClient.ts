import { SAMPLE_DATASETS } from '../data/sampleDatasets';
import { ApiMode, OmicsDataset, OmicsFeature } from '../types/omics';
import { classifyFeature } from './omicsParser';

export interface ApiRequestOptions {
  mode: ApiMode;
  baseUrl: string;
  method: 'GET' | 'POST';
  path: string;
  body?: {
    datasetId?: string;
    fcThreshold?: number;
    pThreshold?: number;
    features?: OmicsFeature[];
  };
}

export interface ApiResponse {
  ok: boolean;
  status: number;
  elapsedMs: number;
  source: ApiMode;
  data: unknown;
  rawText: string;
}

export function getDefaultApiMode(): ApiMode {
  if (typeof window === 'undefined') {
    return 'demo';
  }
  const host = window.location.hostname;
  const isLocal =
    host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  return isLocal ? 'live' : 'demo';
}

function runDemoApiRequest(
  method: 'GET' | 'POST',
  path: string,
  body?: ApiRequestOptions['body']
): { status: number; payload: unknown } {
  const cleanPath = path.replace(/\/+$/, '') || '/';

  if (method === 'GET') {
    if (cleanPath === '/api/health') {
      return {
        status: 200,
        payload: {
          status: 'ok',
          service: 'omics-rest-api',
          mode: 'demo',
          version: '1.0',
        },
      };
    }

    if (cleanPath === '/api/datasets') {
      return {
        status: 200,
        payload: {
          datasets: SAMPLE_DATASETS.map((ds) => ({
            id: ds.id,
            name: ds.name,
            omicsType: ds.omicsType,
            featureCount: ds.features.length,
            sampleCount: ds.samples.length,
          })),
        },
      };
    }

    if (cleanPath.startsWith('/api/datasets/')) {
      const datasetId = cleanPath.slice('/api/datasets/'.length);
      const found: OmicsDataset | undefined = SAMPLE_DATASETS.find(
        (ds) => ds.id === datasetId
      );
      if (!found) {
        return {
          status: 404,
          payload: { error: `Dataset '${datasetId}' not found` },
        };
      }
      return { status: 200, payload: found };
    }

    return { status: 404, payload: { error: 'Endpoint not found' } };
  }

  if (method === 'POST' && cleanPath === '/api/analyze') {
    const features = Array.isArray(body?.features) ? body.features : [];
    const fcCutoff = Number(body?.fcThreshold ?? 1.0);
    const pCutoff = Number(body?.pThreshold ?? 0.05);

    const upregulated: OmicsFeature[] = [];
    const downregulated: OmicsFeature[] = [];
    let unchanged = 0;

    for (const item of features) {
      const normalized: OmicsFeature = {
        ...item,
        log2FoldChange: Number(item.log2FoldChange ?? 0),
        adjPValue: Number(item.adjPValue ?? item.pValue ?? 1),
      };
      const status = classifyFeature(normalized, fcCutoff, pCutoff);
      if (status === 'upregulated') {
        upregulated.push(normalized);
      } else if (status === 'downregulated') {
        downregulated.push(normalized);
      } else {
        unchanged++;
      }
    }

    upregulated.sort((a, b) => (a.adjPValue ?? 1) - (b.adjPValue ?? 1));
    downregulated.sort((a, b) => (a.adjPValue ?? 1) - (b.adjPValue ?? 1));

    return {
      status: 200,
      payload: {
        summary: {
          totalFeatures: features.length,
          upregulatedCount: upregulated.length,
          downregulatedCount: downregulated.length,
          unchangedCount: unchanged,
          fcThreshold: fcCutoff,
          pThreshold: pCutoff,
        },
        topUpregulated: upregulated.slice(0, 5).map((f) => f.id),
        topDownregulated: downregulated.slice(0, 5).map((f) => f.id),
      },
    };
  }

  return { status: 404, payload: { error: 'Endpoint not found' } };
}

export async function executeOmicsApiRequest({
  mode,
  baseUrl,
  method,
  path,
  body,
}: ApiRequestOptions): Promise<ApiResponse> {
  const start = performance.now();

  if (mode === 'demo') {
    const { status, payload } = runDemoApiRequest(method, path, body);
    const elapsedMs = Math.max(1, Math.round(performance.now() - start));
    return {
      ok: status >= 200 && status < 300,
      status,
      elapsedMs,
      source: 'demo',
      data: payload,
      rawText: JSON.stringify(payload, null, 2),
    };
  }

  const cleanBase = baseUrl.replace(/\/+$/, '');
  const url = `${cleanBase}${path}`;
  const res = await fetch(url, {
    method,
    headers: method === 'POST' ? { 'Content-Type': 'application/json' } : undefined,
    body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined,
  });

  const elapsedMs = Math.round(performance.now() - start);
  const rawText = await res.text();
  let parsed: unknown = rawText;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    // Keep plain text when response is not JSON
  }

  return {
    ok: res.ok,
    status: res.status,
    elapsedMs,
    source: 'live',
    data: parsed,
    rawText:
      typeof parsed === 'string' ? rawText : JSON.stringify(parsed, null, 2),
  };
}
