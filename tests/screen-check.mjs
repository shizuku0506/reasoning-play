// 실제 앱을 헤드리스 Chrome에서 끝까지 조작하는 화면 시뮬레이션. 실기기·정식 소재 확인이 아니다.
//   node tests/screen-check.mjs [스크린샷을 둘 폴더]
// 소재는 이 검사가 메모리에서 만든 짧은 소리와 단색 그림이다. 저장소에 파일을 만들지 않는다.
import { mkdirSync, readFileSync } from 'node:fs';
import { deflateSync, crc32 } from 'node:zlib';
import path from 'node:path';
import { launch, serve } from './support/cdp.mjs';
import { ROOT, loadApp } from './support/load.mjs';
import { checkVersions } from './support/snapshot.mjs';

const shotDir = process.argv[2] ? path.resolve(process.argv[2]) : null;
if (shotDir) mkdirSync(shotDir, { recursive: true });

const NS = loadApp();
const episode = NS.episodes['art-class'];
const STRICT = [[360, 560], [393, 650], [393, 852], [960, 540], [1280, 800]]; // 스크롤이 없어야 하는 크기
const LOOSE = [[852, 393], [650, 360], [640, 400]]; // 휴대폰 가로와 1280×800의 200% 확대. 세로 스크롤만 허용

let passed = 0;
const failures = [];
function check(name, ok, detail = '') {
  if (ok) { passed += 1; return; }
  failures.push(name);
  console.log(`✗ ${name}${detail ? ' — ' + JSON.stringify(detail) : ''}`);
}

// ── 가짜 소재 ─────────────────────────────────────────
function wav(ms) {
  const rate = 8000; const n = Math.round(rate * ms / 1000); const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i += 1) b.writeInt16LE(Math.round(Math.sin(i / 4) * 3000), 44 + i * 2);
  return b;
}
function png(w, h, [r, g, b]) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]); const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4); return out;
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 6;
  const rows = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const inside = (x - w / 2) ** 2 + (y - h / 2) ** 2 < (Math.min(w, h) * 0.42) ** 2;
    rows.set([r, g, b, inside ? 255 : 0], y * (1 + w * 4) + 1 + x * 4);
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
const picture = { cast: png(192, 192, [90, 140, 160]), items: png(96, 96, [200, 120, 60]), theme: png(160, 120, [210, 225, 215]) };
let voiceMs = 120;
const virtual = (file) => {
  if (file.startsWith('assets/audio/sfx/')) return wav(80);
  if (file.startsWith('assets/audio/music/')) return wav(2000);
  if (file.startsWith('assets/audio/')) return wav(voiceMs);
  const m = /^assets\/img\/(cast|items|theme)\//.exec(file);
  return m ? picture[m[1]] : null;
};

// ── 배치 측정. 페이지 안에서 돈다 ─────────────────────
function measure(strict) {
  const bad = []; const doc = document.scrollingElement;
  const overlaps = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
  if (doc.scrollWidth > innerWidth + 1) bad.push(['가로 넘침', doc.scrollWidth]);
  if (strict && doc.scrollHeight > innerHeight + 1) bad.push(['세로 넘침', doc.scrollHeight]);
  const name = (e) => e.textContent.trim().slice(0, 14) || e.className;
  const dialog = document.querySelector('.dialog');
  const buttons = [...(dialog || document).querySelectorAll('button')].filter((e) => e.getClientRects().length);
  const boxes = buttons.map((e) => [e, e.getBoundingClientRect()]);
  for (const [e, r] of boxes) {
    if (r.width < 43.9 || r.height < 43.9) bad.push(['44 미만', name(e), r.width, r.height]);
    if (e.matches('.card') && (r.width < 119.9 || r.height < 119.9)) bad.push(['보기 120 미만', name(e), r.width, r.height]);
    if (r.left < -1 || r.right > innerWidth + 1) bad.push(['옆으로 잘림', name(e)]);
    if (strict && (r.top < -1 || r.bottom > innerHeight + 1)) bad.push(['화면 밖', name(e)]);
  }
  for (let i = 0; i < boxes.length; i += 1) for (let j = i + 1; j < boxes.length; j += 1) {
    if (overlaps(boxes[i][1], boxes[j][1])) bad.push(['겹침', name(boxes[i][0]), name(boxes[j][0])]);
  }
  const cards = boxes.filter(([e]) => e.matches('.card, .place, .dock .btn')).map(([, r]) => r);
  for (const e of document.querySelectorAll('.line, .label, .cue, .note, h1, h2')) {
    if (!e.getClientRects().length || e.closest('.sr') || e.classList.contains('sr')) continue;
    const r = e.getBoundingClientRect();
    if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== 'inline') bad.push(['글 넘침', name(e)]);
    if (parseFloat(getComputedStyle(e).fontSize) < 14) bad.push(['14px 미만', name(e)]);
    if (e.matches('.line, .cue') && cards.some((c) => overlaps(r, c))) bad.push(['글과 버튼 겹침', name(e)]);
  }
  return bad;
}

