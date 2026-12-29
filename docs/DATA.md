# M01 · 기기 내 기록 계약 v1

2026-12-29 · 연습 과정 관찰용이다. `v`는 저장 구조, `appVersion`은 실행판, `episodeId + rev + variant + step`은 그때의 내용과 질문을 가리킨다. 어느 것도 진단 지표가 아니다.

## 저장 위치와 수명

| localStorage 키 | 허용 값 |
| --- | --- |
| `reasoning-play:settings:v1` | JSON 객체 `{"theme":"forest","bgm":true,"sfx":true}`. 테마는 forest/cloud/space. 이 값이 기본값이다. |
| `reasoning-play:plays:v1` | JSON 배열. 기본 빈 배열. 진행 중 판의 마지막 스냅샷을 포함해 최근 100판. 최신 시작 순으로 보존한다. |

위 두 키만 명시적으로 접근한다. 다른 키의 이름·개수·값을 조사하거나 저장소 전체를 비우지 않는다. `mp1` 자원, 다른 앱의 인증정보·파일·데이터·서비스 워커에 접근하지 않는다. 같은 출처의 경로와 접두사는 보안 경계가 아니다. [브라우저 저장소 범위](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage)를 고려해 어떤 비밀값도 넣지 않는다. 파일 직접 열기의 저장소 실패에도 놀이가 가능해야 한다.

판 시작 시 새 임의 UUID를 만든다. 시간은 UTC epoch 밀리초. 단계·모드·배치 확정, 탭 여부 최초 변경, 요청·힌트·시도·완료·그만·숨김 시 저장한다. 이벤트당 배열을 다시 읽어 같은 ID를 교체하거나 새 항목을 추가하고 한 번에 직렬화한다. 오래된 판부터 자르고 100판 미만의 임의 삭제는 하지 않는다. 설정과 기록의 실패는 분리한다. 여러 탭의 동시 진행은 지원 범위 밖이다.

- 실행 중에는 메모리에 진행 상태를 별도 유지한다. 영속 사본은 예기치 않은 종료에 대비해 새 판부터 `endReason: "left"`, `end: null`인 중간 기록을 남긴다. **현재 문서에 살아 있는 ID는 진행 중**이다. 같은 문서에 복귀하면 계속 덮어쓴다. 새 문서로 시작해 이전 메모리가 없을 때만 남은 중간 기록을 이탈로 해석한다. 마지막 저장 시각은 이탈 시각이 아니다. 탭 닫기 이벤트·머문 시간으로 추정하지 않는다.
- 5단계 선택 즉시 `complete`, 그 전에 종료를 확정하면 `quit`. 두 경우만 `end`를 기록한다. 결과를 확정한 ID에는 뒤늦은 이벤트가 들어와도 쓰지 않는다. ‘또 하기’는 새 ID다. 종료 확인 취소는 종료가 아니다.
- 접근 거부·용량 초과·알 수 없는 형식·JSON 손상 시 원본을 지우거나 덮지 않는다. 해당 키만 현재 페이지 메모리로 전환한다. 소리·힌트·완료 경로를 계속 제공하고 보호자 패널에 “이번 변경은 이 화면을 닫으면 사라져요.”라고 표시한다. 다른 앱의 저장소를 비워 공간을 만들지 않는다.
- 시도 횟수 때문에 놀이를 중단하지 않는다. 단계별 첫 시도 1개와 가장 최근 49개를 보존하고 초과분은 중간부터 버린다. 전체 수 `attempts`와 각 시도의 `n`은 줄이지 않는다. 누락분은 `attempts - tries.length`로 알 수 있다.

## 필드와 값

| 판 필드 | 형식과 시점 |
| --- | --- |
| v, app, appVersion | 정수 1, 문자열 reasoning-play, 이번 개발판 0.1.0 |
| id, at, updated, end | 판마다 새로 발급한 UUID 문자열, 시작·마지막 저장·종료 시각. 종료 전 end만 null |
| episodeId, rev, variant, theme | art-class, 양의 정수 1, A/B, 시작한 테마 키. 판 안에서 불변 |
| stage, endReason | 1~5 마지막 도달 단계, complete/quit/left. 완료는 5에서만 가능 |
| soundCheck | pending/yes/text/error. ‘잘 들려요’는 yes, 직접 글 선택은 text, 시험 음성 오류에서 글 선택은 error. 재시도 성공 후 yes 가능 |
| mode, textReason | 미결정 pending 또는 audio/text. 글 전환 이유는 null/user/error. 판의 마지막 모드이며 각 시도 당시 모드는 별도 보관 |
| audioErrors | 필수 음성 재생 실패·시간 초과 횟수. 취소·숨김·장식음 실패 제외 |
| steps | 진입한 단계 2~4의 객체를 순서대로 저장. 1에서 그만하면 빈 배열. 5는 placement로 기록 |
| placement | 미선택 null. 완료 시 top-left/top-right/bottom-left/bottom-right. 점수와 정오 없음 |

