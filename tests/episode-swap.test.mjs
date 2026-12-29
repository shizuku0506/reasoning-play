// T11: ID·판 이름·화자 이름·대사·정답·결과를 모두 바꾼 이야기로 같은 엔진을 완주시킨다. 테스트 전용 이야기다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp } from './support/load.mjs';
import { CORE_FILES, POSITIONS, createHarness } from './support/fakes.mjs';

const NS = loadApp(CORE_FILES);
const original = NS.episodes['art-class'];

const text = {
  hello: ['teacher', '어서 와, 여기는 바닷가 교실이야. 소리가 잘 나오니?'], seal: ['mong', '우리 표시부터 꾹 남기자!'],
  please: ['mong', '한 번만 더 알려 주실래요?'], oops: ['mong', '음, 처음부터 들어 볼까?'], tip: ['mong', '도움이 필요해?'],
  missed: ['mong', '방금 뭐라고 하셨지? 곰 선생님께 여쭤보자.'], where: ['mong', '이건 어느 쪽에 둘까?'],
  'at-nw': ['mong', '높은 왼쪽이네.'], 'at-ne': ['mong', '높은 오른쪽이네.'], 'at-sw': ['mong', '낮은 왼쪽이네.'], 'at-se': ['mong', '낮은 오른쪽이네.'],
  tail: ['teacher', '조각을 붙여요.'],
  'e-plan': ['teacher', '이번에는 크레파스로 돛단배를 그려요.'], 'e-why': ['teacher', '바다에 띄울 거예요.'], 'e-first': ['mong', '무엇을 그릴지 먼저 정하자. 어떤 그림이야?'],
  'e-first-easy': ['mong', '바다에 띄울 그림을 찾아보자.'], 'e-first-model': ['mong', '돛단배를 그린대. 돛단배를 눌러.'], 'e-first-ok': ['mong', '돛단배가 둥실 떴다.'],
  'e-back': ['mong', '손에는 무엇을 쥐기로 했더라?'], 'e-back-easy': ['mong', '손에 쥐는 도구를 떠올려 보자.'],
  'e-back-model': ['mong', '크레파스로 그리랬어. 크레파스를 눌러.'], 'e-back-ok': ['mong', '크레파스가 데굴데굴.'],
  'e-cut': ['teacher', '돛단배 위에'], 'e-all': ['teacher', '돛단배 위에 단추 조각을 붙여요.'],
  'e-cut-easy': ['mong', '무슨 조각이라고 하셨더라?'], 'e-cut-model': ['mong', '단추 조각이래. 단추를 눌러.'], 'e-cut-ok': ['mong', '단추가 반짝여.'],
  'm-plan': ['teacher', '이번에는 분필로 고래를 그려요.'], 'm-first': ['mong', '손에 쥘 것부터 챙기자. 무엇으로 그려?'],
  'm-first-easy': ['mong', '손에 쥐는 도구를 골라 보자.'], 'm-first-model': ['mong', '분필로 그린대. 분필을 눌러.'], 'm-first-ok': ['mong', '분필 가루가 폴폴.'],
  'm-back': ['mong', '바다에는 누구를 그리기로 했더라?'], 'm-back-easy': ['mong', '바다에 사는 그림을 떠올려 보자.'],
  'm-back-model': ['mong', '고래를 그리랬어. 고래를 눌러.'], 'm-back-ok': ['mong', '고래가 물을 뿜었다.'],
  'm-cut': ['teacher', '고래 옆에'], 'm-all': ['teacher', '고래 옆에 나뭇잎 조각을 붙여요.'],
  'm-cut-easy': ['mong', '무슨 조각이라고 하셨더라? 잘 떠올려 봐.'], 'm-cut-model': ['mong', '나뭇잎 조각이래. 나뭇잎을 눌러.'], 'm-cut-ok': ['mong', '나뭇잎이 살랑거려.']
};
const task = (p, name, more) => ({ easy: `${p}-${name}-easy`, model: `${p}-${name}-model`, ok: `${p}-${name}-ok`, needsAsk: false, ...more });
const gap = (before) => [
  { speaker: 'teacher', segments: [{ text: `${before} ` }, { text: '땡땡!', bell: true }, { text: ' 조각을 붙여요.' }] },
  { speaker: 'mong', segments: [{ text: '무슨 조각이지? 곰 선생님께 여쭤보자.' }] }
];
const story = {
  id: 'sea-class', rev: 3, title: '바닷가 교실',
  speakers: { teacher: { name: '곰 선생님' }, mong: { name: '여우 루루' } }, // 키는 인물 그림의 파일명이라 그대로 둔다
  lines: Object.fromEntries(Object.entries(text).map(([id, [speaker, words]]) => [id, { speaker, text: words }])),
  items: {
    crayon: { label: '크레파스', kind: 'tool' }, chalk: { label: '분필', kind: 'tool' },
    boat: { label: '돛단배', kind: 'drawing' }, whale: { label: '고래', kind: 'drawing' },
    button: { label: '단추', kind: 'sticker' }, leaf: { label: '나뭇잎', kind: 'sticker' }, shell: { label: '조개껍데기', kind: 'sticker' }
  },
  titles: { check: '귀 쫑긋', prepare: '준비물 챙기기', recall: '루루가 물어요', repair: '한 번 더 여쭙기', finish: '우리 바다' },
  check: { line: 'hello', textNotice: '지금부터 글로 보여 줄게.' }, stamp: { line: 'seal' },
  reactions: { ask: 'please', retry: 'oops', retryText: '음, 처음부터 읽어 볼까?', offer: 'tip', narrowText: '남은 두 칸을 봐.' },
  finish: {
    line: 'where',
    positions: [['top-left', '높은 왼쪽', 'at-nw'], ['top-right', '높은 오른쪽', 'at-ne'], ['bottom-left', '낮은 왼쪽', 'at-sw'], ['bottom-right', '낮은 오른쪽', 'at-se']]
      .map(([id, label, line]) => ({ id, label, line }))
  },
  steps: ['prepare', 'recall', 'repair'], variantOrder: ['evening', 'morning'],
  variants: {
    morning: {
      prepare: task('m', 'first', {
        intro: [{ line: 'm-plan' }, { line: 'm-first' }], source: ['m-plan', 'm-first'],
        options: { answer: 'chalk', same: 'crayon', other: 'whale', extra: 'boat' },
        focus: { line: 'm-first', text: '손에 쥘 것부터' }, phrases: { 'm-plan': ['이번에는 분필로', '고래를 그려요.'] }, result: { desk: 'chalk' }
      }),
      recall: task('m', 'back', {
        intro: [{ line: 'm-back' }], source: ['m-plan', 'm-back'],
        options: { answer: 'whale', same: 'boat', other: 'chalk', extra: 'crayon' },
        focus: { line: 'm-back', text: '누구를' }, phrases: { 'm-plan': ['이번에는 분필로', '고래를 그려요.'] }, result: { drawing: 'whale' }
      }),
      repair: task('m', 'cut', {
        intro: [{ line: 'm-cut' }, { cue: 'bell' }, { line: 'tail' }, { line: 'missed' }], textIntro: gap('고래 옆에'), source: ['m-all'], needsAsk: true,
        options: { answer: 'leaf', same: 'shell', other: 'whale', extra: 'button' },
        focus: { line: 'm-all', text: '조각을' }, phrases: { 'm-all': ['고래 옆에', '나뭇잎 조각을 붙여요.'] }, result: { sticker: 'leaf' }
      })
    },
    evening: {
      // 원본과 달리 지시가 두 문장이고 원문 묶음이 세 줄이다.
      prepare: task('e', 'first', {
        intro: [{ line: 'e-plan' }, { line: 'e-why' }, { line: 'e-first' }], source: ['e-plan', 'e-why', 'e-first'],
        options: { answer: 'boat', same: 'whale', other: 'crayon', extra: 'chalk' },
        focus: { line: 'e-first', text: '어떤 그림' }, phrases: { 'e-plan': ['이번에는 크레파스로', '돛단배를 그려요.'] }, result: { desk: 'boat' }
      }),
      recall: task('e', 'back', {
        intro: [{ line: 'e-back' }], source: ['e-plan', 'e-back'],
        options: { answer: 'crayon', same: 'chalk', other: 'boat', extra: 'whale' },
        focus: { line: 'e-back', text: '무엇을' }, phrases: { 'e-plan': ['이번에는 크레파스로', '돛단배를 그려요.'] }, result: { drawing: 'boat' }
      }),
      repair: task('e', 'cut', {
        intro: [{ line: 'e-cut' }, { cue: 'bell' }, { line: 'tail' }, { line: 'missed' }], textIntro: gap('돛단배 위에'), source: ['e-all'], needsAsk: true,
        options: { answer: 'button', same: 'leaf', other: 'boat', extra: 'shell' },
        focus: { line: 'e-all', text: '조각을' }, phrases: { 'e-all': ['돛단배 위에', '단추 조각을 붙여요.'] }, result: { sticker: 'button' }
      })
    }
  }
};
const answers = {
  evening: { prepare: 'boat', recall: 'crayon', repair: 'button' }, morning: { prepare: 'chalk', recall: 'whale', repair: 'leaf' }
};
const words = (id) => text[id][1];

