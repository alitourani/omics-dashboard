import http.client
from http.server import HTTPServer
import json
import os
import sys
import threading
import unittest

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))
from api.omics_api import OmicsRestHandler


class TestOmicsRestApi(unittest.TestCase):
    server: HTTPServer
    thread: threading.Thread
    port: int

    @classmethod
    def setUpClass(cls) -> None:
        cls.server = HTTPServer(("127.0.0.1", 0), OmicsRestHandler)
        cls.port = cls.server.server_address[1]
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join(timeout=2)

    def _request(self, method: str, path: str, body: str | None = None):
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        headers = {"Content-Type": "application/json"} if body is not None else {}
        conn.request(method, path, body=body, headers=headers)
        res = conn.getresponse()
        raw = res.read().decode("utf-8")
        res_headers = dict(res.getheaders())
        conn.close()
        payload = json.loads(raw) if raw.strip() else {}
        return res.status, res_headers, payload

    def test_health_endpoint_and_cors_headers(self) -> None:
        status, headers, payload = self._request("GET", "/api/health")
        self.assertEqual(status, 200)
        self.assertEqual(payload["status"], "ok")
        self.assertEqual(payload["service"], "omics-rest-api")
        self.assertEqual(headers.get("Access-Control-Allow-Origin"), "*")
        self.assertEqual(headers.get("Access-Control-Allow-Private-Network"), "true")

    def test_options_preflight(self) -> None:
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        conn.request("OPTIONS", "/api/analyze")
        res = conn.getresponse()
        res.read()
        conn.close()
        self.assertEqual(res.status, 204)

    def test_list_datasets(self) -> None:
        status, _, payload = self._request("GET", "/api/datasets")
        self.assertEqual(status, 200)
        self.assertIn("datasets", payload)
        self.assertGreaterEqual(len(payload["datasets"]), 1)
        self.assertEqual(payload["datasets"][0]["id"], "rnaseq-brca")

    def test_get_dataset_by_id_and_not_found(self) -> None:
        status, _, payload = self._request("GET", "/api/datasets/rnaseq-brca")
        self.assertEqual(status, 200)
        self.assertEqual(payload["id"], "rnaseq-brca")
        self.assertGreater(len(payload["features"]), 0)

        missing_status, _, missing_payload = self._request(
            "GET", "/api/datasets/unknown-id"
        )
        self.assertEqual(missing_status, 404)
        self.assertIn("error", missing_payload)

    def test_analyze_post_endpoint(self) -> None:
        request_body = json.dumps(
            {
                "fcThreshold": 1.0,
                "pThreshold": 0.05,
                "features": [
                    {"id": "G_UP1", "log2FoldChange": 2.4, "adjPValue": 0.001},
                    {"id": "G_UP2", "log2FoldChange": 1.2, "adjPValue": 0.02},
                    {"id": "G_DOWN1", "log2FoldChange": -1.8, "adjPValue": 0.005},
                    {"id": "G_FLAT", "log2FoldChange": 0.3, "adjPValue": 0.5},
                ],
            }
        )
        status, _, payload = self._request("POST", "/api/analyze", body=request_body)
        self.assertEqual(status, 200)
        summary = payload["summary"]
        self.assertEqual(summary["totalFeatures"], 4)
        self.assertEqual(summary["upregulatedCount"], 2)
        self.assertEqual(summary["downregulatedCount"], 1)
        self.assertEqual(summary["unchangedCount"], 1)
        self.assertEqual(payload["topUpregulated"], ["G_UP1", "G_UP2"])
        self.assertEqual(payload["topDownregulated"], ["G_DOWN1"])

    def test_analyze_rejects_invalid_json(self) -> None:
        status, _, payload = self._request("POST", "/api/analyze", body="{bad json")
        self.assertEqual(status, 400)
        self.assertIn("error", payload)

    def test_unknown_route_returns_404(self) -> None:
        status, _, payload = self._request("GET", "/api/does-not-exist")
        self.assertEqual(status, 404)
        self.assertIn("error", payload)


if __name__ == "__main__":
    unittest.main()
