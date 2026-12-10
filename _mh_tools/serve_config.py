# 本地远程配置服务器（测试热更新用）：把 config.json 放到同目录即可
# 用法：python serve_config.py [端口] [配置文件]
import http.server, json, os, sys, socketserver

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8896
CFG = sys.argv[2] if len(sys.argv) > 2 else 'config.json'
DIR = os.path.dirname(os.path.abspath(__file__))


class H(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split('?')[0].lstrip('/')
        if path in ('config.json', CFG):
            try:
                with open(os.path.join(DIR, CFG), 'r', encoding='utf-8') as f:
                    body = json.dumps(json.load(f), ensure_ascii=False).encode('utf-8')
            except Exception as e:
                body = json.dumps({'error': str(e)}).encode('utf-8')
                self.send_response(500)
                self.send_header('Content-Type', 'application/json; charset=utf-8')
                self.send_header('Cache-Control', 'no-store')
                self.end_headers()
                self.wfile.write(body)
                return
            self.send_response(200)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Access-Control-Allow-Origin', '*')
            self.end_headers()
            self.wfile.write(body)
            return
        return super().do_GET()

    def log_message(self, fmt, *args):
        sys.stderr.write('[cfg] ' + fmt % args + '\n')


if __name__ == '__main__':
    socketserver.TCPServer.allow_reuse_address = True
    with socketserver.TCPServer(('0.0.0.0', PORT), H) as httpd:
        print(f'远程配置服务器: http://127.0.0.1:{PORT}/config.json  (文件: {CFG})')
        httpd.serve_forever()