test('T11 가상 이야기는 원본과 겹치는 것이 없고 이야기 검사를 통과한다', () => {
  assert.deepEqual(NS.validateEpisode(story), []);
  const shared = (a, b) => Object.keys(a).filter((key) => key in b);
  for (const key of ['lines', 'items', 'variants']) assert.deepEqual(shared(story[key], original[key]), [], key);
  const sentences = Object.values(original.lines).map((l) => l.text);
  assert.ok(Object.values(story.lines).every((l) => !sentences.includes(l.text)));
});

const PLAN = {
  evening: {
    prepare: { first: ['e-plan', 'e-why', 'e-first'], source: ['e-plan', 'e-why', 'e-first'], id: 'e-first', wrong: 'chalk' },
    recall: { first: ['e-back'], source: ['e-plan', 'e-back'], id: 'e-back', wrong: 'boat' },
    repair: { first: ['e-cut', 'bell', 'tail', 'missed'], source: ['e-all'], id: 'e-cut', wrong: 'shell' }
  },
  morning: {
    prepare: { first: ['m-plan', 'm-first'], source: ['m-plan', 'm-first'], id: 'm-first', wrong: 'boat' },
    recall: { first: ['m-back'], source: ['m-plan', 'm-back'], id: 'm-back', wrong: 'chalk' },
    repair: { first: ['m-cut', 'bell', 'tail', 'missed'], source: ['m-all'], id: 'm-cut', wrong: 'whale' }
  }
};

