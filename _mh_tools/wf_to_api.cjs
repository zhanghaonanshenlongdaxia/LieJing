// 把 ComfyUI 的 UI 工作流（litegraph 格式）转成 /prompt 用的 API 格式
// 用法: node wf_to_api.cjs <ui_workflow.json> <out_api.json> [覆盖 JSON]
//   覆盖 JSON 形如 { "<节点id>": { "<输入名>": 值 } }，用来换图片名、改种子等
const fs = require('fs');
const http = require('http');

const HOST = '127.0.0.1';
const PORT = 8188;

// 不参与执行的节点
const SKIP = new Set(['Note', 'MarkdownNote', 'PreviewImage', 'Preview3DAdvanced', 'Preview3D', 'MaskPreview', 'PrimitiveInt', 'PrimitiveBoolean', 'PrimitiveFloat', 'PrimitiveString']);
// 这些节点即使在 SKIP 里也要保留（它们是纯值节点，被别人引用）
const KEEP_PRIMITIVE = true;
const CONTROL = new Set(['fixed', 'increment', 'decrement', 'randomize']);

function get(path) {
  return new Promise((res, rej) => {
    http.get({ host: HOST, port: PORT, path }, (r) => {
      let d = '';
      r.on('data', (c) => (d += c));
      r.on('end', () => res(JSON.parse(d)));
    }).on('error', rej);
  });
}

(async () => {
  const ui = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const overrides = process.argv[4] ? JSON.parse(fs.readFileSync(process.argv[4], 'utf8')) : {};
  const info = await get('/object_info');

  const linkById = new Map();
  for (const l of ui.links || []) linkById.set(l[0], { from: l[1], slot: l[2], to: l[3], toSlot: l[4], type: l[5] });

  // 哪些节点被引用（原始值节点只在被引用时保留）
  const used = new Set();
  for (const l of ui.links || []) used.add(l[1]);

  const api = {};
  for (const n of ui.nodes || []) {
    if (SKIP.has(n.type) && !(KEEP_PRIMITIVE && used.has(n.id))) continue;
    if (n.mode === 4) continue; // 已被禁用（bypass）
    const def = info[n.type];
    if (!def) {
      console.error('未知节点类型（ComfyUI 里没有）:', n.type, 'id', n.id);
      continue;
    }
    const req = (def.input && def.input.required) || {};
    const opt = (def.input && def.input.optional) || {};
    const all = { ...req, ...opt };
    const widgetNames = [];
    for (const [k, v] of Object.entries(all)) {
      const t = v[0];
      const isSocket = typeof t === 'string' && /^[A-Z][A-Z0-9_]*$/.test(t) && !['INT', 'FLOAT', 'STRING', 'BOOLEAN'].includes(t);
      if (!isSocket) widgetNames.push(k);
    }
    const inputs = {};
    // 连线
    for (const inp of n.inputs || []) {
      if (inp.link == null) continue;
      const l = linkById.get(inp.link);
      if (!l) continue;
      inputs[inp.name] = [String(l.from), l.slot];
    }
    // 控件值
    let wv = n.widgets_values;
    if (wv && !Array.isArray(wv) && typeof wv === 'object') {
      for (const [k, v] of Object.entries(wv)) if (!(k in inputs)) inputs[k] = v;
    } else if (Array.isArray(wv)) {
      const vals = wv.slice();
      // 去掉 seed 后面跟着的 control_after_generate
      const cleaned = [];
      for (let i = 0; i < vals.length; i++) {
        const v = vals[i];
        const nextName = widgetNames[cleaned.length];
        if (typeof v === 'string' && CONTROL.has(v) && nextName && nextName !== 'control_after_generate') continue;
        cleaned.push(v);
      }
      for (let i = 0; i < widgetNames.length && i < cleaned.length; i++) {
        const k = widgetNames[i];
        if (k in inputs) continue;
        inputs[k] = cleaned[i];
      }
    }
    const ov = overrides[String(n.id)];
    if (ov) Object.assign(inputs, ov);
    api[String(n.id)] = { class_type: n.type, inputs, _meta: { title: n.title || n.type } };
  }
  fs.writeFileSync(process.argv[3], JSON.stringify(api, null, 1));
  console.log('节点', Object.keys(api).length, '→', process.argv[3]);
})();
