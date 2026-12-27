"""Serves the test version of Wildclass on this computer only, and opens it."""
import functools
import http.server
import pathlib
import webbrowser

PORT = 4173


class Handler(http.server.SimpleHTTPRequestHandler):
    # Windows can have other types for these in its registry, and then nothing runs.
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".css": "text/css",
    }

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


game = pathlib.Path(__file__).parent / "game"
handler = functools.partial(Handler, directory=str(game))
address = f"http://localhost:{PORT}/"
print(f"Wildclass runs at {address}. Close this window when you are done.")
with http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler) as server:
    webbrowser.open(address)
    server.serve_forever()
