# 開発用の簡易サーバー。古い JS/CSS を残さないよう no-store を付ける。このPCからだけ開ける。
# 使い方: python tools/serve.py [ポート]  → http://127.0.0.1:8820/
import http.server, os, sys

class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        super().end_headers()

os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
port = int(sys.argv[1]) if len(sys.argv) > 1 else 8820
http.server.ThreadingHTTPServer(("127.0.0.1", port), NoCache).serve_forever()
