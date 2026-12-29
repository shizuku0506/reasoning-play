// 미술 시간 이야기 데이터. 원본은 docs/SCRIPT.md, 모양은 docs/ARCHITECTURE.md.
// 승인된 개정은 고치지 않는다. 내용을 바꿀 때는 rev와 승인 기준본을 새로 만든다.
(function (root) {
  'use strict';
  const NS = (root.AnimalSchool = root.AnimalSchool || {});
  NS.episodes = NS.episodes || {};
  NS.episodes['art-class'] = {
    id: 'art-class',
    rev: 1,
    title: '미술 시간',
    speakers: {
      teacher: { name: '부엉이 선생님' },
      mong: { name: '몽이' }
    },
    lines: {
      'check': { speaker: 'teacher', text: '안녕, 여기는 미술실이야. 내 목소리가 들리니?' },
      'stamp': { speaker: 'mong', text: '여기, 우리 도장부터 콕 찍자!' },
      'ask': { speaker: 'mong', text: '선생님, 다시 말씀해 주세요.' },
      'retry': { speaker: 'mong', text: '어라? 다시 들어 보자.' },
      'offer': { speaker: 'mong', text: '힌트 볼래?' },
      'lost': { speaker: 'mong', text: '어? 종소리 때문에 못 들었어. 선생님께 다시 물어보자.' },
      'place': { speaker: 'mong', text: '스티커는 어디에 붙일까?' },
      'top-left': { speaker: 'mong', text: '왼쪽 위에 콕! 내 귀보다 높다.' },
      'top-right': { speaker: 'mong', text: '오른쪽 위에 붙였네. 손이 겨우 닿았어!' },
      'bottom-left': { speaker: 'mong', text: '왼쪽 아래에 쏙! 내 발 옆이야.' },
      'bottom-right': { speaker: 'mong', text: '오른쪽 아래에 딱 붙었어. 꼬리로 꾹 눌러 줄게.' },
      'a-plan': { speaker: 'teacher', text: '오늘은 색연필로 무지개를 그릴 거예요.' },
      'a-prepare': { speaker: 'mong', text: '먼저 그릴 때 쓸 걸 꺼내자. 뭘 꺼낼까?' },
      'a-prepare-easy': { speaker: 'mong', text: '손에 쥐고 그릴 도구를 찾아봐.' },
      'a-prepare-model': { speaker: 'mong', text: '색연필로 그린대. 색연필을 눌러 봐.' },
      'a-prepare-ok': { speaker: 'mong', text: '색연필은 여기 놓을게.' },
      'a-recall': { speaker: 'mong', text: '그런데 우리, 뭘 그리기로 했지?' },
      'a-recall-easy': { speaker: 'mong', text: '종이에 어떤 그림을 그리라고 하셨지?' },
      'a-recall-model': { speaker: 'mong', text: '무지개를 그리자고 하셨어. 무지개를 눌러 봐.' },
      'a-recall-ok': { speaker: 'mong', text: '무지개다! 나도 한 줄 그을래.' },
      'a-gap': { speaker: 'teacher', text: '무지개 옆에' },
      'a-full': { speaker: 'teacher', text: '무지개 옆에 별 스티커를 붙여 주세요.' },
      'a-repair-easy': { speaker: 'mong', text: '선생님이 말씀하신 스티커는 어떤 모양이야?' },
      'a-repair-model': { speaker: 'mong', text: '별 스티커야. 별을 눌러 봐.' },
      'a-repair-ok': { speaker: 'mong', text: '별 끝에 내 털이 붙었네. 후!' },
      'b-plan': { speaker: 'teacher', text: '오늘은 붓으로 해를 그릴 거예요.' },
      'b-prepare': { speaker: 'mong', text: '먼저 그림부터 골라 두자. 뭘 그릴까?' },
      'b-prepare-easy': { speaker: 'mong', text: '종이에 그릴 그림을 찾아봐.' },
      'b-prepare-model': { speaker: 'mong', text: '해를 그린대. 해를 눌러 봐.' },
      'b-prepare-ok': { speaker: 'mong', text: '해 그림은 여기 놓을게.' },
      'b-recall': { speaker: 'mong', text: '잠깐, 우리 뭘로 그리기로 했지?' },
      'b-recall-easy': { speaker: 'mong', text: '손에 어떤 도구를 들고 그리라고 하셨지?' },
      'b-recall-model': { speaker: 'mong', text: '붓으로 그리자고 하셨어. 붓을 눌러 봐.' },
      'b-recall-ok': { speaker: 'mong', text: '붓으로 쓱! 동그란 해가 떴네.' },
      'b-gap': { speaker: 'teacher', text: '해 옆에' },
      'b-full': { speaker: 'teacher', text: '해 옆에 하트 스티커를 붙여 주세요.' },
      'b-repair-easy': { speaker: 'mong', text: '어떤 모양의 스티커를 붙여 달라고 하셨지?' },
      'b-repair-model': { speaker: 'mong', text: '하트 스티커야. 하트를 눌러 봐.' },
      'b-repair-ok': { speaker: 'mong', text: '하트가 내 코에 붙을 뻔했어!' },
      'gap-end': { speaker: 'teacher', text: '스티커를 붙여 주세요.' }
    },
    items: {
      pencils: { label: '색연필', kind: 'tool' },
      brush: { label: '붓', kind: 'tool' },
      rainbow: { label: '무지개', kind: 'drawing' },
      sun: { label: '해', kind: 'drawing' },
      star: { label: '별', kind: 'sticker' },
      heart: { label: '하트', kind: 'sticker' },
      flower: { label: '꽃', kind: 'sticker' }
    },
    titles: {
      check: '소리 확인',
      prepare: '미술 준비',
      recall: '몽이의 질문',
      repair: '다시 묻기',
      finish: '내 그림'
    },
    check: { line: 'check', textNotice: '이제 글로 볼 수 있어.' },
    stamp: { line: 'stamp' },
    reactions: {
      ask: 'ask',
      retry: 'retry',
      retryText: '어라? 다시 읽어 보자.',
      offer: 'offer',
      narrowText: '둘 중에서 골라 봐.'
    },
    finish: {
      line: 'place',
      positions: [
        { id: 'top-left', label: '왼쪽 위', line: 'top-left' },
        { id: 'top-right', label: '오른쪽 위', line: 'top-right' },
        { id: 'bottom-left', label: '왼쪽 아래', line: 'bottom-left' },
        { id: 'bottom-right', label: '오른쪽 아래', line: 'bottom-right' }
      ]
    },
    steps: ['prepare', 'recall', 'repair'],
    variantOrder: ['A', 'B'],
    variants: {
      A: {
        prepare: {
          intro: [{ line: 'a-plan' }, { line: 'a-prepare' }],
          source: ['a-plan', 'a-prepare'],
          needsAsk: false,
          options: { answer: 'pencils', same: 'brush', other: 'rainbow', extra: 'sun' },
          easy: 'a-prepare-easy',
          model: 'a-prepare-model',
          ok: 'a-prepare-ok',
          focus: { line: 'a-prepare', text: '그릴 때 쓸 걸' },
          phrases: { 'a-plan': ['오늘은 색연필로', '무지개를 그릴 거예요.'] },
          result: { desk: 'pencils' }
        },
        recall: {
          intro: [{ line: 'a-recall' }],
          source: ['a-plan', 'a-recall'],
          needsAsk: false,
          options: { answer: 'rainbow', same: 'sun', other: 'pencils', extra: 'brush' },
          easy: 'a-recall-easy',
          model: 'a-recall-model',
          ok: 'a-recall-ok',
          focus: { line: 'a-recall', text: '뭘' },
          phrases: { 'a-plan': ['오늘은 색연필로', '무지개를 그릴 거예요.'] },
          result: { drawing: 'rainbow' }
        },
        repair: {
          intro: [{ line: 'a-gap' }, { cue: 'bell' }, { line: 'gap-end' }, { line: 'lost' }],
          textIntro: [
            {
              speaker: 'teacher',
              segments: [{ text: '무지개 옆에 ' }, { text: '딩동!', bell: true }, { text: ' 스티커를 붙여 주세요.' }]
            },
            { speaker: 'mong', segments: [{ text: '어떤 스티커지? 선생님께 다시 물어보자.' }] }
          ],
          source: ['a-full'],
          needsAsk: true,
          options: { answer: 'star', same: 'heart', other: 'rainbow', extra: 'flower' },
          easy: 'a-repair-easy',
          model: 'a-repair-model',
          ok: 'a-repair-ok',
          focus: { line: 'a-full', text: '스티커를' },
          phrases: { 'a-full': ['무지개 옆에', '별 스티커를 붙여 주세요.'] },
          result: { sticker: 'star' }
        }
      },
      B: {
        prepare: {
          intro: [{ line: 'b-plan' }, { line: 'b-prepare' }],
          source: ['b-plan', 'b-prepare'],
          needsAsk: false,
          options: { answer: 'sun', same: 'rainbow', other: 'brush', extra: 'pencils' },
          easy: 'b-prepare-easy',
          model: 'b-prepare-model',
          ok: 'b-prepare-ok',
          focus: { line: 'b-prepare', text: '그림부터' },
          phrases: { 'b-plan': ['오늘은 붓으로', '해를 그릴 거예요.'] },
          result: { desk: 'sun' }
        },
        recall: {
          intro: [{ line: 'b-recall' }],
          source: ['b-plan', 'b-recall'],
          needsAsk: false,
          options: { answer: 'brush', same: 'pencils', other: 'sun', extra: 'rainbow' },
          easy: 'b-recall-easy',
          model: 'b-recall-model',
          ok: 'b-recall-ok',
          focus: { line: 'b-recall', text: '뭘로' },
          phrases: { 'b-plan': ['오늘은 붓으로', '해를 그릴 거예요.'] },
          result: { drawing: 'sun' }
        },
        repair: {
          intro: [{ line: 'b-gap' }, { cue: 'bell' }, { line: 'gap-end' }, { line: 'lost' }],
          textIntro: [
            {
              speaker: 'teacher',
              segments: [{ text: '해 옆에 ' }, { text: '딩동!', bell: true }, { text: ' 스티커를 붙여 주세요.' }]
            },
            { speaker: 'mong', segments: [{ text: '어떤 스티커지? 선생님께 다시 물어보자.' }] }
          ],
          source: ['b-full'],
          needsAsk: true,
          options: { answer: 'heart', same: 'star', other: 'sun', extra: 'flower' },
          easy: 'b-repair-easy',
          model: 'b-repair-model',
          ok: 'b-repair-ok',
          focus: { line: 'b-full', text: '스티커를' },
          phrases: { 'b-full': ['해 옆에', '하트 스티커를 붙여 주세요.'] },
          result: { sticker: 'heart' }
        }
      }
    }
  };
})(globalThis);