for (const mode of ['audio', 'text']) {
  test(`T11 다른 이야기도 진행 코드 수정 없이 끝난다 · ${mode === 'text' ? '글' : '듣기'}`, () => {
    const h = createHarness({ NS, episode: story, answers });
    const seen = new Set();
    h.game.subscribe((s) => seen.add(JSON.stringify([s.entries, s.options, s.positions, s.step, s.scene])));
    const heard = (fn) => h.sounds(() => { fn(); h.listen(); });
    const both = (fn, files, texts) => {
      const names = heard(fn);
      if (mode === 'audio') assert.deepEqual(names, files);
      else assert.deepEqual([names, h.text()], [[], texts]);
    };
    h.act('start');
    for (const [index, variant] of ['evening', 'morning'].entries()) {
      assert.equal(h.record().variant, variant, '판 순서도 이야기 데이터에 따른다');
      h.listen();
      h.act(mode === 'text' ? 'toText' : 'hearYes');
      h.listen();
      if (mode === 'text') assert.deepEqual(h.text(), ['지금부터 글로 보여 줄게.', words('seal')]);
      for (const step of story.steps) {
        const { first, source, id, wrong } = PLAN[variant][step];
        const lines = source.map(words);
        if (step === 'prepare' && mode === 'audio') {
          h.act('stamp');
          assert.deepEqual([h.state().phase, h.state().scene.teacher], ['presenting', 'hand'], '지시할 때 손을 든 선생님');
          h.listen();
          assert.deepEqual(h.lab.log.slice(-first.length).map((x) => x.name), first);
        } else if (step === 'prepare') both(() => h.act('stamp'), ['stamp', ...first], lines);
        if (step === 'repair') both(() => h.act('ask'), ['please', ...source], [words('please'), ...lines]);
        h.open();
        assert.deepEqual([h.state().step.title, h.state().options.slots.length], [story.titles[step], 4]);
        both(() => h.choose(wrong), ['oops', ...source], ['음, 처음부터 읽어 볼까?', ...lines]);
        h.open();
        heard(() => h.act('hint'));
        both(() => h.act('hint'), [`${id}-easy`], [words(`${id}-easy`)]);
        h.open();
        heard(() => h.act('hint'));
        if (mode === 'text') assert.ok(h.text().some((line) => line.includes(`*${story.variants[variant][step].focus.text}*`)));
        h.act('hint');
        assert.ok(h.text().includes('남은 두 칸을 봐.'));
        const { answer, same } = story.variants[variant][step].options;
        assert.deepEqual(h.state().options.slots.filter((s) => !s.hidden).map((s) => s.id).sort(), [answer, same].sort());
        both(() => h.act('hint'), [`${id}-model`], [words(`${id}-model`)]);
        h.open();
        assert.deepEqual(h.state().options.slots.filter((s) => s.highlight).map((s) => s.id), [answers[variant][step]]);
        both(() => h.choose(answers[variant][step]), [`${id}-ok`], [words(`${id}-ok`)]);
        assert.deepEqual(h.step().tries.map((t) => [t.choice, t.correct, t.help]), [[wrong, false, 0], [answers[variant][step], true, 5]]);
        const next = { prepare: 'recall', recall: 'repair' }[step];
        const nextText = { prepare: [words(PLAN[variant].recall.id)], repair: [words('where')] }[step]
          ?? [`${words(PLAN[variant].repair.id)} [땡땡!] 조각을 붙여요.`, '무슨 조각이지? 곰 선생님께 여쭤보자.'];
        both(() => h.act('next'), next ? PLAN[variant][next].first : ['where'], nextText);
      }
      const position = POSITIONS[index + 1];
      const said = ['at-ne', 'at-sw'][index];
      both(() => h.act('place', { position }), ['stick', said], [words(said)]);
      assert.deepEqual(h.state().scene.paper, {
        stamp: true, drawing: { evening: 'boat', morning: 'whale' }[variant], sticker: answers[variant].repair, placement: position
      });
      const rec = h.record();
      assert.deepEqual([rec.episodeId, rec.rev, rec.variant, rec.endReason], ['sea-class', 3, variant, 'complete']);
      h.act('restart');
    }
    assert.equal(h.record().variant, 'evening');
    assert.ok(h.lab.log.filter((x) => !x.path.includes('/sfx/')).every((x) => x.path.startsWith('assets/audio/ko/sea-class/r3/')));
    const everything = [...seen].join('\n');
    const leaked = [...Object.values(original.lines).map((l) => l.text), ...Object.keys(original.items), ...Object.values(original.speakers).map((s) => s.name), ...Object.values(original.titles)]
      .filter((word) => everything.includes(`"${word}"`));
    assert.deepEqual(leaked, [], '원본 이야기의 글이나 ID가 화면 상태에 섞임');
    h.verify();
  });
}