const server = await serve(ROOT, { virtual });
const bare = await serve(ROOT); // 실제 저장소 그대로. 지금은 소재가 없다
const browser = await launch();
let layouts = 0;

const byText = (label) => `[...document.querySelectorAll('button')].find((e) => !e.closest('[inert]') && e.getAttribute('aria-disabled') !== 'true' && [...e.querySelectorAll('.label')].some((l) => l.textContent.trim() === ${JSON.stringify(label)}))`;
const enabledCard = `document.querySelector('.card:not([aria-disabled])')`;

async function open(options, url = server.url) {
  const page = await browser.newPage(options);
  await page.goto(url);
  page.press = async (label) => {
    await page.waitFor(byText(label), 9000);
    await page.eval(`(() => { document.querySelectorAll('[data-check]').forEach((e) => e.removeAttribute('data-check')); ${byText(label)}.setAttribute('data-check', ''); })()`);
    await page.tap('[data-check]');
  };
  page.text = () => page.eval('document.body.innerText');
  page.plays = () => page.eval(`JSON.parse(localStorage.getItem('reasoning-play:plays:v1') || '[]')`);
  page.hide = (hidden) => page.eval(`(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => ${hidden ? "'hidden'" : "'visible'"} }); document.dispatchEvent(new Event('visibilitychange')); })()`);
  page.layout = async (name) => {
    for (const [sizes, strict] of [[STRICT, true], [LOOSE, false]]) for (const [w, h] of sizes) {
      await page.resize(w, h);
      const bad = await page.eval(`new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))).then(() => (${measure})(${strict}))`);
      layouts += 1;
      check(`${name} ${w}×${h}`, bad.length === 0, bad);
      if (shotDir) await page.screenshot(path.join(shotDir, `${name.replaceAll(' ', '-')}-${w}x${h}.png`));
    }
    await page.resize(393, 852);
  };
  return page;
}
const realProblems = (page) => page.problems.filter((p) => !/404 \(Not Found\)/.test(p));
const optionLabel = (id) => episode.items[id].label;

