// 布局版本迁移验证：旧存档里的布局（锁定的旧默认值）应换成新默认值；用户手动改过的项应保留
const puppeteer = require('puppeteer-core');
(async () => {
  const browser = await puppeteer.launch({
    executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    headless: 'new',
    args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const page = await browser.newPage();
  await page.emulate({
    viewport: { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  });
  const logs = [];
  page.on('pageerror', (e) => logs.push('[pageerror] ' + e.message));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const say = (k, v) => console.log(k + ' = ' + JSON.stringify(v));

  await page.goto('http://127.0.0.1:5173/?quality=low&touch=1', { waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(1200);
  say('新存档的布局版本', await page.evaluate("(()=>__mh.save.options.touchLayoutV)()"));

  // 伪造一份"旧手机存档"：锁定 / 攻击都是最早的默认值，攻击另外被用户手动拖到别处
  const seeded = await page.evaluate(`(()=>{
    const k='mh-wildlands-save-v1';
    const s=JSON.parse(localStorage.getItem(k));
    const old={
      stick:{cx:0.145,cy:0.74,s:1,on:true},
      itemPrev:{cx:0.055,cy:0.45,s:1,on:true},
      item:{cx:0.145,cy:0.45,s:1,on:true},
      itemNext:{cx:0.235,cy:0.45,s:1,on:true},
      attack:{cx:0.5,cy:0.4,s:1.3,on:true},   // 用户手动改过 → 应保留
      special:{cx:0.965,cy:0.655,s:1,on:true},
      dodge:{cx:0.755,cy:0.655,s:1,on:true},
      lock:{cx:0.86,cy:0.51,s:1,on:true},      // 旧默认值 → 应换成新默认值
      sprint:{cx:0.66,cy:0.52,s:1,on:true},
      interact:{cx:0.86,cy:0.33,s:1,on:true},
      sheathe:{cx:0.74,cy:0.33,s:1,on:true},
      menu:{cx:0.955,cy:0.065,s:1,on:true}
    };
    s.options.touchLayout=old;
    delete s.options.touchLayoutV; // 老存档没有版本号
    localStorage.setItem(k,JSON.stringify(s));
    return old;
  })()`);
  say('伪造的旧存档', { lock: seeded.lock, attack: seeded.attack });

  await page.reload({ waitUntil: 'load', timeout: 90000 });
  await page.waitForFunction('window.__mh', { timeout: 60000 });
  await sleep(1500);
  const after = await page.evaluate("(()=>({v:__mh.save.options.touchLayoutV,lock:__mh.touch.getLayout().lock,attack:__mh.touch.getLayout().attack,item1:__mh.touch.getLayout().item1,lockPx:Math.round(document.querySelector('.tbtn[data-id=lock]').getBoundingClientRect().width)}))()");
  say('迁移后', after);
  say('锁定是否换成新默认值（s 应 0.8）', after.lock.s === 0.8);
  say('攻击是否保留用户改动（cx 0.5 / s 1.3）', after.attack.cx === 0.5 && after.attack.s === 1.3);
  say('道具键是否用新默认', after.item1.cx === 0.48 && after.item1.cy === 0.9);

  console.log('--- logs (' + logs.length + ')'); console.log(logs.join('\n'));
  await browser.close();
})();
