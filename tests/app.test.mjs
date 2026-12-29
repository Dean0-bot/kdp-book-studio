
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadApp, okFetch, failFetch } from './harness.mjs';

test('analyzeText counts words, sentences, duplicates and cliches', () => {
  const { FPS } = loadApp();
  const a = FPS.analyzeText('Delve into the tapestry of pain relief. Delve into the tapestry of pain relief. Short one.');
  assert.ok(a.words >= 10);
  assert.equal(a.duplicateSentences.length, 1);
  assert.ok(a.cliches.some(c => c.includes('delve')));
  assert.ok(a.flesch > 0);
});

test('scoreNiche rewards demand and penalises competition', () => {
  const { FPS } = loadApp();
  const good = FPS.scoreNiche({ demand: 90, competition: 20, monetize: 80, evergreen: 80, passion: 70, difficulty: 30 });
  const bad = FPS.scoreNiche({ demand: 20, competition: 95, monetize: 30, evergreen: 30, passion: 30, difficulty: 90 });
  assert.ok(good.score > bad.score + 30);
  assert.ok(bad.flags.length >= 2);
});

test('scoreHook flags risky claims and rewards benefit + number + audience', () => {
  const { FPS } = loadApp();
  const strong = FPS.scoreHook('Stop Back Pain in 30 Days', 'A step-by-step plan for desk workers over 40', 'desk workers');
  const weak = FPS.scoreHook('Back Book', '', '');
  assert.ok(strong.score > weak.score);
  const risky = FPS.scoreHook('#1 Bestseller Guaranteed Cure', 'miracle results', 'everyone');
  assert.ok(risky.bannedClaims.length >= 2);
  assert.ok(risky.notes.join(' ').includes('Risky claim'));
});

test('kdpCheck: disclosure, stuffing, placeholders, blockers', () => {
  const { FPS } = loadApp();
  const p = FPS.newProject();
  p.title = 'x'.repeat(210);
  p.keywords = ['back pain book','back pain guide','pain relief book','extra one','extra two','extra three','extra four','extra five'];
  p.chapters = [{ title: 'C1', purpose: '', hookIdea: '', text: 'TODO lorem ipsum dolor sit amet.' }];
  const r = FPS.kdpCheck(p);
  assert.ok(r.blockers >= 3, JSON.stringify(r.issues));
  assert.ok(r.issues.some(i => i.msg.includes('AI disclosure')));
  assert.ok(r.issues.some(i => i.msg.includes('Placeholder')));
  assert.ok(r.verdict.includes('NOT READY'));
});

test('kdpCheck passes a clean substantial book', () => {
  const { FPS } = loadApp();
  const p = FPS.newProject();
  p.title = 'Stop Back Pain in 30 Days';
  p.subtitle = 'A step-by-step plan for desk workers over 40';
  p.description = 'A practical, honest guide. '.repeat(12);
  p.keywords = ['back pain relief stretches'];
  p.aiDisclosure = true; p.copyrightPage = true; p.coverDone = true; p.proofDone = true;
  const body = ('Morning stiffness fades when you move gently and often. ').repeat(400);
  p.chapters = [{ title: 'Start', purpose: 'begin', hookIdea: '', text: body }];
  const r = FPS.kdpCheck(p);
  assert.equal(r.blockers, 0, JSON.stringify(r.issues));
  assert.ok(r.stats.words > 3000);
});

test('chapterPrompt embeds lessons, bible and the no-invented-citations rule', () => {
  const { FPS } = loadApp();
  const p = FPS.newProject();
  p.title = 'T'; p.lessons = ['Short paragraphs sell better here'];
  p.continuityBible = 'Voice: warm and direct.';
  const prompt = FPS.chapterPrompt(p, { title: 'Ch 1', purpose: 'begin', hookIdea: 'a scene' }, 'prev summary');
  assert.ok(prompt.includes('Short paragraphs sell better here'));
  assert.ok(prompt.includes('Voice: warm and direct'));
  assert.ok(prompt.includes('[VERIFY:'));
  assert.ok(prompt.includes('prev summary'));
});

