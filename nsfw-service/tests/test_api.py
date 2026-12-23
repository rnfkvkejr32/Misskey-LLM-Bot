"""Run inside a disposable API container with a tmpfs at /data/input."""
import http.client
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from urllib.parse import urlencode

from PIL import Image

ROOT = Path("/data/input")
UPLOAD = "/predict/upload"
FORM = "multipart/form-data; boundary=api-test"
LIMIT = int(os.getenv("MAX_UPLOAD_MB", "20")) * 1024**2


def png(size=(256, 256)):
    data = io.BytesIO()
    Image.new("RGB", size, (128, 128, 128)).save(data, format="PNG")
    return data.getvalue()


def part(data, name="test.png"):
    return (
        b'--api-test\r\nContent-Disposition: form-data; name="file"; filename="'
        + name.encode() + b'"\r\nContent-Type: image/png\r\n\r\n' + data + b'\r\n'
    )


END = b"--api-test--\r\n"


def call(uri, data=None, media=FORM, chunked=False):
    conn = http.client.HTTPConnection("127.0.0.1", 8000, timeout=60)
    try:
        headers = {"Content-Type": media}
        conn.request("GET" if data is None else "POST", uri, body=data,
                     headers=headers, encode_chunked=chunked)
        response = conn.getresponse()
        return response.status, json.loads(response.read())
    finally:
        conn.close()


def path_call(path):
    return call("/predict/path?" + urlencode({"path": str(path)}), b"")


def batch(paths):
    return call("/predict/paths", json.dumps({"paths": list(map(str, paths))}).encode(),
                "application/json")


class ApiTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        tmp = tempfile.TemporaryDirectory(dir=ROOT)
        cls.addClassCleanup(tmp.cleanup)
        cls.folder = Path(tmp.name)
        cls.file = cls.folder / "sample.png"
        cls.file.write_bytes(png())
        server = subprocess.Popen([sys.executable, "-m", "uvicorn", "app.main:app",
                                   "--host", "127.0.0.1", "--port", "8000", "--no-access-log"])
        cls.addClassCleanup(server.wait, timeout=15)
        cls.addClassCleanup(server.terminate)
        for _ in range(240):
            if server.poll() is not None:
                raise RuntimeError("API exited during startup")
            try:
                if call("/healthz")[0] == 200:
                    return
            except ConnectionRefusedError:
                pass
            time.sleep(0.25)
        raise RuntimeError("API startup timeout")

    def test_valid_predictions(self):
        status, upload = call(UPLOAD, part(png(), "generated.png") + END)
        self.assertEqual(status, 200)
        self.assertEqual(upload["filename"], "generated.png")
        self.assertIsNone(upload["saved_temp_path"])
        self.assertTrue(0 <= upload["score"] <= 1)
        self.assertIn(upload["label"], {"safe", "review", "nsfw"})
        status, single = path_call(self.file)
        self.assertEqual(status, 200)
        self.assertAlmostEqual(single["score"], upload["score"], places=5)
        status, group = batch([self.file, self.file])
        self.assertEqual(status, 200)
        self.assertEqual(group["count"], 2)
        self.assertAlmostEqual(group["results"][0]["score"], single["score"], places=5)
        self.assertTrue(call("/healthz")[1]["model_loaded"])
        print("fixture:", upload["label"], upload["score"])

    def test_reject_oversize_header_before_body(self):
        conn = http.client.HTTPConnection("127.0.0.1", 8000, timeout=5)
        try:
            conn.putrequest("POST", UPLOAD)
            conn.putheader("Content-Type", FORM)
            conn.putheader("Content-Length", str(LIMIT + 65537))
            conn.endheaders()
            self.assertEqual(conn.getresponse().status, 413)
        finally:
            conn.close()

    def test_chunked_over_request_limit(self):
        chunks = [part(b"")[:-2], *([bytes(65536)] * (LIMIT // 65536 + 1)), b"\r\n" + END]
        self.assertEqual(call(UPLOAD, iter(chunks), chunked=True)[0], 413)

    def test_exact_file_limit_and_one_over(self):
        data = png().ljust(LIMIT, b"\0")
        self.assertEqual(call(UPLOAD, part(data) + END)[0], 200)
        self.assertEqual(call(UPLOAD, part(data + b"x") + END)[0], 413)

    def test_multiple_files(self):
        self.assertEqual(call(UPLOAD, part(png()) * 2 + END)[0], 400)

    def test_reject_formats(self):
        for data, name in [(b"invalid", "f.png"), (png(), "f.jpg"), (png(), "f.txt")]:
            with self.subTest(name=name):
                self.assertEqual(call(UPLOAD, part(data, name) + END)[0], 415)

    def test_dimensions(self):
        for size in [(8193, 1), (5000, 4001)]:
            self.assertEqual(call(UPLOAD, part(png(size)) + END)[0], 413)

    def test_restricted_paths(self):
        for path in ["sample.png", "/tmp/sample.png", self.folder / ".." / "sample.png"]:
            self.assertEqual(path_call(path)[0], 403)
        self.assertEqual(batch([self.file, "/tmp/sample.png"])[0], 403)
        self.assertEqual(path_call(self.folder / "missing.png")[0], 404)

    def test_symlinks_and_special_files(self):
        link = self.folder / "link.png"
        link.symlink_to(self.file)
        parent = self.folder / "subdir"
        parent.symlink_to(self.folder, target_is_directory=True)
        fifo = self.folder / "pipe.png"
        os.mkfifo(fifo)
        self.assertEqual(path_call(link)[0], 403)
        self.assertEqual(path_call(parent / self.file.name)[0], 403)
        self.assertEqual(path_call(fifo)[0], 400)

    def test_path_limit(self):
        large = self.folder / "large.png"
        with large.open("wb") as f:
            f.truncate(LIMIT + 1)
        self.assertEqual(path_call(large)[0], 413)
        self.assertEqual(batch([large])[0], 413)

    def test_batch_limits(self):
        self.assertEqual(batch([])[0], 422)
        self.assertEqual(batch([self.file] * 17)[0], 422)
        self.assertEqual(batch(["x" * 65536])[0], 413)
        big = self.folder / "big.png"
        big.write_bytes(png((4096, 4096)))
        self.assertEqual(batch([big] * 4)[0], 413)
