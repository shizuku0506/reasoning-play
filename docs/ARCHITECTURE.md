# M01 구현 구조와 모듈 계약

2026-12-29 · Claude Code · 앱 `0.1.0`. 동작 기준은 [명세](SPEC.md)·[대본](SCRIPT.md)·[화면](DESIGN.md)·[기록](DATA.md)·[인수 기준](ACCEPTANCE.md)이다. 이 문서는 그 동작을 어느 파일이 맡고 서로 무엇을 주고받는지만 정한다. 충돌하면 앞의 문서가 우선한다.

## 원칙

- 빌드·의존성·서버 없음. **ES 모듈을 쓰지 않는다.** `file://`에서 모듈 로드가 막히기 때문이다. 모든 JS는 `defer` 일반 스크립트이며 `globalThis.AnimalSchool`(이하 NS)에만 붙는다.
- 진행 엔진은 DOM·`window`·`localStorage`·`Audio`·`Date`·`Math.random`을 직접 만지지 않고 주입받는다. 화면은 엔진 상태를 그리고 동작을 보낼 뿐 판정·기록·재생을 하지 않는다.
- 진행 코드와 화면 코드에 `A`/`B`, 보기 ID, 대사 문장으로 분기하는 곳이 없어야 한다. 이야기 데이터만 바꾼 복제본이 그대로 돌아야 한다.

```js
(function (root) {
  'use strict';
  const NS = (root.AnimalSchool = root.AnimalSchool || {});
  // NS.무엇 = ...
})(globalThis);
```

## 파일과 로드 순서

| 순서 | 파일 | 내보내는 것 |
| ---: | --- | --- |
| 1 | `js/version.js` | `NS.APP_ID`, `NS.APP_VERSION` (유일한 버전 정의) |
| 2 | `js/core/assets.js` | `NS.assets` 상대 경로 조립 |
| 3 | `js/content/validate.js` | `NS.validateEpisode(episode) → string[]` (빈 배열이면 정상) |
| 4 | `js/content/art-class.js` | `NS.episodes['art-class']` |
| 5 | `js/core/store.js` | `NS.createStore({ getStorage })` 설정·기록 |
| 6 | `js/core/audio.js` | `NS.createPlayer({ createAudio, clock })` 음성·종·음악 |
| 7 | `js/core/game.js` | `NS.createGame(deps)` 진행 엔진 |
| 8 | `js/core/browser.js` | `NS.createBrowserDeps(window)` 실제 브라우저 의존성 |
| 9 | `js/ui/press-gate.js` | `NS.createPressGate()` 누름과 뗌의 짝 검사 |
| 10 | `js/ui/dom.js` | `NS.dom` 요소 생성·갱신 도우미 |
| 11 | `js/ui/drawings.js` | `NS.drawings` 정식 그림이 없을 때의 인물·창틀·아이콘 도형 |
| 12 | `js/ui/pictures.js` | `NS.createPictures()` 그림 유무를 주소마다 한 번만 확인 |
| 13 | `js/ui/scene.js` | `NS.createScene({ pictures, episode })` 책상·종이·인물 장면 |
| 14 | `js/ui/view.js` | `NS.createView(root, { episode, dispatch })` → `{ render(state) }` |
| 15 | `js/main.js` | 조립과 문서 이벤트 연결 |

그 밖에 `index.html`, `favicon.svg`, `css/{base,scene,layout}.css`, `tests/`가 있다. `js/ui/` 안에서 파일을 더 나눠도 된다. 그때는 이 표와 `index.html`을 함께 고친다.

## 이야기 데이터