test('resolveModel: defaults follow provider, custom model preserved', () => {
  const { FPS } = loadApp();
  assert.equal(FPS.resolveModel({ provider: 'deepseek', model: '' }), 'deepseek-chat');
  assert.equal(FPS.resolveModel({ provider: 'openrouter', model: 'deepseek-chat' }), 'anthropic/claude-sonnet-4.5');
  assert.equal(FPS.resolveModel({ provider: 'openrouter', model: 'google/gemini-2.5-pro' }), 'google/gemini-2.5-pro');
});

test('callAI uses selected provider URL/model and maps errors', async () => {
  const { FPS } = loadApp();
  let seen = null;
  const fetchImpl = async (url, opts) => { seen = { url, body: JSON.parse(opts.body) }; return { ok: true, status: 200, json: async () => ({ choices: [{ message: { content: 'hello' } }] }) }; };
  const out = await FPS.callAI([{ role: 'user', content: 'hi' }], { provider: 'deepseek', model: '', apiKey: 'k' }, fetchImpl);
  assert.equal(out, 'hello');
  assert.ok(seen.url.includes('deepseek.com'));
  assert.equal(seen.body.model, 'deepseek-chat');
  await assert.rejects(() => FPS.callAI([{ role: 'user', content: 'x' }], { provider: 'openai', apiKey: 'k' }, failFetch(401)), /check the key/);
  await assert.rejects(() => FPS.callAI([{ role: 'user', content: 'x' }], { provider: 'openai', apiKey: '' }, okFetch('x')), /No API key/);
});

test('generators, manuscript and metadata pack', () => {
  const { FPS } = loadApp();
  const hooks = FPS.generateHooks('desk workers', 'Stopping back pain');
  assert.equal(hooks.length, 5);
  assert.ok(hooks[0].title.includes('30 Days'));
  const p = FPS.newProject(); p.title = 'My Book'; p.keywords = ['a phrase'];
  p.chapters = [{ title: 'One', text: 'Hello world.' }];
  assert.ok(FPS.manuscriptMarkdown(p).includes('## 1. One'));
  const pack = FPS.metadataPack(p);
  assert.ok(pack.includes('KDP METADATA PACK'));
  assert.ok(pack.includes('AI-generated'));
});

test('storage never throws on corrupt data; import preserves settings key', () => {
  const { FPS } = loadApp();
  FPS.storage._write(FPS.storage.KEY.projects, 'not json at all {{{');
  // _write stringifies, so write corrupt raw via projects key directly is covered by _read fallback:
  assert.ok(Array.isArray(FPS.storage.projects()));
  const imp = FPS.validateImport([{ title: 'Imported', chapters: [{ title: 'A' }, { nope: 1 }] }], { apiKey: 'keep-me', provider: 'deepseek' });
  assert.equal(imp.projects.length, 1);
  assert.equal(imp.projects[0].chapters.length, 1);
  assert.equal(imp.settings.apiKey, 'keep-me');
  assert.throws(() => FPS.validateImport({ not: 'array' }, {}), /array of projects/);
});

test('escapeHtml neutralises markup in titles', () => {
  const { FPS } = loadApp();
  const p = FPS.newProject(); p.title = '<script>alert(1)</script>';
  const html = FPS.projectCard(p);
  assert.ok(!html.includes('<script>alert'));
  assert.ok(html.includes('&lt;script&gt;'));
});

