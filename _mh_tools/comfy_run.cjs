// 提交 ComfyUI 工作流（API 格式）并等待完成
// 用法: node comfy_run.cjs <workflow.json> [timeoutSec]
const fs = require('fs');
const http = require('http');

const HOST = '127.0.0.1';
const PORT = 8188;

function req(method, path, body) {
  return new Promise((res, rej) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request(
      { host: HOST, port: PORT, path, method, headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {} },
      (rs) => {
        let d = '';
        rs.on('data', (c) => (d += c));
        rs.on('end', () => {
          try {
            res({ code: rs.statusCode, json: d ? JSON.parse(d) : null });
          } catch (e) {
            res({ code: rs.statusCode, json: null, raw: d });
          }
        });
      },
    );
    r.on('error', rej);
    if (data) r.write(data);
    r.end();
  });
}

(async () => {
  const wf = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const timeout = (+process.argv[3] || 900) * 1000;
  const sub = await req('POST', '/prompt', { prompt: wf, client_id: 'mh-tools' });
  if (sub.code !== 200) {
    console.log('SUBMIT FAILED', sub.code, JSON.stringify(sub.json || sub.raw).slice(0, 2000));
    process.exit(1);
  }
  const id = sub.json.prompt_id;
  console.log('prompt_id', id);
  const t0 = Date.now();
  for (;;) {
    await new Promise((r) => setTimeout(r, 3000));
    const h = await req('GET', `/history/${id}`);
    const entry = h.json && h.json[id];
    if (entry) {
      const st = entry.status || {};
      if (st.status_str === 'error' || st.completed === false) {
        console.log('ERROR', JSON.stringify(st).slice(0, 3000));
        for (const m of st.messages || []) {
          if (m[0] === 'execution_error' || m[0] === 'execution_interrupted') console.log('MSG', JSON.stringify(m[1]).slice(0, 3000));
        }
        process.exit(2);
      }
      if (st.completed) {
        const out = [];
        for (const [node, o] of Object.entries(entry.outputs || {})) {
          for (const k of ['audio', 'images', 'gltf', 'meshes']) {
            for (const f of o[k] || []) out.push({ node, type: k, filename: f.filename, subfolder: f.subfolder || '', folder: f.type || 'output' });
          }
        }
        console.log('DONE', ((Date.now() - t0) / 1000).toFixed(1) + 's');
        for (const f of out) console.log('FILE', f.folder, f.subfolder ? f.subfolder + '/' : '', f.filename);
        process.exit(0);
      }
    }
    if (Date.now() - t0 > timeout) {
      console.log('TIMEOUT');
      process.exit(3);
    }
  }
})();
