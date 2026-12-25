import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const src=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../src'),read=name=>fs.readFileSync(path.join(src,name),'utf8');
const css=read('Styles.html'),client=read('Client.html'),index=read('Index.html');
const tokens=block=>Object.fromEntries([...block.matchAll(/--([\w]+):(#[0-9a-f]{3,6})/g)].map(match=>[match[1],match[2]]));
const dark=tokens(css.match(/:root\{[\s\S]*?\}/)[0]),light={...dark,...tokens(css.match(/\[data-theme=light\]\{[\s\S]*?\}/)[0])};
const luminance=hex=>{const full=hex.length===4?hex.replace(/[0-9a-f]/g,'$&$&'):hex,[r,g,b]=[1,3,5].map(i=>parseInt(full.slice(i,i+2),16)/255).map(v=>v<=.03928?v/12.92:((v+.055)/1.055)**2.4);return .2126*r+.7152*g+.0722*b;};
const contrast=(a,b)=>{const [hi,lo]=[luminance(a),luminance(b)].sort((x,y)=>y-x);return (hi+.05)/(lo+.05);};

test('text stays readable in both themes (WCAG AA, 4.5:1)',()=>{
  const pairs=[['text','bg'],['text','card'],['text','soft'],['muted','bg'],['muted','card'],['muted','soft'],['accentInk','accent'],['heroText','hero'],['heroMuted','hero'],['okText','ok'],['warnText','warn'],['dangerText','dangerSoft'],['heroText','bar']];
  for(const [name,theme] of [['dark',dark],['light',light]])for(const [ink,paper] of pairs)assert.ok(contrast(theme[ink],theme[paper])>=4.5,`${name}: ${ink} on ${paper} is ${contrast(theme[ink],theme[paper]).toFixed(2)}`);
});
test('DESIGN.md colours and typeface are applied, with one accent',()=>{
  assert.equal(dark.accent,'#9fe870');assert.equal(light.accent,'#9fe870');assert.equal(light.bg,'#e8ebe6');assert.equal(light.card,'#fff');assert.equal(dark.bg,'#0e0f0c');
  assert.match(index,/family=Inter/);assert.doesNotMatch(css+index,/Manrope|DM Sans|ff7438|d94e17/);
  assert.match(client,/t==='dark'\?'#0e0f0c':'#e8ebe6'/,'the phone status bar matches the page');
});
test('safety and consequence notes are never folded away',()=>{
  const folded=[...client.matchAll(/\$\{more\(([\s\S]*?)\)\}/g)].map(match=>match[1]).join('\n');
  assert.ok(folded.includes('About this plan'));
  for(const note of ['Start back squats only after establishing a tolerable return.','Paused after pain. Replace this exercise or change it.','An exercise with an empty set keeps the same targets next time.','A new weight applies at once','Restart an exercise only when it no longer hurts.','Phoenix pauses this exercise until you restart it in Settings.'])assert.ok(client.includes(note)&&!folded.includes(note),note);
});
