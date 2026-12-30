import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8');

test('the handover loads in every session and stays short',()=>{
  assert.match(read('CLAUDE.md'),/^@AGENTS\.md$/m);assert.match(read('CLAUDE.md'),/^@docs\/STATUS\.md$/m);
  assert.ok(read('docs/STATUS.md').split('\n').length<=60,'docs/STATUS.md is over 60 lines: remove what is no longer needed');
});
test('links between the agent docs work',()=>{
  for(const name of ['AGENTS.md','README.md','docs/STATUS.md','docs/CODEMAP.md','docs/PRODUCT.md','docs/RELEASE.md','docs/RESEARCH.md','docs/BACKEND-MOVE.md','docs/CLOUD.md'])for(const [,link] of read(name).matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g))if(!/^https?:/.test(link))assert.ok(fs.existsSync(path.join(root,path.dirname(name),link)),`${name} links to missing ${link}`);
});
test('the code map names only code and files that exist',()=>{
  const source=fs.readdirSync(path.join(root,'src')).map(name=>read(`src/${name}`)).join('\n'),map=read('docs/CODEMAP.md');
  for(const [,name] of map.matchAll(/`([A-Za-z]+_?)`/g))assert.match(source,new RegExp(`(?:function|const) ${name}\\b`),`${name} is in the code map but not in src/`);
  for(const [,name] of map.matchAll(/`((?:src|tools|tests)\/[\w.-]+)`/g))assert.ok(fs.existsSync(path.join(root,name)),`${name} does not exist`);
});
test('the ADHD reply rules load in every session',()=>{
  assert.match(read('CLAUDE.md'),/^@\.claude\/skills\/i-have-adhd\/SKILL\.md$/m);
  assert.match(read('.claude/skills/i-have-adhd/SKILL.md'),/The reader has ADHD/);
});
