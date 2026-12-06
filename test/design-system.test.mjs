// RC 06-M design system: identity preservation, CSP compatibility,
// IP boundaries and workspace structure. docs/design-system.md
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const css=read('terminal/terminal.css');
const js=read('terminal/terminal.js');
const pages={index:read('terminal/index.html'),about:read('terminal/about.html')};

test('locked RC 02 identity palette is preserved as design tokens',()=>{
  for(const [token,hex] of Object.entries({paper:'#f3f0e7',ink:'#202921',forest:'#345c45',deep:'#21382b',oxide:'#a04b34',rule:'#c9cec0',slate:'#5b6259','oxide-rev':'#df9a79'}))
    assert.match(css,new RegExp('--'+token+':'+hex+'[;}]'),token);
  for(const token of ['--font-sans','--font-display','--font-mono','--s4','--r-sm','--sidebar','--inspector'])
    assert.ok(css.includes(token+':'),token);
  assert.match(css,/--font-display:Georgia/);
});

test('stylesheet and pages stay CSP-compatible and free of remote dependencies',()=>{
  assert.doesNotMatch(css,/@import|@font-face|url\(\s*['"]?(?:https?:)?\/\//i);
  for(const [name,html] of Object.entries(pages)){
    assert.doesNotMatch(html,/<style|\sstyle=|\son[a-z]+=|<script>(?!<)/i,name);
    assert.doesNotMatch(html,/(?:src|href)="(?:https?:)?\/\//,name);
    assert.equal(html.match(/<link rel="stylesheet"[^>]*>/g)?.length,1,name);
    assert.match(html,/<link rel="stylesheet" href="\/terminal\.css">/,name);
  }
});

test('terminal script renders through DOM APIs without HTML injection or inline styles',()=>{
  assert.doesNotMatch(js,/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/);
  assert.doesNotMatch(js,/setAttribute\(\s*['"]style['"]/);
  assert.doesNotMatch(js,/fetch\(\s*['"]https?:/);
});

test('served assets carry no third-party branding from design references',()=>{
  for(const [name,text] of Object.entries({...pages,css,js})){
    assert.doesNotMatch(text,/linear\.app|tradingview|vercel|geist|stripe/i,name);
    assert.doesNotMatch(text,/\bLinear\b/,name);
  }
});

test('workspace navigation resolves to unique sections and every section is reachable',()=>{
  const html=pages.index;
  const nav=html.slice(html.indexOf('<nav class="research-nav"'),html.indexOf('</nav>',html.indexOf('<nav class="research-nav"')));
  const anchors=[...nav.matchAll(/href="#([a-z-]+)"/g)].map(m=>m[1]);
  assert.deepEqual(anchors,['atlas','dossier','autopsy','studio','liquidity','intelligence','derivatives','method']);
  for(const id of anchors)assert.equal(html.split('id="'+id+'"').length-1,1,id);
  const panels=[...html.matchAll(/<section class="panel[^"]*" id="([a-z-]+)"/g)].map(m=>m[1]).filter(id=>id!=='wallet-research');
  assert.deepEqual(panels,anchors);
  for(const id of ['palette','palette-input','palette-list','crumb','edition-stamp','evidence','age-profile'])
    assert.equal(html.split('id="'+id+'"').length-1,1,id);
  assert.match(html,/<dialog class="palette" id="palette"/);
  assert.match(html,/aria-keyshortcuts="Control\+K Meta\+K \/"/);
});

test('chart engine encodes integrity rules: markers only, no interpolation, shape-coded states',()=>{
  const engine=js.slice(js.indexOf('function chart('),js.indexOf('// ── RC 06-M workspace interactions'));
  assert.ok(engine.length>2000);
  assert.doesNotMatch(engine,/polyline|['"]path['"],\{d:['"]M['"]\+.*L/);
  assert.match(engine,/is-stale/);assert.match(engine,/c-up/);assert.match(engine,/c-down/);
  assert.match(engine,/ArrowRight/);assert.match(engine,/aria-live/);
  assert.match(css,/\.c-point\.is-stale\{fill:var\(--surface\)/);
  assert.match(css,/\.c-up\{fill:var\(--surface\)/);
});

test('approved design direction is documented permanently',()=>{
  const agents=read('AGENTS.md'),spec=read('docs/design-system.md');
  assert.match(agents,/Product design direction/);
  assert.match(agents,/docs\/design-system\.md/);
  for(const reference of ['Linear','TradingView','Vercel','Stripe'])assert.ok(agents.includes(reference)&&spec.includes(reference),reference);
  assert.match(spec,/Do not copy third-party branding, proprietary assets or source code/);
});

test('product page keeps disclosures within the presentation system',()=>{
  const html=pages.about;
  assert.match(html,/Terminal preview\. Market values are shown in the protected workspace\./);
  assert.match(html,/<legend[^>]*>Choose a research workflow<\/legend>/);
  assert.doesNotMatch(html.slice(html.indexOf('class="pm-console"'),html.indexOf('class="pm-console-foot"')),/\d+(?:\.\d+)?%|\$\d/);
});

test('public asset directory matches the server allowlists exactly',async()=>{
  const {readdirSync}=await import('node:fs');
  const published=readdirSync(new URL('../terminal/',import.meta.url)).sort();
  assert.deepEqual(published,['about.html','brand-mark-reversed.svg','brand-mark.svg','favicon.svg','index.html','terminal.css','terminal.js','workspace-preview.webp']);
  const worker=read('edge/worker.mjs'),local=read('src/terminal.mjs');
  for(const file of published){
    const path='/'+(file==='index.html'?'':file==='about.html'?'about':file);
    assert.ok(worker.includes("'"+path+"'"),'worker '+path);
    assert.ok(local.includes("'"+path+"'"),'local '+path);
  }
  for(const text of [css,js,...Object.values(pages)])
    assert.doesNotMatch(text,/sourceMappingURL|AM_[A-Z_]*KEY|api-key=|BEGIN [A-Z ]*PRIVATE KEY/);
});