test('parseLooseJson tolerates fences and prose', () => {
  const { FPS } = loadApp();
  assert.deepEqual(FPS.parseLooseJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.equal(FPS.parseLooseJson('no json here'), null);
});

test('coverDimensions: 6x9, 200pp white = correct spine and full cover px', () => {
  const { FPS } = loadApp();
  const c = FPS.coverDimensions('6x9', 200, 'white');
  assert.ok(Math.abs(c.spineInches - 0.4524) < 0.01, String(c.spineInches));
  assert.ok(Math.abs(c.fullWidthInches - (12 + c.spineInches + 0.25)) < 0.01);
  assert.equal(c.fullHeightPx, Math.round(c.fullHeightInches * 300));
  assert.ok(c.barcode.position.includes('bottom-right'));
  assert.equal(FPS.trimById('nope').id, '6x9');
});

test('gutter grows with page count; interiorSpec live area', () => {
  const { FPS } = loadApp();
  assert.equal(FPS.gutterForPages(80), 0.375);
  assert.equal(FPS.gutterForPages(200), 0.625);
  assert.equal(FPS.gutterForPages(800), 1.0);
  const s = FPS.interiorSpec({ trimSize: '6x9', pageCount: 200, paper: 'white', fontSize: 11, lineSpacing: 1.3 });
  assert.equal(s.margins.bleed, 0.125);
  assert.ok(s.liveAreaInches.width > 4);
  assert.ok(s.fonts.some(f => f.name === 'Georgia'));
  assert.ok(s.rules.some(r => r.includes('Embed')));
  assert.ok(s.rules.some(r => r.includes('Barcode')));
});

test('checkInterior flags low DPI blocker and tiny font', () => {
  const { FPS } = loadApp();
  const { issues } = FPS.checkInterior({ trimSize: '6x9', pageCount: 100, fontSize: 8, lineSpacing: 1.0, imagesDPI: 150, fontEmbedded: false });
  assert.ok(issues.some(i => i.level === 'blocker' && i.msg.includes('300 DPI')));
  assert.ok(issues.some(i => i.msg.includes('under 9.5pt')));
  assert.ok(issues.some(i => i.msg.includes('Fonts not marked')));
});

test('workflowProgress tracks steps and next', () => {
  const { FPS } = loadApp();
  const p = FPS.newProject();
  const w0 = FPS.workflowProgress(p);
  assert.equal(w0.total, 10);
  assert.ok(w0.next);
  p.niche = 'self-help'; p.audience = 'beginners'; p.title = 'Stop Back Pain in 30 Days'; p.subtitle = 'A step-by-step plan for desk workers'; p.promise = 'x';
  const w1 = FPS.workflowProgress(p);
  assert.ok(w1.doneCount > w0.doneCount);
});

test('copy lab generators are compliant (no guaranteed income/5-star begging)', () => {
  const { FPS } = loadApp();
  const p = FPS.newProject(); p.title = 'T'; p.subtitle = 'S'; p.audience = 'desk workers'; p.promise = 'pain-free mornings';
  const d = FPS.buildDescription(p);
  assert.ok(d.includes('Buy Now'));
  assert.ok(!/guaranteed income|get rich/i.test(d));
  assert.ok(FPS.buildBenefitBullets(p).length >= 5);
  assert.equal(FPS.buildSubtitleVariants(p).length, 5);
  assert.ok(FPS.buildAdHeadlines(p).length >= 5);
  const rr = FPS.compliantReviewRequest(p);
  assert.ok(rr.includes('honest') && rr.includes('no incentive'));
  assert.ok(FPS.launchEmailTemplate(p).includes('disclosure'));
});

test('affiliate + legal constants carry OLSP, Amazon tag, contact, governing law', () => {
  const { FPS } = loadApp();
  assert.ok(FPS.AFFILIATE.olsp.includes('olspacademy.com/c/promoting-megalink'));
  assert.equal(FPS.AFFILIATE.amazonTag, 'deantips20-20');
  assert.equal(FPS.AFFILIATE.governing, 'England and Wales');
  assert.ok(FPS.AFFILIATE.contact.includes('@'));
  assert.ok(FPS.HELP_TIPS.specs.includes('6"×9"'));
  assert.ok(Object.keys(FPS.HELP_TIPS).length >= 8);
});

test('html shell is accessible: skip link, tablist, aria-live, text-size controls', async () => {
  const { readFileSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  const { dirname, join } = await import('node:path');
  const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8');
  assert.ok(html.includes('class="skip"'));
  assert.ok(html.includes('role="tablist"'));
  assert.ok(html.includes('aria-live="polite"'));
  assert.ok(html.includes('prefers-reduced-motion'));
  assert.ok(html.includes(':focus-visible'));
  assert.ok(html.includes('olspacademy.com/c/promoting-megalink'));
  assert.ok(html.includes('deantips20-20'));
  assert.ok(html.includes('Affiliate disclosure'));
  assert.ok(html.includes('Terms'));
});

test('coverLayout zones tile the full cover with bleed and barcode inside back safe area', () => {
  const { FPS } = loadApp();
  const p = FPS.newProject(); p.trimSize = '6x9'; p.pageCount = 200; p.paper = 'white';
  const l = FPS.coverLayout(p);
  assert.ok(Math.abs(l.back.x + l.back.w - l.spine.x) < 0.001);
  assert.ok(Math.abs(l.spine.x + l.spine.w - l.front.x) < 0.001);
  assert.ok(Math.abs(l.front.x + l.front.w + 0.125 - l.totalWidthInches) < 0.01);
  assert.ok(l.barcode.x + l.barcode.w < l.back.x + l.back.w + 0.001);
  assert.ok(l.barcode.x >= l.front.x - l.back.w - 1); // barcode on back half
  assert.ok(l.titleSafe.w > 4);
});

test('coverCheck: blockers for missing title and banned promo; passes spec-clean cover', () => {
  const { FPS } = loadApp();
  const p = FPS.newProject(); p.trimSize = '6x9'; p.pageCount = 200; p.author = 'Dean Newlyn'; p.description = 'x'.repeat(300);
  let r = FPS.coverCheck(p, { genre: 'nonfiction', usesAIImage: true });
  assert.ok(r.blockers >= 1); // no title
  p.title = '#1 Bestseller Guaranteed';
  r = FPS.coverCheck(p, { genre: 'nonfiction', usesAIImage: true });
  assert.ok(r.blockers >= 1);
  p.title = 'Stop Back Pain in 30 Days';
  p.aiDisclosure = true;
  r = FPS.coverCheck(p, { genre: 'nonfiction', usesAIImage: true });
  assert.equal(r.blockers, 0, JSON.stringify(r.issues));
  assert.ok(r.issues.some(i => i.msg.includes('Barcode zone reserved')));
  assert.ok(r.verdict.includes('spec-clean'));
});

test('contrastRatio: black/white = 21, identical = 1', () => {
  const { FPS } = loadApp();
  assert.ok(Math.abs(FPS.contrastRatio('#000000', '#ffffff') - 21) < 0.5);
  assert.equal(FPS.contrastRatio('#14532d', '#14532d'), 1);
});

test('nicheProfileFor matches romance/thriller/cookbook and lengthAdvice demands more chapters', () => {
  const { FPS } = loadApp();
  const p = FPS.newProject(); p.niche = 'romance novels'; p.title = 'Love at Dawn';
  assert.equal(FPS.nicheProfileFor(p).id, 'romance');
  p.chapters = [{ title: 'A', text: 'word '.repeat(500) }];
  const la = FPS.lengthAdvice(p);
  assert.ok(la.profile.id === 'romance');
  assert.ok(la.issues.some(i => i.msg.includes('More chapters') || i.msg.includes('Chapter count')));
  const t = FPS.newProject(); t.niche = 'thriller suspense';
  assert.ok(FPS.nicheProfileFor(t).minChapters >= 25);
  const c = FPS.newProject(); c.niche = 'air fryer cookbook';
  assert.equal(FPS.nicheProfileFor(c).trim, '7.44x9.69');
});

test('analyzeEnjoyment rewards hook+example+dialogue+cliffhanger and flags walls', () => {
  const { FPS } = loadApp();
  const good = 'But suddenly she never expected the secret letter. "You knew all along?" he whispered. For example, imagine finding it on your desk at dawn. '.repeat(30) + 'What happened next changed everything...';
  const g = FPS.analyzeEnjoyment({ title: 'C', text: good }, 'fiction');
  assert.ok(g.score >= 62, JSON.stringify(g));
  const wall = 'This is a very long plain paragraph about the topic with no examples or dialogue at all just statements following statements in one dense block of prose. '.repeat(60);
  const w = FPS.analyzeEnjoyment({ title: 'C', text: wall }, 'nonfiction');
  assert.ok(w.fixes.length >= 2, JSON.stringify(w.fixes));
  assert.ok(w.score < g.score);
});

test('coverImagePrompt is text-free-ready and genre specific; recommendModel per task', () => {
  const { FPS } = loadApp();
  const p = FPS.newProject(); p.title = 'X';
  const pr = FPS.coverImagePrompt(p, { genre: 'thriller' });
  assert.ok(pr.includes('no text') || pr.includes('no words'));
  assert.ok(pr.includes('bleed'));
  assert.ok(FPS.recommendModel('Fiction prose').model.includes('Claude'));
  assert.ok(FPS.MODEL_GUIDE.length >= 8);
  assert.ok(FPS.NICHE_PROFILES.length >= 8);
  assert.ok(FPS.COVER_GENRES.romance);
});

test('expandKeywords mines rival text, scores, and bans risky phrases', () => {
  const { FPS } = loadApp();
  const p = FPS.newProject(); p.niche = 'self-help habits'; p.audience = 'busy beginners'; p.promise = 'build confidence in 30 days';
  const cands = FPS.expandKeywords(p, 'Morning routine habits for busy beginners. Productive morning routine success stories. ', 2);
  assert.ok(cands.length >= 10);
  assert.ok(cands.some(c => c.phrase.includes('morning routine')));
  assert.ok(cands.every(c => typeof c.score === 'number'));
  const banned = FPS.scoreKeywordPhrase('best #1 bestseller free download', p);
  assert.ok(banned.score < 30 || banned.reasons.join(' ').includes('BANNED'));
});

test('selectWinningKeywords picks 7 KDP-clean phrases without stuffing repeats', () => {
  const { FPS } = loadApp();
  const p = FPS.newProject(); p.niche = 'romance'; p.audience = 'romance readers'; p.promise = 'a second chance at love';
  const cands = FPS.expandKeywords(p, '', 2);
  const win = FPS.selectWinningKeywords(cands, 7);
  assert.equal(win.length, 7);
  assert.ok(win.every(c => c.phrase.length <= 50 && !c.banned));
  const counts = {};
  win.map(c=>c.phrase).join(' ').split(' ').forEach(w => { if (w.length > 3) counts[w] = (counts[w] || 0) + 1; });
  assert.ok(Object.values(counts).every(n => n <= 2), JSON.stringify(counts));
});

test('winning keywords flow into chapter prompt, description and anti-slop block', () => {
  const { FPS } = loadApp();
  const p = FPS.newProject(); p.title = 'T'; p.winningKeywords = ['morning routine habits'];
  p.lessons = ['Keep it warm'];
  const cp = FPS.chapterPrompt(p, { title: 'C1', purpose: 'begin', hookIdea: 'scene' }, '');
  assert.ok(cp.includes('morning routine habits'));
  assert.ok(cp.includes('ANTI-AI-SLOP'));
  assert.ok(cp.includes('contractions'));
  const hp = FPS.humanizePrompt(p, { title: 'C1', text: 'Draft text here.' });
  assert.ok(hp.includes('delve'));
  assert.ok(hp.includes('Draft text here.'));
  const desc = FPS.buildDescription(p);
  assert.ok(desc.includes('morning routine habits'));
});

test('analyzeHuman: slop text scores low, human text scores high', () => {
  const { FPS } = loadApp();
  const slop = 'Furthermore, it is important to note that we delve into the tapestry of modern wellness. Moreover, in today\'s fast-paced world, this transformative journey will unlock seamless success. Indeed, furthermore, leverage the landscape of habits. '.repeat(3);
  const s = FPS.analyzeHuman(slop);
  assert.ok(s.score < 55, JSON.stringify(s));
  assert.ok(s.tells.length >= 3);
  assert.ok(s.fixes.length >= 1);
  const human = ("You know that 6 a.m. alarm? I do not know about you, but I hated it too. Mine went off at 6, I had snoozed twice, then stood in the kitchen feeling behind before the day began. So I changed one thing: shoes by the bed, coffee ready, out the door before my phone woke up. It took eleven days to feel normal. Honestly, by week three I was finishing the hard task before breakfast -- and I saved about 40 minutes a day. You try it for a week. If day four still feels awful, ditch it and tell me. ").repeat(2) + "Don't knock it till you've tried it, eh? It's easier than you'd think. ";
  const h = FPS.analyzeHuman(human);
  assert.ok(h.score > s.score + 15, JSON.stringify(h));
  assert.ok(h.contractions > 0);
});

test('kdpCheck warns on AI-slop manuscript', () => {
  const { FPS } = loadApp();
  const p = FPS.newProject(); p.title = 'T'; p.subtitle = 'S for beginners in 30 days';
  p.aiDisclosure = true; p.copyrightPage = true; p.coverDone = true; p.proofDone = true; p.pageCount = 100; p.fontEmbedded = true;
  p.chapters = [{ title: 'C', text: ('Furthermore, we delve into the tapestry of habits. ' + 'It is important to note that seamless routines unlock success in today\'s fast-paced world. ').repeat(120) }];
  const r = FPS.kdpCheck(p);
  assert.ok(r.issues.some(i => i.msg.includes('Human voice check')), JSON.stringify(r.issues.map(i => i.msg)));
});

test('mergeProjects: newest wins, union by id, no data loss', () => {
  const { FPS } = loadApp();
  const local = [{ id: 'a', title: 'Local A', updatedAt: 100 }, { id: 'b', title: 'Only local', updatedAt: 50 }];
  const remote = [{ id: 'a', title: 'Remote A newer', updatedAt: 200 }, { id: 'c', title: 'Only remote', updatedAt: 10 }];
  const m = FPS.mergeProjects(local, remote);
  assert.equal(m.length, 3);
  assert.equal(m.find(p => p.id === 'a').title, 'Remote A newer');
  assert.ok(m.some(p => p.id === 'b') && m.some(p => p.id === 'c'));
  assert.deepEqual(FPS.mergeProjects(null, null), []);
});

test('mobile: responsive CSS present (scrollable tabs, 16px inputs, touch targets)', async () => {
  const { readFileSync } = await import('node:fs');
  const { fileURLToPath } = await import('node:url');
  const { dirname, join } = await import('node:path');
  const html = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'index.html'), 'utf8');
  assert.ok(html.includes('name="viewport"'));
  assert.ok(html.includes('overflow-x:auto'));
  assert.ok(html.includes('font-size:16px'));
  assert.ok(html.includes('min-height:44px'));
  assert.ok(html.includes('/api/state')); // sync endpoint wired
});

