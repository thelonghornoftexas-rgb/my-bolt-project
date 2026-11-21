// One-shot migration pass 3: remaining dark surfaces -> light theme.
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'src', 'components');
const files = fs.readdirSync(dir).filter(f => f.endsWith('.tsx'));

const swaps = [
  // Dark sticky headers / hero gradients -> light
  [/rgba\(0,\s*0,\s*0,\s*0\.88\)/g, 'rgba(255,255,255,0.9)'],
  [/linear-gradient\(135deg, rgba\(20,20,28,0\.5\) 0%, rgba\(10,10,14,0\.3\) 5(0|8)%, rgba\(138,18,51,0\.15\) 100%\)/g, 'linear-gradient(135deg, rgba(230,240,255,0.6) 0%, rgba(255,255,255,0.4) 50%, rgba(0,102,255,0.06) 100%)'],
  // Dark form control backgrounds -> light
  [/rgba\(10,10,14,0\.6\)/g, 'rgba(15,23,42,0.03)'],
  // Camera button / small dark chips -> white with border
  [/style=\{\{ background: '#0a0a0e', border: '1(\.5)?px solid rgba\(0,102,255,0\.[45]\)'(, boxShadow: '0 2px 8px rgba\(0,0,0,0\.4\)')? \}\}/g, "style={{ background: '#ffffff', border: '1.5px solid #e2e8f0', boxShadow: '0 2px 8px rgba(15,23,42,0.15)' }}"],
  // Dark hero gradients in ConnectPeople
  [/linear-gradient\(135deg, #0c0c12 0%, #060608 60%, #0a0610 100%\)/g, 'linear-gradient(135deg, #e6f0ff 0%, #f8fafc 60%, #f0f4f8 100%)'],
  [/linear-gradient\(145deg, #0c0c12 0%, #060608 58%, #0a0610 100%\)/g, 'linear-gradient(145deg, #ffffff 0%, #f0f4f8 58%, #e6f0ff 100%)'],
  // CD_BLUE token (used as dark surface color)
  [/const CD_BLUE = '#0a0a0e';/g, "const CD_BLUE = '#102a43';"],
  // Leftover cream/white text colors on light surfaces
  [/'#ffb2c4'/g, "'#cc3300'"],
  [/'#e8a0b8'/g, "'#b31942'"],
  [/'#f87171'/g, "'#cc3300'"],
];

let total = 0;
for (const f of files) {
  const p = path.join(dir, f);
  let src = fs.readFileSync(p, 'utf8');
  let count = 0;
  for (const [re, to] of swaps) {
    src = src.replace(re, m => { count++; return to; });
  }
  if (count) {
    fs.writeFileSync(p, src);
    console.log(`${f}: ${count}`);
    total += count;
  }
}
console.log(`TOTAL: ${total}`);