```js
NS.episodes['art-class'] = {
  id: 'art-class', rev: 1, title: '미술 시간',
  speakers: { teacher: { name: '부엉이 선생님' }, mong: { name: '몽이' } },
  lines: { 'a-plan': { speaker: 'teacher', text: '…' } /* 대본 표의 40개 전부 */ },
  items: { pencils: { label: '색연필', kind: 'tool' } /* kind: tool | drawing | sticker, 7개 */ },
  titles: { check: '소리 확인', prepare: '미술 준비', recall: '몽이의 질문', repair: '다시 묻기', finish: '내 그림' },
  check: { line: 'check', textNotice: '이제 글로 볼 수 있어.' },
  stamp: { line: 'stamp' },
  reactions: {
    ask: 'ask', retry: 'retry', retryText: '어라? 다시 읽어 보자.',
    offer: 'offer', narrowText: '둘 중에서 골라 봐.'
  },
  finish: {
    line: 'place',
    positions: [ { id: 'top-left', label: '왼쪽 위', line: 'top-left' } /* 대본 순서로 4개 */ ]
  },
  steps: ['prepare', 'recall', 'repair'],
  variantOrder: ['A', 'B'],
  variants: {
    A: {
      prepare: {
        intro: [{ line: 'a-plan' }, { line: 'a-prepare' }],   // 최초 제시
        source: ['a-plan', 'a-prepare'],                      // 원문 묶음
        needsAsk: false,
        options: { answer: 'pencils', same: 'brush', other: 'rainbow', extra: 'sun' },
        easy: 'a-prepare-easy', model: 'a-prepare-model', ok: 'a-prepare-ok',
        focus: { line: 'a-prepare', text: '그릴 때 쓸 걸' },  // 해당 원문에 정확히 한 번 존재
        phrases: { 'a-plan': ['오늘은 색연필로', '무지개를 그릴 거예요.'] },
        result: { desk: 'pencils' }                           // desk | drawing | sticker
      },
      repair: {
        intro: [{ line: 'a-gap' }, { cue: 'bell' }, { line: 'gap-end' }, { line: 'lost' }],
        textIntro: [                                          // 글 경로 최초 제시. 없으면 intro의 원문 사용
          { speaker: 'teacher', segments: [{ text: '무지개 옆에 ' }, { text: '딩동!', bell: true }, { text: ' 스티커를 붙여 주세요.' }] },
          { speaker: 'mong', segments: [{ text: '어떤 스티커지? 선생님께 다시 물어보자.' }] }
        ],
        needsAsk: true /* 나머지는 prepare와 같은 모양 */
      }
    }
  }
};
```

`result.drawing`은 A·B 모두 3단계 성공 때 나타나는 그림이다(A `rainbow`, B `sun`). B의 2단계 `desk`는 `sun`이다. 4단계는 `sticker`다. 파일 경로나 앱 버전을 이야기 데이터에 넣지 않는다.

## 엔진

```js
const game = NS.createGame({ episode, appId, appVersion, store, player, clock, random, uuid });
game.getState();            // 아래 상태. 호출자가 바꿔도 엔진에 영향 없음
game.subscribe(fn);         // 바뀔 때마다 fn(state). 해지 함수를 반환
game.dispatch({ type, epoch, ... }); // 받아들였으면 true
```

`clock`은 `{ now, setTimeout, clearTimeout }`이다. `random`은 `[0,1)`을 준다.

### 상태

| 필드 | 값 |
| --- | --- |
| `screen` | `home` `check` `stamp` `question` `finish` `complete` `ended` |
| `phase` | check·finish: `playing` `ready` / stamp: `playing` `ready` / question: 아래 표 / complete: `reaction` `idle` / 그 외 `idle` |
| `overlay` | `null` `quit` `audioError` `resume`. 맨 위 하나만 |
| `epoch` | 과제 입력의 의미가 바뀔 때마다 증가하는 정수 |
| `settings`, `theme` | 저장 설정 `{theme,bgm,sfx}`, 지금 그릴 테마(판 중에는 시작한 테마) |
| `storage` | `{ settings: 'ok' 또는 'memory', plays: 'ok' 또는 'memory' }` |
| `step` | `{ id, number, total: 5, title }`. id는 check/prepare/recall/repair/finish. 홈·종료는 null |
| `mode` | `pending` `audio` `text` |
| `speaking` | 지금 말하는 화자 키 또는 null |
| `bell` | `null` `sound`(종소리 재생 중) `visual`(소리 대신 “딩동!” 표시) |
| `entries` | **지금 보여도 되는 글만** 담은 배열. 듣는 중이라 숨길 글과 가려진 정답은 상태에 넣지 않는다 |
| `options` | null 또는 `{ enabled, slots: [{ id, label, hidden, highlight } × 4] }`. 숨긴 칸은 `{ hidden: true }`만 준다 |
| `positions` | null 또는 `{ enabled, items: [{ id, label }] }` |
| `help` | `{ level, label, offered }`. label은 `힌트` `다음 힌트` `답 다시 보기` |
| `can` | 동작 이름 → boolean. 화면은 이 값으로만 활성·노출을 정한다 |
| `scene` | `{ teacher: 'idle' 또는 'hand' 또는 null, mong: 'idle' 또는 'paw' 또는 null, paper: { stamp, drawing, sticker, placement }, desk, paw }`. 보기 ID 또는 null. 3단계에서 지난 정답은 넣지 않는다 |

