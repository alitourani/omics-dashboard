import React, { useState } from 'react';
import { Play, Copy, Check } from 'lucide-react';
import { ApiMode, OmicsDataset } from '../types/omics';
import { executeOmicsApiRequest } from '../utils/omicsApiClient';

interface RestApiPanelProps {
  apiMode: ApiMode;
  onApiModeChange: (mode: ApiMode) => void;
  apiBaseUrl: string;
  onApiBaseUrlChange: (url: string) => void;
  activeDataset: OmicsDataset;
  fcThreshold: number;
  pThreshold: number;
}

const PYTHON_SNIPPET = `from http.server import BaseHTTPRequestHandler, HTTPServer
import json

class OmicsHandler(BaseHTTPRequestHandler):
    def _send(self, code, payload):
        body = json.dumps(payload, indent=2).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self._send(204, {})

    def do_GET(self):
        if self.path == "/api/health":
            self._send(200, {"status": "ok", "service": "omics-rest-api", "version": "1.0"})
        elif self.path == "/api/datasets":
            self._send(200, {"datasets": [{"id": "rnaseq-brca", "name": "Breast Carcinoma RNA-Seq"}]})
        else:
            self._send(404, {"error": "Not found"})

    def do_POST(self):
        if self.path == "/api/analyze":
            length = int(self.headers.get("Content-Length", 0))
            data = json.loads(self.rfile.read(length))
            features = data.get("features", [])
            fc = float(data.get("fcThreshold", 1.0))
            p = float(data.get("pThreshold", 0.05))
            up = [f for f in features if f.get("adjPValue", 1) <= p and f.get("log2FoldChange", 0) >= fc]
            down = [f for f in features if f.get("adjPValue", 1) <= p and f.get("log2FoldChange", 0) <= -fc]
            self._send(200, {
                "summary": {"totalFeatures": len(features), "upregulatedCount": len(up), "downregulatedCount": len(down)},
                "topUpregulated": [f["id"] for f in up[:5]],
                "topDownregulated": [f["id"] for f in down[:5]],
            })

HTTPServer(("0.0.0.0", 8000), OmicsHandler).serve_forever()`;