test('manuscriptMarkdown includes front/back matter and auto contents', () => {
  const { FPS } = loadApp();
  const p = FPS.newProject(); p.title = 'My Book';
  p.frontMatter = { copyright: '© 2026 Test Author', dedication: 'For readers', contentsNote: 'Page numbers to follow.' };
  p.backMatter = { aboutAuthor: 'About text', workbookTeaser: 'Workbook soon', reviewAsk: 'Honest review please' };
  p.chapters = [{ title: 'Alpha', text: 'Hello.' }, { title: 'Beta', text: 'World.' }];
  const md = FPS.manuscriptMarkdown(p);
  assert.ok(md.includes('## Copyright Page'));
  assert.ok(md.includes('## Contents'));
  assert.ok(md.includes('1. Alpha') && md.includes('2. Beta'));
  assert.ok(md.indexOf('## Copyright Page') < md.indexOf('## 1. Alpha'));
  assert.ok(md.includes('## About the Author'));
  assert.ok(md.includes('## Continue the Journey'));
  assert.ok(md.includes('## A Small Request'));
});

test('reflowText rebuilds paragraphs from a collapsed one-line chapter', () => {
  const { FPS } = loadApp();
  const collapsed = '# Chapter 7: Fuel Without the Crash You woke at 6 a.m. sharp. The alarm was loud. You made eggs. Toast followed. Coffee came next. Then the crash arrived. Sugar spiked fast. Energy fell by ten. You reached for more coffee. It did not help much. Protein helps more. Slow carbs hold longer. Fruit adds colour. Breakfast matters daily. Protein helps more. Slow carbs hold longer. Fruit adds colour. Breakfast matters daily. Protein helps more. Slow carbs hold longer. ';
  const out = FPS.reflowText(collapsed);
  const paras = out.split('\n\n').filter(x => x.trim());
  assert.ok(paras.length >= 3, out.slice(0,200));
  assert.ok(paras[0].startsWith('# Fuel'));
  assert.ok(out.includes('6 a.m. sharp'));
  // untouched when structure is fine
  const fine = '# T\n\nPara one is here. And more text follows it now.\n\nPara two is here. And even more follows.';
  assert.equal(FPS.reflowText(fine), fine);
});

