// 콘텐츠 검사: 대본 대조, 이야기 구조, 승인 기준본, 버전 일치, 소재 검사기.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { ROOT, loadApp } from './support/load.mjs';
import { approveSnapshot, checkSnapshot, checkVersions, serialize } from './support/snapshot.mjs';
import { ASSETS, EXPECTED_COUNTS, VOICE_IDS, checkAssets, compareEpisode } from './check-assets.mjs';

const NS = loadApp(['js/version.js', 'js/core/assets.js', 'js/content/validate.js', 'js/content/art-class.js']);
const episode = NS.episodes['art-class'];
const script = readFileSync(path.join(ROOT, 'docs/SCRIPT.md'), 'utf8');
const clone = () => structuredClone(episode);

/** 첫 칸 제목으로 문서의 표를 찾아 [칸, …] 행으로 돌려준다. */
function table(...header) {
  const rows = script.split('\n').map((l) => (l.startsWith('|') ? l.slice(1, l.lastIndexOf('|')).split('|').map((c) => c.trim()) : null));
  const at = rows.findIndex((r) => r && header.every((h, i) => r[i] === h));
  assert.notEqual(at, -1, `대본에 표가 없음: ${header.join(', ')}`);
  const end = rows.findIndex((r, i) => i > at && !r);
  return rows.slice(at + 2, end === -1 ? undefined : end);
}

