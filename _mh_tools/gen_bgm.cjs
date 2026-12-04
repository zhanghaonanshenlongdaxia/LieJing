// 批量生成 BGM：ACE-Step 1.5 XL turbo（照 D:\GodotGame\炼丹新房\tools\gen_audio.py 的可用配方）
// 用法: node gen_bgm.cjs <spec.json> [prefix]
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
  const spec = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
  const prefix = process.argv[3] || 'bgm_mh';
  const wf = {
    1: { class_type: 'UNETLoader', inputs: { unet_name: 'acestep_v1.5_xl_turbo_bf16.safetensors', weight_dtype: 'default' } },
    2: { class_type: 'DualCLIPLoader', inputs: { clip_name1: 'qwen_0.6b_ace15.safetensors', clip_name2: 'qwen_4b_ace15.safetensors', type: 'ace', device: 'default' } },
    3: { class_type: 'VAELoader', inputs: { vae_name: 'ace_1.5_vae.safetensors' } },
    4: { class_type: 'ModelSamplingAuraFlow', inputs: { model: ['1', 0], shift: 3.0 } },
  };
  spec.forEach((s, i) => {
    const b = 10 + i * 10;
    wf[b] = {
      class_type: 'TextEncodeAceStepAudio1.5',
      inputs: {
        clip: ['2', 0],
        tags: s.tags,
        lyrics: '',
        seed: s.seed,
        bpm: s.bpm,
        duration: s.seconds,
        timesignature: '4',
        language: 'en',
        keyscale: s.keyscale,
        generate_audio_codes: true,
        cfg_scale: 2.0,
        temperature: 0.85,
        top_p: 0.9,
        top_k: 0,
        min_p: 0,
      },
    };
    wf[b + 1] = { class_type: 'ConditioningZeroOut', inputs: { conditioning: [String(b), 0] } };
    wf[b + 2] = { class_type: 'EmptyAceStep1.5LatentAudio', inputs: { seconds: s.seconds, batch_size: 1 } };
    wf[b + 3] = { class_type: 'KSampler', inputs: { model: ['4', 0], positive: [String(b), 0], negative: [String(b + 1), 0], latent_image: [String(b + 2), 0], seed: s.seed, steps: 8, cfg: 1.0, sampler_name: 'euler', scheduler: 'simple', denoise: 1.0 } };
    wf[b + 4] = { class_type: 'VAEDecodeAudio', inputs: { samples: [String(b + 3), 0], vae: ['3', 0] } };
    wf[b + 5] = { class_type: 'SaveAudio', inputs: { audio: [String(b + 4), 0], filename_prefix: `${prefix}/${s.name}` } };
  });
  const sub = await req('POST', '/prompt', { prompt: wf, client_id: 'mh-tools' });
  if (sub.code !== 200) {
    console.log('SUBMIT FAILED', sub.code, JSON.stringify(sub.json || sub.raw).slice(0, 3000));
    process.exit(1);
  }
  const id = sub.json.prompt_id;
  console.log('prompt_id', id, 'tracks', spec.length);
  const t0 = Date.now();
  for (;;) {
    await new Promise((r) => setTimeout(r, 5000));
    const h = await req('GET', `/history/${id}`);
    const entry = h.json && h.json[id];
    if (entry) {
      const st = entry.status || {};
      if (st.status_str === 'error') {
        console.log('ERROR');
        for (const m of st.messages || []) if (m[0] === 'execution_error') console.log(JSON.stringify(m[1].exception_message), JSON.stringify(m[1].traceback || []).slice(0, 600));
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