try {
  // 1. 듣기 A → 또 하기 → 글 B. 세 테마에서 각각 배치를 잰다.
  for (const [theme, themeName] of [['forest', '숲속'], ['cloud', '구름'], ['space', '우주']]) {
    const page = await open();
    const tag = (name) => `${theme} ${name}`;
    await page.press(themeName);
    await page.layout(tag('홈'));
    await page.press('보호자');
    const guardian = await page.eval(`document.querySelector('.dialog .note').textContent`);
    await page.layout(tag('보호자'));
    await page.press('닫기');

    await page.press('시작하기');
    await page.waitFor(byText('잘 들려요'));
    await page.layout(tag('소리확인'));
    await page.press('잘 들려요');
    await page.waitFor(byText('도장 찍기'));
    await page.layout(tag('도장'));

    voiceMs = 1500;
    await page.press('도장 찍기');
    await page.layout(tag('듣는중'));
    const hiddenText = await page.eval(`document.querySelector('#app').outerHTML`);
    check(tag('듣는 중 보기·대사 없음'), !Object.values(episode.items).some((i) => i.label.length > 1 && hiddenText.includes(i.label)));
    voiceMs = 120;
    const A = episode.variants.A;
    await page.waitFor(enabledCard, 9000);
    await page.layout(tag('답대기'));
    const order = `[...document.querySelectorAll('.cell')].map((c) => c.textContent).join('|')`;
    const before = await page.eval(order);
    await page.press(optionLabel(A.prepare.options.other));
    await page.waitFor(enabledCard, 9000);
    await page.press(optionLabel(A.prepare.options.extra));
    await page.waitFor(`document.querySelector('.hint[data-offered]') && ${enabledCard}`, 9000);
    await page.layout(tag('힌트제안'));
    check(tag('오답 뒤 배치 유지'), await page.eval(order) === before);
    for (const level of [1, 2, 3, 4, 5]) {
      // 힌트 버튼은 제안 문구가 붙어도 이름표가 같다.
      await page.waitFor(`document.querySelector('.hint:not([aria-disabled])')`, 9000);
      await page.tap('.hint');
      await page.waitFor(`document.querySelector('.hint:not([aria-disabled])')`, 9000);
      if (level >= 3) await page.layout(tag(`듣기힌트${level}`));
    }
    check(tag('힌트 뒤 두 칸'), await page.eval(`document.querySelectorAll('.card').length`) === 2);
    await page.press('그만하기');
    await page.layout(tag('그만확인'));
    await page.press('계속하기');
    await page.hide(true); await page.hide(false);
    await page.waitFor(`document.querySelector('.dialog[data-kind="resume"]')`);
    await page.layout(tag('복귀'));
    await page.press('계속');
    await page.press(optionLabel(A.prepare.options.answer));
    await page.layout(tag('반응2'));
    await page.press('다음');
    await page.waitFor(enabledCard, 9000);
    await page.press(optionLabel(A.recall.options.answer));
    await page.layout(tag('반응3'));
    voiceMs = 1500;
    await page.press('다음');
    await page.waitFor(`document.querySelector('.cue')?.dataset.icon === 'bell'`, 9000);
    voiceMs = 120;
    await page.waitFor(byText('선생님께 다시 묻기'), 15000);
    await page.layout(tag('종소리'));
    const ax = JSON.stringify((await page.axTree()).filter((n) => !n.ignored).map((n) => n.name?.value));
    check(tag('요청 전 가린 낱말 없음'), !ax.includes(optionLabel(A.repair.options.answer)) && !(await page.eval(`document.body.outerHTML`)).includes(optionLabel(A.repair.options.answer)));
    await page.press('선생님께 다시 묻기');
    await page.waitFor(enabledCard, 9000);
    await page.press(optionLabel(A.repair.options.answer));
    await page.layout(tag('반응4'));
    await page.press('다음');
    await page.waitFor(`document.querySelector('.place:not([aria-disabled])')`, 9000);
    await page.layout(tag('내그림'));
    await page.tap(`.place[data-at="bottom-left"]`);
    await page.waitFor(byText('또 하기'));
    await page.layout(tag('완료'));

    // B는 글로
    const B = episode.variants.B;
    await page.press('또 하기');
    await page.press('글로 할래요');
    await page.layout(tag('글도장'));
    await page.press('도장 찍기');
    await page.layout(tag('글답대기'));
    for (const [i, step] of episode.steps.entries()) {
      if (B[step].needsAsk) {
        await page.layout(tag('글종소리'));
        check(tag('글 요청 전 가린 낱말 없음'), !(await page.eval('document.body.outerHTML')).includes(optionLabel(B[step].options.answer)));
        await page.press('선생님께 다시 묻기');
        await page.layout(tag('글요청안내'));
        await page.press('보기로');
      }
      for (const wrong of ['extra', 'other']) {
        await page.press(optionLabel(B[step].options[wrong]));
        await page.layout(tag(`글오답안내-${step}-${wrong}`));
        await page.press('보기로');
      }
      for (const level of [1, 2, 3, 4, 5]) {
        await page.tap('.hint');
        if (level === 2 || level === 5) { await page.layout(tag(`글힌트안내${level}-${step}`)); await page.press('보기로'); }
        await page.layout(tag(`글힌트${level}-${step}`));
      }
      await page.press(optionLabel(B[step].options.answer));
      await page.layout(tag(`글반응-${step}`));
      await page.press('다음');
      if (i === episode.steps.length - 1) await page.layout(tag('글내그림'));
    }
    await page.tap('.place[data-at="top-right"]');
    await page.layout(tag('글완료'));
    await page.press('그만하기');
    await page.layout(tag('종료'));
    await page.press('처음으로');

    const plays = await page.plays();
    check(tag('두 판 완료 기록'), plays.length === 2 && plays.every((p) => p.endReason === 'complete' && p.theme === theme) && plays.map((p) => p.variant).sort().join() === 'A,B', plays);
    check(tag('버전 일치'), checkVersions({ changelog: readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8'), appVersion: NS.APP_VERSION, recordVersion: plays[0].appVersion, guardianText: guardian }).length === 0);
    check(tag('콘솔·CSP 오류 없음'), page.problems.length === 0, page.problems);
    check(tag('외부 요청 없음'), page.requests.every((u) => u.startsWith(server.url)), page.requests.filter((u) => !u.startsWith(server.url)));
    await page.goto(server.url);
    check(tag('재실행 뒤 테마·기록 유지'), await page.eval('document.documentElement.dataset.theme') === theme && (await page.plays()).length === 2);
    await page.close();
  }

  // 2. 저장소 그대로(소재 누락 상태 포함) 끝까지 간다.
  {
    const page = await open({}, bare.url);
    await page.press('시작하기');
    await page.waitFor(`document.querySelector('.dialog[data-kind="error"]') || ${byText('잘 들려요')}`, 9000);
    if (await page.eval(`!!document.querySelector('.dialog')`)) {
      await page.layout('소재없음 음성오류');
      await page.press('글로 계속');
    } else await page.press('글로 할래요');
    await page.press('도장 찍기');
    const V = episode.variants.A;
    for (const step of episode.steps) {
      if (V[step].needsAsk) { await page.press('선생님께 다시 묻기'); await page.press('보기로'); }
      await page.layout(`소재없음 답대기-${step}`);
      await page.press(optionLabel(V[step].options.answer));
      await page.press('다음');
    }
    await page.tap('.place[data-at="top-left"]');
    await page.waitFor(byText('또 하기'));
    await page.layout('소재없음 완료');
    check('소재 없는 상태 완주', (await page.plays())[0].endReason === 'complete');
    check('소재 없는 상태 콘솔·CSP', realProblems(page).length === 0, realProblems(page));
    await page.close();
  }

  // 3. 글자 200%: 가로 잘림 없이 세로 스크롤만
  {
    const page = await open();
    await page.eval(`(() => { const s = new CSSStyleSheet(); s.replaceSync('html { font-size: 200% !important; }'); document.adoptedStyleSheets = [s]; })()`);
    const loose = async (name) => {
      for (const [w, h] of [[360, 560], [393, 852], [960, 540]]) {
        await page.resize(w, h);
        const bad = await page.eval(`(${measure})(false)`);
        check(`글자200% ${name} ${w}×${h}`, bad.length === 0, bad);
        if (shotDir) await page.screenshot(path.join(shotDir, `글자200-${name}-${w}x${h}.png`));
      }
    };
    await loose('홈');
    await page.press('시작하기'); await page.press('글로 할래요'); await page.press('도장 찍기'); await loose('답대기');
    for (let i = 0; i < 5; i += 1) { await page.tap('.hint'); if (i === 1 || i === 4) await page.press('보기로'); }
    await loose('힌트5');
    await page.close();
  }

  // 4. 파일을 직접 열어도 끝까지 간다.
  {
    const page = await open({}, 'file://' + path.join(ROOT, 'index.html'));
    await page.press('시작하기');
    await page.waitFor(`document.querySelector('.dialog[data-kind="error"]') || ${byText('잘 들려요')}`, 9000);
    await page.press(await page.eval(`!!document.querySelector('.dialog')`) ? '글로 계속' : '글로 할래요');
    await page.press('도장 찍기');
    for (const step of episode.steps) {
      const { needsAsk, options } = episode.variants.A[step];
      if (needsAsk) { await page.press('선생님께 다시 묻기'); await page.press('보기로'); }
      await page.press(optionLabel(options.answer));
      await page.press('다음');
    }
    await page.tap('.place[data-at="bottom-right"]');
    await page.waitFor(byText('또 하기'));
    check('파일 직접 열기 완주', true);
    await page.close();
  }
} catch (error) {
  check('중단 없이 진행', false, error.message);
} finally {
  await browser.close();
  await server.close();
  await bare.close();
}
console.log(`화면 시뮬레이션: 통과 ${passed} · 실패 ${failures.length} · 배치 측정 ${layouts}회 (모의 소재, 헤드리스 Chrome. 실기기 미확인)`);
process.exitCode = failures.length ? 1 : 0;
