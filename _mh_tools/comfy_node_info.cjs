// 打印指定节点的输入参数细节（枚举值、默认值）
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
  const info = JSON.parse(await get('/object_info'));
  for (const n of process.argv.slice(2)) {
    const node = info[n];
    if (!node) {
      console.log(`- ${n}: 不存在`);
      continue;
    }
    console.log(`=== ${n}`);
    console.log('  outputs:', (node.output || []).map((o, i) => `${i}:${o}`).join(' '));
    for (const grp of ['required', 'optional']) {
      const g = (node.input || {})[grp] || {};
      for (const [k, v] of Object.entries(g)) {
        const type = Array.isArray(v) ? v[0] : v;
        let extra = '';
        if (Array.isArray(v) && Array.isArray(v[0])) extra = ' opts=' + JSON.stringify(v[0]).slice(0, 400);
        else if (Array.isArray(v) && v.length > 1) extra = ' default=' + JSON.stringify(v[1]);
        console.log(`  ${grp}.${k}: ${type}${extra}`);
      }
    }
  }
})();