export const RestApiPanel: React.FC<RestApiPanelProps> = ({
  apiMode,
  onApiModeChange,
  apiBaseUrl,
  onApiBaseUrlChange,
  activeDataset,
  fcThreshold,
  pThreshold,
}) => {
  const [responseOutput, setResponseOutput] = useState<string>(
    'Click any endpoint button to test the REST API response.'
  );
  const [responseMeta, setResponseMeta] = useState<string | null>(null);
  const [connectionFailed, setConnectionFailed] = useState<boolean>(false);
  const [loadingEndpoint, setLoadingEndpoint] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const testEndpoint = async (
    method: 'GET' | 'POST',
    path: string,
    overrideMode?: ApiMode
  ) => {
    const modeToUse = overrideMode ?? apiMode;
    const cleanBase = apiBaseUrl.replace(/\/+$/, '');
    const url = `${cleanBase}${path}`;
    setLoadingEndpoint(path);
    setConnectionFailed(false);

    try {
      const res = await executeOmicsApiRequest({
        mode: modeToUse,
        baseUrl: cleanBase,
        method,
        path,
        body:
          method === 'POST'
            ? {
                datasetId: activeDataset.id,
                fcThreshold,
                pThreshold,
                features: activeDataset.features,
              }
            : undefined,
      });

      const modeTag = res.source === 'demo' ? ' (Demo)' : '';
      setResponseMeta(`${method} ${path} · HTTP ${res.status}${modeTag} · ${res.elapsedMs} ms`);
      setResponseOutput(res.rawText);
    } catch (err) {
      setConnectionFailed(true);
      setResponseMeta(`${method} ${path} · Connection failed`);
      setResponseOutput(
        `Unable to reach ${url}.\n\nWhy this happens on GitHub Pages:\n` +
          `  • GitHub Pages only hosts static files—it cannot run Python (api/omics_api.py).\n` +
          `  • If you want to test a live local backend, start it first:\n      python3 api/omics_api.py\n` +
          `  • Otherwise, switch to "Demo (Browser)" mode above to emulate every endpoint in-browser.\n\n` +
          `Error: ${err instanceof Error ? err.message : 'Network error'}`
      );
    } finally {
      setLoadingEndpoint(null);
    }
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(PYTHON_SNIPPET);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="grid grid-cols-2 xl:grid-cols-2 gap-5">
      {/* Left: Live Endpoint Tester */}
      <div className="bg-white border border-zinc-200 rounded-lg p-5 flex flex-col">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900">
              Simple REST API Tester
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Works in-browser on GitHub Pages (Demo mode) or against a live Python server.
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 bg-zinc-100 rounded-md shrink-0">
            {(
              [
                { id: 'demo', label: 'Demo (Browser)' },
                { id: 'live', label: 'Live Python' },
              ] as const
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                onClick={() => {
                  onApiModeChange(option.id);
                  setConnectionFailed(false);
                }}
                className={`px-2.5 py-1 text-xs rounded transition-colors whitespace-nowrap ${
                  apiMode === option.id
                    ? 'bg-white text-[#BE185D] font-medium shadow-xs'
                    : 'text-zinc-600 hover:text-zinc-900'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {apiMode === 'demo' ? (
          <div className="mb-4 rounded-md border border-pink-200 bg-pink-50/60 px-3 py-2 text-xs text-zinc-700">
            <strong className="text-[#BE185D]">Demo (Browser) mode active:</strong>{' '}
            Endpoints are served directly in-browser with the same JSON contract as{' '}
            <code className="font-mono text-zinc-800">api/omics_api.py</code> so GitHub Pages works without a running backend.
          </div>
        ) : (
          <>
            <label htmlFor="rest-url-input" className="block text-xs font-medium text-zinc-700 mb-1.5">
              Python API Base URL
            </label>
            <input
              id="rest-url-input"
              type="url"
              value={apiBaseUrl}
              onChange={(e) => onApiBaseUrlChange(e.target.value)}
              className="w-full rounded-md border border-zinc-300 px-3 py-2 text-xs font-mono text-zinc-800 focus:border-[#BE185D] focus:outline-none mb-4"
            />
          </>
        )}

        <div className="space-y-2.5 mb-4">
          {[
            {
              method: 'GET' as const,
              path: '/api/health',
              desc: 'Verify API availability',
            },
            {
              method: 'GET' as const,
              path: '/api/datasets',
              desc: 'List available Omics datasets',
            },
            {
              method: 'GET' as const,
              path: '/api/datasets/rnaseq-brca',
              desc: 'Fetch sample RNA-seq matrix JSON',
            },
            {
              method: 'POST' as const,
              path: '/api/analyze',
              desc: 'Send current dataset & cutoffs for summary',
            },
          ].map((ep) => (
            <div
              key={ep.path}
              className="flex items-center justify-between gap-3 border border-zinc-200 rounded-md px-3.5 py-2.5 bg-zinc-50/70"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs font-mono">
                  <span
                    className={`font-semibold ${
                      ep.method === 'POST' ? 'text-[#BE185D]' : 'text-zinc-800'
                    }`}
                  >
                    {ep.method}
                  </span>
                  <span className="text-zinc-900 truncate">{ep.path}</span>
                </div>
                <p className="text-[11px] text-zinc-500 mt-0.5">{ep.desc}</p>
              </div>
              <button
                type="button"
                onClick={() => testEndpoint(ep.method, ep.path)}
                disabled={loadingEndpoint === ep.path}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-zinc-900 hover:bg-[#BE185D] rounded transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Play className="w-3 h-3" />
                <span>{loadingEndpoint === ep.path ? 'Running' : 'Send'}</span>
              </button>
            </div>
          ))}
        </div>

        <div className="mt-auto">
          <div className="flex items-center justify-between gap-2 text-xs mb-1.5">
            <span className="font-medium text-zinc-700">Response Payload</span>
            <div className="flex items-center gap-2">
              {connectionFailed && apiMode === 'live' && (
                <button
                  type="button"
                  onClick={() => {
                    onApiModeChange('demo');
                    void testEndpoint('GET', '/api/health', 'demo');
                  }}
                  className="px-2 py-0.5 text-[11px] font-medium text-[#BE185D] bg-pink-50 border border-pink-200 rounded hover:bg-pink-100 transition-colors"
                >
                  Switch to Demo API
                </button>
              )}
              {responseMeta && (
                <span className="font-mono tabular-nums text-[11px] text-[#BE185D]">
                  {responseMeta}
                </span>
              )}
            </div>
          </div>
          <pre className="rounded-md bg-zinc-900 text-zinc-100 p-3.5 text-xs font-mono overflow-x-auto max-h-[240px] leading-relaxed">
            {responseOutput}
          </pre>
        </div>
      </div>

      {/* Right: Zero-Dependency Python Starter */}
      {/* <div className="bg-white border border-zinc-200 rounded-lg p-5 flex flex-col">
        <div className="flex items-start justify-between gap-3 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900">
              Minimal Python REST Backend
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Included at <code className="font-mono text-zinc-700">api/omics_api.py</code> · Zero external dependencies
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-zinc-700 border border-zinc-300 rounded hover:border-[#DB2777] hover:text-[#BE185D] transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-[#BE185D]" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy Python'}</span>
          </button>
        </div>

        <pre className="flex-1 rounded-md bg-zinc-900 text-zinc-100 p-4 text-xs font-mono overflow-x-auto leading-relaxed">
          {PYTHON_SNIPPET}
        </pre>
      </div> */}
    </div>
  );
};