`entries[]`는 `{ kind, speaker, name, rows }`다. `rows`는 눈에 보이는 줄의 배열이고 각 줄은 `{ text, strong?, bell? }` 조각의 배열이다. `kind`는 `source` `easy` `note` `model` `request` `retry` `offer` `reaction` `info` `prompt`다.

### question의 phase

| phase | 뜻 | 보기 |
| --- | --- | --- |
| `presenting` | 첫 제시 음성 | null |
| `askGate` | 4단계, 다시 묻기 전 | null |
| `answer` | 답 대기 | 활성 |
| `replaying` | 다시 묻기·힌트·오답 재안내 음성 | 첫 노출 뒤면 비활성으로 유지. 4단계 첫 요청 중이면 null |
| `guide` | 글 경로의 안내 면. `보기로`를 눌러 answer로 간다 | null |
| `reaction` | 정답 반응. `다음` 가능 | null |

글 경로 규칙: 최초 제시는 바로 `answer`(4단계는 `askGate`)이고 원문을 함께 보여 준다. 다시 묻기·오답·힌트 2·힌트 5는 `guide`를 먼저 보여 준다. 힌트 1·3·4는 `answer`에 바로 반영한다.

`answer`에 남는 글: 글 경로는 원문 + 도움 2·3이면 쉬운 말, 4이면 “둘 중에서 골라 봐.”, 5이면 모범 답. 도움 1 이상은 구절별 줄바꿈, 3 이상은 초점 강조. 듣기는 도움 3부터 원문을 두고 4·5의 글을 더한다. 듣기에서는 줄바꿈·초점 강조를 하지 않는다.

### 동작

| 분류 | type |
| --- | --- |
| 홈·설정 | `start` `setTheme{theme}` `setBgm{on}` `setSfx{on}` `gesture`(홈·완료의 아무 사용자 탭. 음악 허용용) |
| 1단계 | `hearYes` `hearAgain` `toText` |
| 과제 | `stamp` `ask` `hint` `choose{id}` `showOptions` `next` `place{position}` |
| 공통 | `toText`(1~5) `quit`(확인 창 열기. 완료 화면에서는 바로 종료) |
| 창 | `quitCancel` `quitConfirm` `resume` `retryAudio` `textFromError` |
| 완료·종료 | `restart` `home` |
| 문서·입력 | `hidden` `visible` `taskDown`(과제 영역에 새 누름이 시작됨. `earlyTap` 판단은 엔진이 한다) |

- `hearYes hearAgain stamp ask hint choose showOptions next place`는 `epoch`가 현재 값과 같아야 받는다. 화면은 **누르기 시작한 때의 epoch**을 보낸다. 잠금 중에 누르고 풀린 뒤 뗀 입력이 여기서 버려진다.
- 받을 수 없는 동작은 상태·기록을 바꾸지 않고 `false`를 돌려준다.
- 겹친 창(복귀 → 오류 → 그만 확인)은 엔진이 쌓아 두고 취소하면 아래 창으로 돌아간다.

## 화면

`view.render(state)`는 같은 상태로 여러 번 불러도 결과가 같아야 하고, 누르고 있는 버튼 요소를 불필요하게 갈아 끼우지 않는다. 보호자 패널의 열림만 화면이 자체로 가진다. 앱 공통 버튼 글은 화면 코드에, 이야기 글은 이야기 데이터에 둔다. 그림 로드가 실패하면 이름표·화자 이름·CSS 도형으로 대체한다. CSP 때문에 `style` 속성 문자열·인라인 스크립트를 쓰지 않는다.

## 테스트

`tests/support/load.mjs`가 `index.html`과 같은 순서로 `js/`를 읽어 새 NS를 만든다. 테스트 대역은 `tests/` 안에만 둔다. `tests/support/cdp.mjs`는 설치된 Chrome을 임시 프로필로 띄워 화면을 검사하는 도우미이며 앱에 포함되지 않는다. `tests/screen-check.mjs`가 이것으로 실제 앱을 A·B 끝까지 조작한다.
