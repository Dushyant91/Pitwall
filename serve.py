"""Local server for PITWALL that never lets the browser cache old pages.

Run from this folder:  python serve.py        (port 8080, reachable from phones on the same Wi-Fi)
                       python serve.py 5173   (any other port)
"""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


class NoCacheHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header('Cache-Control', 'no-cache, must-revalidate')
        super().end_headers()


port = int(sys.argv[1]) if len(sys.argv) > 1 else 8080
handler = partial(NoCacheHandler, directory=str(Path(__file__).resolve().parent))
print(f'PITWALL on http://localhost:{port}  (Ctrl+C to stop)')
ThreadingHTTPServer(('0.0.0.0', port), handler).serve_forever()
