import http.server
import socketserver
import urllib.request
import urllib.parse
import json
import threading
import time

PORT = 8000

class Proxy(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/api/chart"):
            # 解析前端發來的請求 URL
            parsed_url = urllib.parse.urlparse(self.path)
            query_params = urllib.parse.parse_qs(parsed_url.query)
            
            symbol = query_params.get("symbol", [None])[0]
            period1 = query_params.get("period1", [None])[0]
            period2 = query_params.get("period2", [None])[0]

            if not all([symbol, period1, period2]):
                self.send_response(400)
                self.send_header("Content-type", "application/json")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.end_headers()
                self.wfile.write(json.dumps({"error": "Missing required query parameters"}).encode('utf-8'))
                return

            # 對股票代碼進行 URL 編碼以處理特殊字元 (例如 '/')
            encoded_symbol = urllib.parse.quote(symbol)

            # 由後端代理向 Yahoo Finance 發送請求
            yahoo_url = f"https://query1.finance.yahoo.com/v8/finance/chart/{encoded_symbol}?period1={period1}&period2={period2}&interval=1d"
            
            try:
                # 偽裝成瀏覽器發送請求
                headers = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36'}
                req = urllib.request.Request(yahoo_url, headers=headers)

                with urllib.request.urlopen(req) as response:
                    # 獲取 Yahoo 的回應
                    data = response.read()
                    
                    # 將 Yahoo 的回應轉發給前端
                    self.send_response(response.status)
                    self.send_header("Content-type", "application/json")
                    self.send_header("Access-Control-Allow-Origin", "*")
                    self.end_headers()
                    self.wfile.write(data)

            except urllib.error.HTTPError as e:
                self.send_response(e.code)
                self.send_header("Content-type", "application/json")
                self.send_header("Access-Control-Allow-Origin", "*")
                self.end_headers()
                self.wfile.write(json.dumps({"error": f"Failed to fetch from Yahoo Finance: {e}"}).encode('utf-8'))
            
            return
            
        # 對於非 API 請求，回退到提供本地文件（index.html, script.js 等）
        return http.server.SimpleHTTPRequestHandler.do_GET(self)

# 創建伺服器
httpd = socketserver.TCPServer(('', PORT), Proxy)

# 在背景執行緒中啟動伺服器
server_thread = threading.Thread(target=httpd.serve_forever)
# 當主執行緒結束時，自動結束伺服器執行緒
server_thread.daemon = True
server_thread.start()

print(f"Serving at port {PORT}")
print(f"Please open http://localhost:{PORT} in your browser")
print("Press Ctrl+C to stop the server.")

try:
    # 保持主執行緒運行
    while server_thread.is_alive():
        time.sleep(1)
except KeyboardInterrupt:
    print("\nCtrl+C received, shutting down server...")
    # 通知伺服器執行緒關閉
    httpd.shutdown()
    httpd.server_close()
    print("Server shut down.")