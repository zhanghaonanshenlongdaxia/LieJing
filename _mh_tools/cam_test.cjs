// 试机位：几组不同相机参数，各截一帧对比
const fs = require('fs');
const path = require('path');
const puppeteer = require('puppeteer-core');
const EXE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const ROOT = 'D:\\WebGames\\WILDLANDS\\shots\\trailer';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await puppeteer.launch({ executablePath: EXE, headless: false, args: ['--no-sandbox', '--use-angle=d3d11', '--enable-gpu-rasterization', '--window-size=1936,1120', '--window-position=0,0', '--hide-scrollbars', '--mute-audio'] });
  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080 });
  await page.goto('http://127.0.0.1:5173/?quality=high&nosave=1', { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__mh', { timeout: 90000 });
  await sleep(2500);
  await page.evaluate("(()=>{__mh.startQuest('q1');return 1})()");
  await sleep(3000);
  await page.evaluate("(()=>{document.querySelector('.hud').style.display='none';return 1})()");
  await page.evaluate(`(()=>{
    window.__cine={yaw:0,dist:8,pitch:0.3,fy:1.4,fz:0.5};
    const g=__mh;
    const apply=()=>{const c=g.cam,cf=window.__cine,h=g.hunter,m=g.monsters[0];
      c.locked=null;
      c.focus.set(h.pos.x+(m.pos.x-h.pos.x)*cf.fz, cf.fy, h.pos.z+(m.pos.z-h.pos.z)*cf.fz);
      c.yaw=cf.yaw;c.dist=cf.dist;c.pitch=cf.pitch;c.trauma=0;
      requestAnimationFrame(apply);};
    requestAnimationFrame(apply);return 1;})()`);
  await page.evaluate(`(()=>{const g=__mh,m=g.monsters[0],h=g.hunter;
    h.setWeapon('gs',4,0);h.invuln=999;h.state='move';
    m.pos.x=58;m.pos.z=58;m.state='combat';
    const a=2.0;h.pos.x=m.pos.x+Math.sin(a)*5.5;h.pos.z=m.pos.z+Math.cos(a)*5.5;
    h.yaw=Math.atan2(m.pos.x-h.pos.x,m.pos.z-h.pos.z);m.yaw=Math.atan2(h.pos.x-m.pos.x,h.pos.z-m.pos.z);
    window.__cine.yaw=Math.atan2(m.pos.x-h.pos.x,m.pos.z-h.pos.z)+1.45;return 1;})()`);
  const cands = [
    { name: 'A_pitch30_d8', dist: 8, pitch: 0.30, fy: 1.4, fz: 0.5 },
    { name: 'B_pitch22_d6', dist: 6, pitch: 0.22, fy: 1.5, fz: 0.45 },
    { name: 'C_pitch38_d10', dist: 10, pitch: 0.38, fy: 1.6, fz: 0.5 },
    { name: 'D_pitch16_d5', dist: 5, pitch: 0.16, fy: 1.7, fz: 0.35 },
  ];
  for (const c of cands) {
    await page.evaluate((cc) => { Object.assign(window.__cine, cc); return 1; }, c);
    await sleep(1200);
    fs.writeFileSync(path.join(ROOT, `cam_${c.name}.jpg`), await page.screenshot({ type: 'jpeg', quality: 90 }));
    console.log('shot ' + c.name);
  }
  await browser.close();
  // 拼图
  const { execSync } = require('child_process');
  execSync(`ffmpeg -y -i "${path.join(ROOT, 'cam_A_pitch30_d8.jpg')}" -i "${path.join(ROOT, 'cam_B_pitch22_d6.jpg')}" -i "${path.join(ROOT, 'cam_C_pitch38_d10.jpg')}" -i "${path.join(ROOT, 'cam_D_pitch16_d5.jpg')}" -filter_complex "[0:v]scale=640:360[a];[1:v]scale=640:360[b];[2:v]scale=640:360[c];[3:v]scale=640:360[d];[a][b]hstack[t];[c][d]hstack[u];[t][u]vstack" "${path.join(ROOT, '_camcmp.jpg')}"`, { stdio: 'ignore' });
  console.log('done');
})();
