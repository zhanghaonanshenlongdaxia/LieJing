// 刷新商店截图的 manifest.json（尺寸 / 大小 / 上传命令跟着实际文件更新）
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = 'D:\\WebGames\\WILDLANDS';
const DIR = path.join(ROOT, 'taptap_assets', 'screenshots');
const MAN = path.join(DIR, 'manifest.json');
const APP = 1144069;
const DEV = 58792;

const files = fs.readdirSync(DIR).filter((f) => /^\d\d_.*\.(png|jpg|jpeg)$/i.test(f)).sort();

function pngSize(buf) {
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}
function jpgSize(buf) {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const m = buf[i + 1];
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return { width: 0, height: 0 };
}

const candidates = files.map((name) => {
  const p = path.join(DIR, name);
  const buf = fs.readFileSync(p);
  const isPng = /\.png$/i.test(name);
  const { width, height } = isPng ? pngSize(buf) : jpgSize(buf);
  const rel = path.join('taptap_assets', 'screenshots', name);
  return {
    path: rel,
    name,
    format: isPng ? 'png' : 'jpg',
    width,
    height,
    file_size: buf.length,
    valid: width >= 1280 && height >= 720 && buf.length <= 4194304,
    upload_command:
      `taptap-cli upload "${rel}" --app-id ${APP} --dev-id ${DEV} --idempotency-key <stable-image-intent-key> --yes`,
  };
});

const old = JSON.parse(fs.readFileSync(MAN, 'utf8'));
const man = Object.assign({}, old, {
  candidates,
  input: 'taptap_assets\\screenshots',
  updated_at: new Date().toISOString(),
});
fs.writeFileSync(MAN, JSON.stringify(man, null, 2));
console.log('manifest 已更新：' + candidates.length + ' 张');
for (const c of candidates) {
  console.log(`  ${c.name}  ${c.width}x${c.height}  ${Math.round(c.file_size / 1024)}KB  有效=${c.valid}`);
}
const bad = candidates.filter((c) => !c.valid);
if (bad.length) {
  console.log('！有不合规的：' + bad.map((b) => b.name).join(', '));
  process.exit(1);
}
console.log('全部合规（≥1280×720，≤4MB）');
