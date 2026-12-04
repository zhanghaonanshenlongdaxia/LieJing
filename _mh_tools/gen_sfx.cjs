// 批量生成音效：把一份清单（name/prompt/seconds/seed）编译成"一个 prompt 多条分支"的工作流，一次提交
// 用法: node gen_sfx.cjs <spec.json> [prefix]
const fs = require('fs');
const http = require('http');

const HOST = '127.0.0.1';
const PORT = 8188;
const NEG = 'music, melody, song, speech, vocals, singing, ambient drone, silence';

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
  const spec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const prefix = process.argv[3] || 'sfx_mh';
  const wf = {
    1: { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: 'stable_audio_3_medium.safetensors' } },
    2: { class_type: 'CLIPLoader', inputs: { clip_name: 't5gemma_b_b_ul2.safetensors', type: 'stable_audio' } },
  };
  spec.forEach((s, i) => {
    const b = 10 + i * 10;
    wf[b] = { class_type: 'CLIPTextEncode', inputs: { text: s.prompt, clip: ['2', 0] } };
    wf[b + 1] = { class_type: 'CLIPTextEncode', inputs: { text: s.neg || NEG, clip: ['2', 0] } };
    wf[b + 2] = { class_type: 'ConditioningStableAudio', inputs: { positive: [String(b), 0], negative: [String(b + 1), 0], seconds_start: 0, seconds_total: s.seconds } };
    wf[b + 3] = { class_type: 'EmptyLatentAudio', inputs: { seconds: s.seconds, batch_size: 1 } };
    wf[b + 4] = { class_type: 'KSampler', inputs: { model: ['1', 0], seed: s.seed || 1000 + i, steps: s.steps || 40, cfg: s.cfg || 6, sampler_name: 'dpmpp_2m', scheduler: 'karras', positive: [String(b + 2), 0], negative: [String(b + 2), 1], latent_image: [String(b + 3), 0], denoise: 1 } };
    wf[b + 5] = { class_type: 'VAEDecodeAudio', inputs: { samples: [String(b + 4), 0], vae: ['1', 2] } };
    wf[b + 6] = { class_type: 'SaveAudio', inputs: { audio: [String(b + 5), 0], filename_prefix: `${prefix}/${s.name}` } };
  });
  const sub = await req('POST', '/prompt', { prompt: wf, client_id: 'mh-tools' });
  if (sub.code !== 200) {
    console.log('SUBMIT FAILED', sub.code, JSON.stringify(sub.json || sub.raw).slice(0, 3000));
    process.exit(1);
  }
  const id = sub.json.prompt_id;
  console.log('prompt_id', id, 'clips', spec.length);
  const t0 = Date.now();
  for (;;) {
    await new Promise((r) => setTimeout(r, 4000));
    const h = await req('GET', `/history/${id}`);
    const entry = h.json && h.json[id];
    if (entry) {
      const st = entry.status || {};
      if (st.status_str === 'error') {
        console.log('ERROR');
        for (const m of st.messages || []) if (m[0] === 'execution_error') console.log(JSON.stringify(m[1]).slice(0, 2500));
        process.exit(2);
      }
      if (st.completed) {
        console.log('DONE', ((Date.now() - t0) / 1000).toFixed(1) + 's');
        const files = [];
        for (const [, o] of Object.entries(entry.outputs || {})) for (const f of o.audio || []) files.push((f.subfolder ? f.subfolder + '/' : '') + f.filename);
        console.log(files.sort().join('\n'));
        process.exit(0);
      }
    }
    if (Date.now() - t0 > 3600 * 1000) {
      console.log('TIMEOUT');
      process.exit(3);
    }
  }
})();