const DEFECTS = {
  '없는 대사 참조': (e) => { e.variants.morning.recall.ok = 'm-none'; },
  '없는 보기 참조': (e) => { e.variants.morning.recall.options.extra = 'anchor'; },
  '빠진 보기': (e) => { delete e.variants.evening.prepare.options.same; },
  '보기 중복': (e) => { e.variants.evening.prepare.options.extra = 'crayon'; },
  '정답 중복': (e) => { e.variants.evening.prepare.options.same = 'boat'; },
  '다른 단계의 쉬운 말 대신 정답을 말함': (e) => { e.variants.morning.recall.easy = 'm-back-model'; },
  '다른 판의 모범 답': (e) => { e.variants.morning.repair.model = 'e-cut-model'; },
  '원문에 없는 밑줄': (e) => { e.variants.morning.recall.focus.text = '무엇을'; },
  '묻기 전 정답 노출': (e) => { e.variants.morning.repair.textIntro[1].segments[0].text = '나뭇잎인가?'; }
};
for (const [name, inject] of Object.entries(DEFECTS)) {
  test(`T11 가상 이야기의 ${name}은(는) 이야기 검사가 거부한다`, () => {
    const broken = structuredClone(story);
    inject(broken);
    assert.notDeepEqual(NS.validateEpisode(broken), []);
  });
}
