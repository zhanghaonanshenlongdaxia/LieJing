// 生成"全部装备逐件预览"的验收步骤：steps_allgear.json
const fs = require('fs');
const steps = [
  {
    wait: 2,
    eval: "(()=>{const g=__mh;g.save.owned={gs:[0,1,2,3,4],ls:[0,1,2,3,4],db:[0,1,2,3,4],armor:[0,1,2,3,4]};g.save.tier={gs:0,ls:0,db:0};g.save.armor=0;g.save.weapon='gs';g.applyGear();g.toBoard();return 1})()",
    log: true,
    wait: 1,
  },
  { eval: "(()=>{document.querySelector('[data-a=vault]').click();return 'open'})()", log: true, wait: 3 },
];
const slots = [
  ['gs', 5],
  ['ls', 5],
  ['db', 5],
  ['armor', 5],
];
for (const [slot, n] of slots) {
  steps.push({ eval: `(()=>{document.querySelector('[data-t=${slot}]').click();return '${slot}'})()`, log: true, wait: 1 });
  for (let i = 0; i < n; i++) {
    steps.push({
      eval: `(()=>{const bs=[...document.querySelectorAll('[data-pv]')];const b=bs[${i}];if(!b)return 'no btn';if(!b.classList.contains('pv-on'))b.click();return '${slot}${i + 1}'})()`,
      log: true,
      wait: 2,
      shot: `all_${slot}${i + 1}`,
    });
  }
}
steps.push({ eval: "(()=>{const g=__mh;return {err:g.errors,ai:(g.hunter.rig._aiPieces||[]).length}})()", log: true });
fs.writeFileSync(__dirname + '/steps_allgear.json', JSON.stringify(steps, null, 1));
console.log('steps', steps.length);