function withTemp(t) {
  const dir = mkdtempSync(path.join(tmpdir(), 'animal-school-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('대본: 대사 40개의 ID·순서·화자·문장이 글자 그대로 같다', () => {
  const speakers = { 선생님: 'teacher', 몽이: 'mong' };
  const rows = table('ID', '화자', '실제 문장');
  assert.equal(rows.length, 40);
  assert.deepEqual(
    Object.entries(episode.lines).map(([id, l]) => [id, l.speaker, l.text]),
    rows.map(([id, who, text]) => [id, speakers[who], text])
  );
});

test('대본: 소재 사전의 이름표와 종류가 같다', () => {
  const kinds = { 도구: 'tool', '그릴 대상': 'drawing', 스티커: 'sticker' };
  assert.deepEqual(
    Object.entries(episode.items).map(([id, i]) => [id, i.label, i.kind]),
    table('ID', '이름표', '뜻').map(([id, label, kind]) => [id, label, kinds[kind]])
  );
});

test('대본: 정답·same·other·extra·밑줄이 같다', () => {
  const actual = episode.variantOrder.flatMap((v) => episode.steps.map((s) => {
    const { options: o, focus } = episode.variants[v][s];
    return [v, s, o.answer, o.same, o.other, o.extra, focus.text];
  }));
  assert.deepEqual(actual, table('판', '단계', '정답'));
});

test('대본: 순서와 화면 전용 글이 같다', () => {
  for (const [v, p] of [['A', 'a'], ['B', 'b']]) {
    const { prepare, recall, repair } = episode.variants[v];
    const flow = (task) => task.intro.map((part) => part.line ?? part.cue);
    assert.deepEqual(flow(prepare), [`${p}-plan`, `${p}-prepare`]);
    assert.deepEqual(flow(recall), [`${p}-recall`]);
    assert.deepEqual(flow(repair), [`${p}-gap`, 'bell', 'gap-end', 'lost']);
    assert.deepEqual([prepare.source, recall.source, repair.source], [[`${p}-plan`, `${p}-prepare`], [`${p}-plan`, `${p}-recall`], [`${p}-full`]]);
    assert.deepEqual([prepare.needsAsk, recall.needsAsk, repair.needsAsk], [false, false, true]);
    for (const [s, task] of Object.entries({ prepare, recall, repair })) {
      assert.deepEqual([task.easy, task.model, task.ok], [`${p}-${s}-easy`, `${p}-${s}-model`, `${p}-${s}-ok`]);
    }
    const [teacher, mong] = repair.textIntro.map((r) => r.segments.map((x) => (x.bell ? `[${x.text}]` : x.text)).join(''));
    assert.ok(script.includes(`“${teacher}”`), teacher);
    assert.ok(script.includes(`“${mong}”`), mong);
  }
  assert.deepEqual(episode.variants.A.prepare.result, { desk: 'pencils' });
  assert.deepEqual(episode.variants.A.recall.result, { drawing: 'rainbow' });
  assert.deepEqual(episode.variants.B.prepare.result, { desk: 'sun' });
  assert.deepEqual(episode.variants.B.recall.result, { drawing: 'sun' });
  for (const text of [episode.check.textNotice, episode.reactions.retryText, episode.reactions.narrowText]) {
    assert.ok(script.includes(`“${text}”`), text);
  }
  const order = script.match(/위치 버튼의 고정 순서는 (.+?)다\./)[1];
  assert.deepEqual(episode.finish.positions.map((p) => p.label), [...order.matchAll(/‘(.+?)’/g)].map((m) => m[1]));
  assert.deepEqual(episode.finish.positions.map((p) => p.line), ['top-left', 'top-right', 'bottom-left', 'bottom-right']);
});

test('이야기 검사: 승인한 원본은 통과하고 원본을 바꾸지 않는다', () => {
  const before = JSON.stringify(episode);
  assert.deepEqual(NS.validateEpisode(episode), []);
  assert.equal(JSON.stringify(episode), before);
});

const A = (e, step) => e.variants.A[step];
const defects = {
  '없는 대사 참조': [(e) => { A(e, 'prepare').ok = 'nope'; }, /없는 대사 'nope'/],
  '없는 보기 참조': [(e) => { A(e, 'prepare').options.extra = 'nope'; }, /없는 소재 'nope'/],
  '보기 누락': [(e) => { delete A(e, 'recall').options.other; }, /보기 other가 빠짐/],
  '보기 중복': [(e) => { A(e, 'recall').options.extra = 'pencils'; }, /서로 달라야/],
  '정답 중복': [(e) => { A(e, 'recall').options.same = 'rainbow'; }, /정답 'rainbow'이 다른 보기와 중복/],
  '없는 화자': [(e) => { e.lines.stamp.speaker = 'cat'; }, /없는 화자 'cat'/],
  '빈 문장': [(e) => { e.lines.stamp.text = ' '; }, /대사 stamp: 글이 비어/],
  '이름표 중복': [(e) => { e.items.heart.label = '별'; }, /이름표 '별'이 star와 겹침/],
  '다른 단계의 모범 답': [(e) => { A(e, 'prepare').model = 'a-recall-model'; }, /모범 답: 정답 '색연필'이 없음/],
  '모범 답에 다른 보기': [(e) => { e.lines['b-prepare-model'].text += ' 붓은 아니야.'; }, /모범 답: 다른 보기 '붓'/],
  '쉬운 말에 정답': [(e) => { e.lines['b-prepare-easy'].text = '해를 찾아봐.'; }, /쉬운 말: 정답 '해'이 드러남/],
  '초점 없음': [(e) => { A(e, 'recall').focus.text = '누가'; }, /한 번이 아니라 0번/],
  '초점 두 번': [(e) => { e.lines['a-recall'].text += ' 뭘?'; }, /한 번이 아니라 2번/],
  '초점이 원문 밖': [(e) => { A(e, 'recall').focus.line = 'a-prepare'; }, /초점: 원문 묶음에 없는/],
  '구절 불일치': [(e) => { A(e, 'prepare').phrases['a-plan'][0] = '오늘은 붓으로'; }, /이은 글이 원문과 다름/],
  '음성 첫 제시에 정답': [(e) => { A(e, 'repair').intro[0].line = 'a-full'; }, /정답 '별'이 음성 대사에/],
  '글 첫 제시에 정답': [(e) => { A(e, 'repair').textIntro[1].segments[0].text = '별 스티커인가?'; }, /정답 '별'이 글에/],
  '되묻는 질문에 정답': [(e) => { e.lines['a-recall'].text = '무지개랑 뭘 그리지?'; }, /recall 최초 제시: 정답 '무지개'/],
  '종소리 없음': [(e) => { A(e, 'repair').intro.splice(1, 1); }, /종소리는 대사와 대사 사이/],
  '종소리가 맨 앞': [(e) => { const { intro } = A(e, 'repair'); intro.unshift(...intro.splice(1, 1)); }, /종소리는 대사와 대사 사이/],
  '종 표시 없음': [(e) => { delete A(e, 'repair').textIntro[0].segments[1].bell; }, /종 표시는/],
  'needsAsk 해제': [(e) => { A(e, 'repair').needsAsk = false; }, /needsAsk가 true여야/],
  '쓰이지 않는 대사': [(e) => { e.lines.spare = { speaker: 'mong', text: '남는 말' }; }, /대사 spare: 어디에도/],
  '위치 3개': [(e) => { e.finish.positions.pop(); }, /위치는 4개/],
  '위치 중복': [(e) => { e.finish.positions[1].id = 'top-left'; }, /위치의 id가 중복/],
  '과제 누락': [(e) => { delete e.variants.B.recall; }, /B\/recall: 과제가 없음/],
  '판 하나뿐': [(e) => { e.variantOrder = ['A']; }, /2개 이상/],
  '단계 제목 없음': [(e) => { delete e.titles.recall; }, /단계 제목 recall/],
  '결과 소재 오류': [(e) => { A(e, 'repair').result = { sticker: 'heart' }; }, /고른 정답과 다른/],
  '개정 누락': [(e) => { delete e.rev; }, /개정 번호/]
};
for (const [name, [inject, expected]] of Object.entries(defects)) {
  test(`이야기 검사: ${name}을(를) 잡는다`, () => {
    const broken = clone();
    inject(broken);
    assert.match(NS.validateEpisode(broken).join('\n'), expected);
  });
}

test('이야기 검사: 망가진 값에도 던지지 않고, 여러 오류를 함께 모은다', () => {
  for (const bad of [undefined, null, 1, 'x', [], {}, { lines: [], variants: { A: null }, variantOrder: ['A', null], steps: [null, 'x'] }]) {
    assert.ok(NS.validateEpisode(bad).length > 0);
  }
  // 모든 위치의 값을 하나씩 null·숫자로 바꿔도 예외가 없어야 한다.
  const paths = [];
  (function walk(v, at) {
    for (const key of Object.keys(v)) {
      paths.push([...at, key]);
      if (v[key] && typeof v[key] === 'object') walk(v[key], [...at, key]);
    }
  })(episode, []);
  for (const at of paths) {
    for (const value of [null, 7]) {
      const broken = clone();
      at.slice(0, -1).reduce((o, k) => o[k], broken)[at.at(-1)] = value;
      assert.doesNotThrow(() => NS.validateEpisode(broken), at.join('.'));
    }
  }
  const broken = clone();
  broken.finish.positions.pop();
  A(broken, 'prepare').ok = 'nope';
  assert.ok(NS.validateEpisode(broken).length >= 2);
});

test('이야기 검사: 한 글자 이름표의 우연한 일치는 오류가 아니다', () => {
  const e = clone();
  e.lines['b-prepare-easy'].text = '다시 해 보자. 그림을 말해 주세요. 별로 어렵지 않아.';
  e.lines['a-repair-easy'].text = '특별한 모양이야. 별로 어렵지 않아.';
  assert.deepEqual(NS.validateEpisode(e), []);
});

test('이야기 검사: ID와 문장이 다른 이야기도 통과한다', () => {
  // 대사·보기·판 ID와 정답 이름을 모두 바꾼 복제본
  const labels = { 색연필: '크레파스', 무지개: '나비', 하트: '구름' };
  let json = JSON.stringify(episode);
  for (const [from, to] of Object.entries(labels)) json = json.replaceAll(from, to);
  const e = JSON.parse(json.replaceAll('"a-', '"x-').replaceAll('"pencils"', '"crayon"').replaceAll('"A"', '"first"'));
  e.id = 'other-class';
  assert.deepEqual(NS.validateEpisode(e), []);
});

test('기준본: 개정 1이 승인 내용과 같고 키 순서에는 영향받지 않는다', () => {
  assert.deepEqual(checkSnapshot(episode), []);
  const reversed = Object.fromEntries(Object.entries(clone()).reverse());
  assert.equal(serialize(reversed), serialize(episode));
  assert.equal(readFileSync(path.join(ROOT, 'tests/snapshots/art-class.r1.json'), 'utf8'), serialize(episode));
});

test('기준본: 내용 변경·배열 순서 변경·개정만 올림·기준본 없음은 실패한다', (t) => {
  const text = clone();
  text.lines.ask.text = '선생님, 한 번만 더요.';
  assert.match(checkSnapshot(text).join('\n'), /내용이 다름 lines\.ask\.text/);
  const order = clone();
  order.finish.positions.reverse();
  assert.notDeepEqual(checkSnapshot(order), []);
  const bumped = clone();
  bumped.rev = 2;
  assert.deepEqual(checkSnapshot(bumped), ['art-class.r2.json: 승인 기준본이 없음']);

  const dir = withTemp(t);
  assert.deepEqual(checkSnapshot(episode, dir), ['art-class.r1.json: 승인 기준본이 없음']);
  approveSnapshot(bumped, dir);
  assert.deepEqual(checkSnapshot(bumped, dir), ['art-class.r1.json: 승인 기준본이 없음'], '이전 기준본 삭제');
  approveSnapshot(episode, dir);
  assert.deepEqual(checkSnapshot(bumped, dir), []);
  assert.throws(() => approveSnapshot(text, dir), { code: 'EEXIST' });
  assert.deepEqual(checkSnapshot(episode, dir), []);
});

test('버전: 변경 이력이 앱 정의와 같고, 한 곳만 바꾸면 실패한다', () => {
  // 기록·보호자 화면의 실제 출력 연결은 통합 검사에서 한다. 여기서는 가상 입력이다.
  const input = {
    changelog: readFileSync(path.join(ROOT, 'CHANGELOG.md'), 'utf8'),
    appVersion: NS.APP_VERSION,
    recordVersion: NS.APP_VERSION,
    guardianText: `앱 버전 ${NS.APP_VERSION}`
  };
  assert.deepEqual(checkVersions(input), []);
  const only = (change, where) => {
    const errors = checkVersions({ ...input, ...change });
    assert.equal(errors.length, 1);
    assert.match(errors[0], where);
  };
  only({ changelog: `# 변경 이력\n\n## 9.9.9 · 미출시\n\n## ${NS.APP_VERSION}\n` }, /변경 이력: 9\.9\.9/);
  only({ changelog: '# 변경 이력\n' }, /변경 이력: 버전 없음/);
  only({ recordVersion: '9.9.9' }, /기록: 9\.9\.9/);
  only({ guardianText: '앱 버전 9.9.9' }, /보호자 화면: 9\.9\.9/);
  only({ guardianText: '' }, /보호자 화면: 버전 없음/);
  assert.equal(checkVersions({ ...input, appVersion: '9.9.9' }).length, 3);
});

// ── 소재 검사기: 임시 디렉터리에 형식만 맞춘 파일을 만든다. 정식 소재가 아니다.
const box = (type, ...parts) => {
  const body = Buffer.concat(parts);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length + 8);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, body]);
};
function m4a(codec = 'mp4a') {
  const esds = box('esds', Buffer.from([0, 0, 0, 0, 3, 8, 0, 1, 0, 4, 3, 0x40, 0x15, 0]));
  const stsd = box('stsd', Buffer.from([0, 0, 0, 0, 0, 0, 0, 1]), box(codec, Buffer.alloc(28), esds));
  const moov = box('moov', box('trak', box('mdia', box('minf', box('stbl', stsd)))));
  return Buffer.concat([box('ftyp', Buffer.from('M4A \0\0\0\0')), moov, box('mdat', Buffer.alloc(4))]);
}
function png(width, height, colorType = 6) {
  const chunk = (type, data) => {
    const b = box(type, data, Buffer.alloc(4));
    b.writeUInt32BE(data.length);
    return b;
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = colorType;
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', ihdr), chunk('IDAT', Buffer.alloc(4)), chunk('IEND', Buffer.alloc(0))]);
}
function webp(width, height, flags = 0) {
  const b = Buffer.alloc(30);
  b.write('RIFF', 0, 'latin1');
  b.writeUInt32LE(22, 4);
  b.write('WEBPVP8X', 8, 'latin1');
  b.writeUInt32LE(10, 16);
  b[20] = flags;
  b.writeUIntLE(width - 1, 24, 3);
  b.writeUIntLE(height - 1, 27, 3);
  return b;
}
const make = { m4a: () => m4a(), png: (a) => png(a.width, a.height), webp: (a) => webp(a.width, a.height) };

test('소재 목록: 59개, 종류별 수량과 이야기·앱 경로가 맞는다', () => {
  assert.equal(new Set(ASSETS.map((a) => a.path)).size, 59);
  for (const [kind, n] of Object.entries(EXPECTED_COUNTS)) assert.equal(ASSETS.filter((a) => a.kind === kind).length, n);
  assert.deepEqual([...VOICE_IDS].sort(), table('ID', '화자', '실제 문장').map(([id]) => id).sort());
  assert.deepEqual(compareEpisode(episode), []);
  const paths = ASSETS.map((a) => a.path);
  for (const id of Object.keys(episode.lines)) assert.ok(paths.includes(NS.assets.voice(episode, id)), id);
  for (const id of [...Object.keys(episode.items), 'paw']) assert.ok(paths.includes(NS.assets.item(id)), id);
  for (const id of ['teacher', 'teacher-hand', 'mong', 'mong-paw']) assert.ok(paths.includes(NS.assets.cast(id)), id);
  for (const id of ['stamp', 'bell', 'stick']) assert.ok(paths.includes(NS.assets.sfx(id)), id);
  for (const id of ['forest', 'cloud', 'space']) assert.ok(paths.includes(NS.assets.theme(id)), id);
  assert.ok(paths.includes(NS.assets.music()));
  const renamed = clone();
  renamed.lines.extra = renamed.lines.ask;
  delete renamed.lines.ask;
  assert.equal(compareEpisode(renamed).length, 2);
});

test('소재 검사: 전부 누락이면 59개 경로를 모두 알린다', (t) => {
  const result = checkAssets(withTemp(t), episode);
  assert.equal(result.ok, false);
  assert.deepEqual(result.issues.map((i) => i.path), ASSETS.map((a) => a.path));
});

test('소재 검사: 누락·빈 파일·서명·크기·투명·대소문자를 각각 잡는다', (t) => {
  const root = withTemp(t);
  const at = (p) => path.join(root, p);
  for (const asset of ASSETS) {
    mkdirSync(path.dirname(at(asset.path)), { recursive: true });
    writeFileSync(at(asset.path), make[asset.format](asset));
  }
  assert.deepEqual(checkAssets(root, episode).issues, []);
  assert.equal(checkAssets(root, episode).ok, true);

  const voice = 'assets/audio/ko/art-class/r1/ask.m4a';
  const cast = 'assets/img/cast/mong.png';
  const theme = 'assets/img/theme/space.webp';
  const cases = [
    [voice, null, /^누락$/],
    [voice, Buffer.alloc(0), /빈 파일/],
    [voice, Buffer.from('RIFF....WAVEfmt '), /ftyp/],
    [voice, m4a('alac'), /mp4a/],
    [voice, m4a().subarray(0, 60), /손상/],
    [cast, webp(768, 768), /PNG 서명/],
    [cast, png(384, 768), /크기 384×768/],
    [cast, png(768, 768, 2), /알파/],
    [cast, png(768, 768).subarray(0, 40), /손상/],
    [theme, png(1600, 1200), /WebP 서명/],
    [theme, webp(1200, 1600), /크기 1200×1600/],
    [theme, webp(1600, 1200, 0x10), /불투명/]
  ];
  for (const [file, content, expected] of cases) {
    const good = readFileSync(at(file));
    if (content) writeFileSync(at(file), content);
    else rmSync(at(file));
    const { ok, issues } = checkAssets(root, episode);
    assert.equal(ok, false);
    assert.equal(issues.length, 1, JSON.stringify(issues));
    assert.equal(issues[0].path, file);
    assert.match(issues[0].problem, expected);
    writeFileSync(at(file), good);
  }

  renameSync(at(cast), at('assets/img/cast/Mong.png'));
  assert.match(checkAssets(root, episode).issues[0].problem, /대소문자 불일치\(실제 이름 Mong\.png\)/);
  renameSync(at('assets/img/cast/Mong.png'), at(cast));
  renameSync(at(cast), at('assets/img/cast/mong.jpg'));
  assert.match(checkAssets(root, episode).issues[0].problem, /확장자가 다른 mong\.jpg/);
});