test('insertIllustration embeds chapter image once, after first paragraph', () => {
  const { FPS } = loadApp();
  const ch = { title: 'C', text: '# C\n\nFirst para text here.\n\nSecond para text here.' };
  FPS.insertIllustration(ch, 0);
  assert.ok(ch.text.includes('illustrations/ch01-alarm-clock.png'));
  const once = ch.text;
  FPS.insertIllustration(ch, 0);
  assert.equal(ch.text, once);
  assert.equal(FPS.CHAPTER_ILLUSTRATIONS.length, 14);
});

test('paginateProject estimates pages and chapter start pages', () => {
  const { FPS } = loadApp();
  const p = FPS.newProject(); p.trimSize = '6x9'; p.fontSize = 11; p.lineSpacing = 1.3;
  p.chapters = [
    { title: 'A', text: 'word '.repeat(4500) },
    { title: 'B', text: 'word '.repeat(900) }
  ];
  const pag = FPS.paginateProject(p);
  assert.ok(pag.wordsPerPage >= 300 && pag.wordsPerPage <= 600, String(pag.wordsPerPage));
  assert.equal(pag.chapters[0].startPage, 5);
  assert.ok(pag.chapters[1].startPage > pag.chapters[0].startPage);
  assert.ok(pag.totalPages >= pag.chapters[1].startPage);
  const book = FPS.bookPages(p);
  assert.equal(book.pages[0].kind, 'cover');
  assert.ok(book.pages.some(x => x.kind === 'contents'));
  assert.ok(book.pages.filter(x => x.kind === 'chapter').length >= 2);
  assert.ok(book.pages.every((x,i) => x.kind==='cover' || x.absPage));
});

test('illustrationPrompt carries consistent style and no-text rule', () => {
  const { FPS } = loadApp();
  const p = FPS.newProject(); p.title = 'T';
  const pr = FPS.illustrationPrompt(p, { title: 'Fuel' }, 6);
  assert.ok(pr.includes('No text'));
  assert.ok(pr.includes('300 DPI'));
  assert.ok(pr.includes('Chapter 7'));
  assert.ok(pr.includes('breakfast') || pr.includes('plate'));
});

test('pickSnapshotProjects only accepts well-shaped project snapshots', () => {
  const { FPS } = loadApp();
  assert.deepEqual(FPS.pickSnapshotProjects(null), []);
  assert.deepEqual(FPS.pickSnapshotProjects({ projects: 'nope' }), []);
  const ok = FPS.pickSnapshotProjects({ projects: [{ id: 'x', title: 'T', chapters: [] }, { bad: true }, { id: 'y', title: 'No chapters' }] });
  assert.equal(ok.length, 1);
  assert.equal(ok[0].id, 'x');
});
