/* 极简静态服务器 —— 只为本地预览，线上是 GitHub Pages
 *
 *   node server.js           # http://localhost:8787
 *   PORT=3000 node server.js
 *
 * 页面所有数据都由浏览器直接向腾讯行情 / TradingView 请求，
 * 这里不做任何代理、不存任何快照，只负责把 public/ 发出去。
 */
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

// 仓库里文件就在本目录；本地开发时可能在 public/ 下
const ROOT = fs.existsSync(path.join(__dirname, 'public', 'index.html'))
  ? path.join(__dirname, 'public')
  : __dirname;
const PORT = process.env.PORT || 8787;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0]);
  let file = path.join(ROOT, url === '/' ? 'index.html' : url);
  if (!file.startsWith(ROOT)) { res.writeHead(403).end('forbidden'); return; }
  fs.stat(file, (err, st) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('404'); return; }
    if (st.isDirectory()) file = path.join(file, 'index.html');
    fs.readFile(file, (e, buf) => {
      if (e) { res.writeHead(404).end('404'); return; }
      res.writeHead(200, {
        'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      res.end(buf);
    });
  });
}).listen(PORT, () => console.log(`HK valuation board → http://localhost:${PORT}`));
