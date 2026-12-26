"""Plays the wish version on this PC only. Close the window to stop. Temporary."""
import functools
import http.server
import pathlib
import webbrowser

PORT = 4173


class Handler(http.server.SimpleHTTPRequestHandler):
    # Windows can list .js as plain text, and browsers refuse to run that.
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".css": "text/css",
        ".html": "text/html",
    }

    def guess_type(self, path):
        return self.extensions_map.get(pathlib.Path(path).suffix.lower()) or super().guess_type(path)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


folder = pathlib.Path(__file__).parent / "game"
handler = functools.partial(Handler, directory=str(folder))
with http.server.ThreadingHTTPServer(("127.0.0.1", PORT), handler) as server:
    print(f"The wish version runs at http://localhost:{PORT}. Close this window to stop it.")
    webbrowser.open(f"http://localhost:{PORT}")
    server.serve_forever()