| 단계 필드 | 값과 정의 |
| --- | --- |
| step | prepare/recall/repair. 판과 합쳐 질문 변형이 정해진다 |
| modeStart, modeEnd | 해당 단계 진입·최종 시점의 audio/text. 예를 들어 3 도중 전환하면 audio → text |
| order | 첫 보기 노출 전 빈 배열, 노출 후 [보기 사전](SCRIPT.md)의 ID 4개. 왼쪽 위부터 행 우선. 축소 후에도 원래 네 자리 유지 |
| help | 실제 제시한 최고 추가 도움 단계 0~5. 보기 전 0. 제시 전 취소는 올리지 않는다 |
| asks, guidedAsks, autoReplays | 각 0 이상의 정수. asks는 자발적 다시 묻기만, guidedAsks는 4의 유도 요청만 0 또는 1, autoReplays는 오답 뒤 자동 재안내 횟수. 요청 수락 시 한 번 증가. 기술적 재생·소리 확인·힌트·복귀는 제외 |
| earlyTap | 처음 false. 2~4의 지시·질문 또는 그 재제시 음성이 끝나기 전에 비활성 과제 영역에 새 누름이 시작되면 true로 유지. 시험 음성·도장 탭 자체·제어 버튼·전환·스크롤·반응 중 입력 제외. 시각·좌표·누름 원문은 저장하지 않는다 |
| attempts, tries | 답으로 접수한 총 횟수와 시도 배열. 정답이 나오면 더 받지 않는다. 위치 선택·도장은 시도가 아니다 |
| tries[] | `n` 1부터 시작, `choice` 보기 ID, `correct` 당시 정오 boolean, `help` 0~5, `mode` audio/text, `asks` 당시 누적 자발 요청 수, `earlyTap` 당시 플래그. 각 값은 접수 시점의 사본 |

판정은 **해당 단계 안에서만** 한다. 첫 시도이며 도움 0인 답만 독립 첫 선택이다. 그중 `correct=true`만 독립 첫 정답이다. 도움 0의 이후 정답은 재시도, 1~4는 힌트 후, 5는 예시 후다. 자발적으로 원문을 다시 물어도 도움 0일 수 있어 ‘한 번만 듣고 해결’로 표시하지 않는다. 4는 유도 요청 뒤의 선택이므로 스스로 질문했다고 합산하지 않는다. 도움 3으로 원문을 본 시도는 듣기 모드에서도 글 지원을 받은 것이다. 첫 선택 전 종료는 무응답이다. 음성이 끝났다는 사실이나 이른 탭은 집중력의 증거가 아니다.

## 가상 예시 · 3단계 첫 답 직전 그만한 판

```json
{
  "v": 1, "app": "reasoning-play", "appVersion": "0.1.0",
  "id": "00000000-0000-4000-8000-000000000001",
  "at": 1798761600000, "updated": 1798761650000, "end": 1798761650000,
  "episodeId": "art-class", "rev": 1, "variant": "A", "theme": "forest",
  "stage": 3, "endReason": "quit", "soundCheck": "yes",
  "mode": "text", "textReason": "error", "audioErrors": 1,
  "steps": [
    {
      "step": "prepare", "modeStart": "audio", "modeEnd": "audio",
      "order": ["sun", "pencils", "rainbow", "brush"],
      "help": 2, "asks": 1, "guidedAsks": 0, "autoReplays": 1,
      "earlyTap": true, "attempts": 2,
      "tries": [
        {"n": 1, "choice": "rainbow", "correct": false, "help": 0, "mode": "audio", "asks": 0, "earlyTap": true},
        {"n": 2, "choice": "pencils", "correct": true, "help": 2, "mode": "audio", "asks": 1, "earlyTap": true}
      ]
    },
    {
      "step": "recall", "modeStart": "audio", "modeEnd": "text",
      "order": ["pencils", "brush", "sun", "rainbow"],
      "help": 0, "asks": 0, "guidedAsks": 0, "autoReplays": 0,
      "earlyTap": false, "attempts": 0, "tries": []
    }
  ],
  "placement": null
}
```

## 호환과 금지

M01이 첫 정식 형식이다. 과거 문서 속 예시는 저장된 운영 데이터로 간주하지 않는다. 알 수 없는 버전을 자동 변환하지 않는다. 이야기 내용 변경은 개정 번호를 올리고 당시 선택·배치·정오를 보존한다. 키 또는 형식 변경에는 별도 이행 계획이 필요하다.

이름·사진·생년월일·건강/검사 정보·음성·발화·자유 입력·기기 식별자·토큰은 기록, 로그, 테스트에 넣지 않는다. 가상 예시 외 실제 기록은 저장소에 커밋하지 않는다. M01에는 네트워크 저장·연결 요청·백업·토큰 UI가 없다. 향후 별도 승인 시에만 비공개 `math-practice-data`의 `apps/reasoning-play/sets/<profile>/<YYYY-MM>/<session-uuid>.json`(UTC 시작 월, 가상 프로필)을 검토한다. 수학 전용 `sets/`에는 접근하지 않는다. 당시 비공개 여부·인증 경계·중복 및 덮어쓰기 방지·동기화 실패 보존을 새로 검토한다.
