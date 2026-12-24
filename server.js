// 本機版服務：只開放這台電腦連線，只會寫入 europe-trip-2027.local.json
const http = require('http'), fs = require('fs'), path = require('path');
const { createHash } = require('crypto'), { spawn } = require('child_process');
const PORT = Number(process.env.PORT) || 5127, URL_ = `http://127.0.0.1:${PORT}`;
const at = f => path.join(__dirname, f);
const DATA = at('europe-trip-2027.local.json'), SEED = at('europe-trip-2027.json');
const HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
const hash = b => createHash('sha256').update(b).digest('hex');

// 第一次啟動時，以 europe-trip-2027.json 建立本機資料
if (!fs.existsSync(DATA)) fs.copyFileSync(SEED, DATA);

const send = (res, code, body, type = 'application/json; charset=utf-8') => {
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Trip': '1' });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
};
const save = (req, res, raw) => {
  let buf, sha;
  try {
    const body = JSON.parse(raw);
    sha = body.sha; buf = Buffer.from(body.content, 'base64');
    if (!Array.isArray(JSON.parse(buf.toString('utf8')).items)) throw Error();
  } catch { return send(res, 400, { message: 'invalid JSON' }); }
  if (sha !== hash(fs.readFileSync(DATA))) return send(res, 409, { message: 'changed' });
  fs.writeFileSync(DATA + '.tmp', buf);
  fs.renameSync(DATA + '.tmp', DATA);
  send(res, 200, { content: { sha: hash(buf) } });
};
const server = http.createServer((req, res) => {
  try {
    if (!HOSTS.includes(req.headers.host)) return send(res, 403, { message: 'forbidden' });
    const url = req.url.split('?')[0];
    if (req.method === 'GET' && (url === '/' || url === '/index.html'))
      return send(res, 200, fs.readFileSync(at('index.html')), 'text/html; charset=utf-8');
    if (url !== '/api/checklist') return send(res, 404, { message: 'not found' });
    if (req.method === 'GET') {
      const b = fs.readFileSync(DATA);
      return send(res, 200, { sha: hash(b), content: b.toString('base64') });
    }
    if (req.method !== 'PUT') return send(res, 405, { message: 'method not allowed' });
    // 擋掉其他網站偷偷寫入
    if (!HOSTS.some(h => req.headers.origin === 'http://' + h)) return send(res, 403, { message: 'forbidden' });
    const parts = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > 2e6) req.destroy(); else parts.push(c); });
    req.on('end', () => { try { save(req, res, Buffer.concat(parts).toString('utf8')); } catch (e) { console.error(e.message); send(res, 500, { message: 'write failed' }); } });
  } catch (e) { console.error(e.message); send(res, 500, { message: 'server error' }); }
});
const open = () => { if (!process.env.NO_OPEN) spawn('cmd', ['/c', 'start', '', URL_], { detached: true, stdio: 'ignore' }).unref(); };
server.on('error', e => {
  if (e.code !== 'EADDRINUSE') { console.error(e.message); process.exit(1); }
  http.get(URL_ + '/api/checklist', r => {
    r.resume();
    if (r.headers['x-trip']) { console.log('已經在執行，直接開啟網頁。'); open(); }
    else { console.error(`連接埠 ${PORT} 被其他程式使用。`); process.exitCode = 1; }
  }).on('error', () => { console.error(`連接埠 ${PORT} 被其他程式使用。`); process.exitCode = 1; });
});
server.listen(PORT, '127.0.0.1', () => { console.log(`本機版已啟動：${URL_}\n使用期間請保持這個視窗開啟，關閉視窗即停止。`); open(); });
