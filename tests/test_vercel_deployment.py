"""Contract tests for the Vercel configuration and the shared ASGI app."""
import importlib
import json
from pathlib import Path
import re
import tomllib
import unittest
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from agenda import app

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "frontend" / "dist"


class VercelDeployment(unittest.TestCase):
    def test_entrypoint_and_dependencies(self):
        config = tomllib.loads((ROOT / "pyproject.toml").read_text())
        module, variable = config["tool"]["vercel"]["entrypoint"].split(":")
        self.assertIs(getattr(importlib.import_module(module), variable), app)
        requirements = (ROOT / "requirements.txt").read_text().splitlines()
        self.assertEqual(set(config["project"]["dependencies"]), set(requirements))
        vercel = json.loads((ROOT / "vercel.json").read_text())
        self.assertEqual(vercel["framework"], "fastapi")
        self.assertEqual(vercel["buildCommand"], config["tool"]["vercel"]["scripts"]["build"])
        self.assertNotIn("outputDirectory", vercel)

    def test_api_precedes_frontend(self):
        with TestClient(app) as client:
            self.assertEqual(client.get("/api/health").json(), {"status": "ok"})
            self.assertEqual(client.get("/api/agenda?data=invalid").status_code, 422)
            self.assertEqual(client.get("/api/partidas/invalid").status_code, 422)
            self.assertEqual(client.get("/api/jogadores/invalid/historico").status_code, 422)
            with patch("agenda.fetch_day", new=AsyncMock(return_value=[])):
                response = client.get("/api/agenda?data=2026-11-18")
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["games"], [])
            self.assertEqual(client.get("/api/unknown").status_code, 404)

    @unittest.skipUnless((DIST / "index.html").is_file(), "Build frontend first (npm --prefix frontend run build)")
    def test_built_frontend_and_assets(self):
        with TestClient(app) as client:
            for url in ("/", "/?radar=1&data=2026-11-18", "/?partida=1&jogador=2"):
                response = client.get(url)
                self.assertEqual(response.status_code, 200)
                self.assertIn("text/html", response.headers["content-type"])
                self.assertIn('id="root"', response.text)
            html = client.get("/").text
            assets = re.findall(r'(?:src|href)="(/assets/[^\"]+)"', html)
            self.assertTrue(any(a.endswith(".js") for a in assets))
            self.assertTrue(any(a.endswith(".css") for a in assets))
            for asset in [*assets, "/arena.webp", "/bola.svg"]:
                with self.subTest(asset=asset):
                    response = client.get(asset)
                    self.assertEqual(response.status_code, 200)
                    self.assertNotIn("text/html", response.headers["content-type"])
                    self.assertTrue(response.content)
