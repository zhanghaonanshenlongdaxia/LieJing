// 列出 ComfyUI 里与音频相关的节点及其输入参数
const fs = require('fs');
const http = require('http');

function get(path) {
  return new Promise((res, rej) => {
    http.get({ host: '127.0.0.1', port: 8188, path }, (r) => {
      let d = '';
      r.on('data', (c) => (d += c));
      r.on('end', () => res(d));
    }).on('error', rej);
  });
}

(async () => {
  const raw = await get('/object_info');
  const info = JSON.parse(raw);
  const names = Object.keys(info);
  console.log('total nodes:', names.length);
  const pat = new RegExp(process.argv[2] || 'Audio|Ace|Step|Save', 'i');
  for (const n of names.sort()) {
    if (!pat.test(n)) continue;
    const node = info[n];
    const req = node.input && node.input.required ? Object.keys(node.input.required) : [];
    const opt = node.input && node.input.optional ? Object.keys(node.input.optional) : [];
    console.log(`- ${n} [${node.output_node ? 'output' : ''}] req=${req.join(',')} opt=${opt.join(',')}`);
  }
})();
