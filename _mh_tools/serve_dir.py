# -*- coding: utf-8 -*-
"""临时静态服务器：伺服某个目录，带 CORS 头（给浏览器里的 three.js 加载 .glb 用）。

用法: python serve_dir.py <目录> <端口>
"""
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *a):
        pass


def main():
    d = sys.argv[1] if len(sys.argv) > 1 else r"C:\Users\zhn\Downloads"
    port = int(sys.argv[2]) if len(sys.argv) > 2 else 8899
    os.chdir(d)
    srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print("serving %s on http://127.0.0.1:%d" % (d, port), flush=True)
    srv.serve_forever()


if __name__ == "__main__":
    main()
