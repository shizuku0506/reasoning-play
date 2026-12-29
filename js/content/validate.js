// 이야기 데이터의 순수 검사. 던지지 않고 찾은 문제를 한국어로 모두 모아 돌려준다.
(function (root) {
  'use strict';
  const NS = (root.AnimalSchool = root.AnimalSchool || {});

  const ROLES = ['answer', 'same', 'other', 'extra'];
  const KINDS = ['tool', 'drawing', 'sticker'];
  const PLACES = ['desk', 'drawing', 'sticker'];
  const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;

  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const obj = (v) => (isObj(v) ? v : {});
  const arr = (v) => (Array.isArray(v) ? v : []);
  const has = (o, key) => typeof key === 'string' && Object.prototype.hasOwnProperty.call(o, key);
  const filled = (v) => typeof v === 'string' && v.trim() !== '';
  const show = (v) => (typeof v === 'string' ? `'${v}'` : v === undefined ? '(없음)' : `(${typeof v})`);

  // 한 글자 이름표는 '해 주세요', '별로'처럼 다른 낱말과 우연히 겹친다.
  // 어절 첫머리이면서 뒤가 끝·조사·흔한 합성 명사일 때만 그 이름표로 본다.
  const TAIL = '(?=$|[^가-힣]|(?:을|를|이|가|은|는|과|와|의|에|도|만|랑|이랑|으로|로|하고|부터|까지|처럼|이다|다|이야|야|예요|이에요|모양|그림|스티커)(?:$|[^가-힣])|(?:모양|그림|스티커))';
  // 동사 '하다'의 활용과 글자가 같은 이름표에서 뺄 뒷말.
  const VERB_USE = { 해: '(?!야|도|\\s+(?:주|줘|줄|보|봐|볼|두|둬|놓|놔|달|드))' , 별: '(?!로(?:$|[^가-힣]))' };

  function pattern(label) {
    const safe = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if ([...label].length > 1) return new RegExp(safe, 'g');
    return new RegExp(`(?<![가-힣])${safe}${has(VERB_USE, label) ? VERB_USE[label] : ''}${TAIL}`, 'g');
  }

  /** text에 나온 이름표. 긴 이름부터 지워 '색연필' 속 '연필'을 따로 세지 않는다. */
  function mentions(text, labels) {
    const found = new Set();
    let rest = typeof text === 'string' ? text : '';
    for (const label of labels.filter(filled).sort((a, b) => b.length - a.length)) {
      const next = rest.replace(pattern(label), '\u0000');
      if (next !== rest) found.add(label);
      rest = next;
    }
    return found;
  }

  function count(text, part) {
    let n = 0;
    for (let at = text.indexOf(part); at !== -1; at = text.indexOf(part, at + 1)) n += 1;
    return n;
  }

  function validateEpisode(episode) {
    const errors = [];
    const fail = (where, message) => errors.push(`${where}: ${message}`);
    if (!isObj(episode)) return ['이야기: 데이터가 객체가 아님'];

    const lines = obj(episode.lines);
    const items = obj(episode.items);
    const speakers = obj(episode.speakers);
    const variants = obj(episode.variants);
    const used = new Set();
    const textOf = (id) => (has(lines, id) && typeof obj(lines[id]).text === 'string' ? lines[id].text : '');
    const labelOf = (id) => (has(items, id) ? obj(items[id]).label : undefined);

    function useLine(id, where) {
      if (!has(lines, id)) {
        fail(where, `없는 대사 ${show(id)}`);
        return false;
      }
      used.add(id);
      return true;
    }
    function needText(value, where) {
      if (!filled(value)) fail(where, '글이 비어 있음');
    }

    // 기본 정보와 사전
    if (!filled(episode.id) || !ID.test(episode.id)) fail('이야기', `잘못된 ID ${show(episode.id)}`);
    if (!Number.isInteger(episode.rev) || episode.rev < 1) fail('이야기', '개정 번호는 1 이상의 정수여야 함');
    needText(episode.title, '제목');

    if (!Object.keys(speakers).length) fail('화자', '화자가 없음');
    for (const [id, speaker] of Object.entries(speakers)) needText(obj(speaker).name, `화자 ${id}`);

    if (!Object.keys(lines).length) fail('대사', '대사가 없음');
    for (const [id, line] of Object.entries(lines)) {
      if (!ID.test(id)) fail(`대사 ${id}`, 'ID는 소문자·숫자·하이픈이어야 함');
      needText(obj(line).text, `대사 ${id}`);
      if (!has(speakers, obj(line).speaker)) fail(`대사 ${id}`, `없는 화자 ${show(obj(line).speaker)}`);
    }

    if (!Object.keys(items).length) fail('보기 사전', '보기가 없음');
    const labelOwner = new Map();
    for (const [id, item] of Object.entries(items)) {
      const { label, kind } = obj(item);
      if (!ID.test(id)) fail(`보기 ${id}`, 'ID는 소문자·숫자·하이픈이어야 함');
      needText(label, `보기 ${id}`);
      if (!KINDS.includes(kind)) fail(`보기 ${id}`, `잘못된 종류 ${show(kind)}`);
      if (filled(label)) {
        if (labelOwner.has(label)) fail(`보기 ${id}`, `이름표 '${label}'이 ${labelOwner.get(label)}와 겹침`);
        else labelOwner.set(label, id);
      }
    }

    // 공통 장면
    useLine(obj(episode.check).line, '소리 확인');
    needText(obj(episode.check).textNotice, '소리 확인 글 안내');
    useLine(obj(episode.stamp).line, '도장');
    const reactions = obj(episode.reactions);
    for (const key of ['ask', 'retry', 'offer']) useLine(reactions[key], `반응 ${key}`);
    for (const key of ['retryText', 'narrowText']) needText(reactions[key], `반응 ${key}`);

    const finish = obj(episode.finish);
    useLine(finish.line, '결말');
    const positions = arr(finish.positions);
    if (positions.length !== 4) fail('결말', `위치는 4개여야 함(현재 ${positions.length}개)`);
    for (const key of ['id', 'label', 'line']) {
      const values = positions.map((p) => obj(p)[key]);
      if (new Set(values).size !== values.length) fail('결말', `위치의 ${key}가 중복됨`);
    }
    positions.forEach((position, i) => {
      const { id, label, line } = obj(position);
      const where = `결말 위치 ${i + 1}`;
      if (!filled(id)) fail(where, 'ID가 없음');
      needText(label, where);
      useLine(line, where);
    });

    // 단계와 판의 구성
    const steps = arr(episode.steps);
    if (!steps.length) fail('단계', '과제 단계가 없음');
    if (new Set(steps).size !== steps.length) fail('단계', '단계가 중복됨');
    for (const id of ['check', ...steps, 'finish']) {
      if (!filled(id)) fail('단계', `잘못된 단계 ID ${show(id)}`);
      else needText(has(obj(episode.titles), id) ? episode.titles[id] : undefined, `단계 제목 ${id}`);
    }

    const order = arr(episode.variantOrder);
    if (order.length < 2) fail('판', '번갈아 할 판이 2개 이상 있어야 함');
    if (new Set(order).size !== order.length) fail('판', '판 순서가 중복됨');
    for (const id of order) if (!has(variants, id)) fail('판', `없는 판 ${show(id)}`);
    for (const id of Object.keys(variants)) if (!order.includes(id)) fail('판', `순서에 없는 판 '${id}'`);

    for (const [variantId, value] of Object.entries(variants)) {
      const variant = obj(value);
      for (const id of Object.keys(variant)) {
        if (!steps.includes(id)) fail(`${variantId}/${id}`, '단계 순서에 없는 과제');
      }
      const placed = new Set();
      for (const stepId of steps) {
        if (!filled(stepId)) continue;
        if (!has(variant, stepId) || !isObj(variant[stepId])) fail(`${variantId}/${stepId}`, '과제가 없음');
        else checkTask(variant[stepId], `${variantId}/${stepId}`, placed);
      }
      for (const place of ['drawing', 'sticker']) {
        if (!placed.has(place)) fail(variantId, `완성 그림에 필요한 ${place} 결과가 없음`);
      }
    }
    for (const stepId of steps) {
      const kinds = new Set(Object.values(variants).map((v) => obj(obj(v)[stepId]).needsAsk));
      if (kinds.size > 1) fail(`단계 ${show(stepId)}`, '판마다 needsAsk가 다름');
    }

    for (const id of Object.keys(lines)) if (!used.has(id)) fail(`대사 ${id}`, '어디에도 쓰이지 않음');
    return errors;

    function checkTask(task, where, placed) {
      // 보기
      const options = obj(task.options);
      const ids = ROLES.map((role) => options[role]);
      ROLES.forEach((role, i) => {
        if (!has(options, role) || !filled(ids[i])) fail(where, `보기 ${role}가 빠짐`);
        else if (!has(items, ids[i])) fail(where, `보기 ${role}에 없는 소재 ${show(ids[i])}`);
      });
      for (const role of Object.keys(options)) {
        if (!ROLES.includes(role)) fail(where, `알 수 없는 보기 유형 '${role}'`);
      }
      const given = ids.filter(filled);
      if (given.slice(1).includes(given[0]) && ids[0] === given[0]) fail(where, `정답 '${ids[0]}'이 다른 보기와 중복됨`);
      if (new Set(given).size !== given.length) fail(where, '보기 4개가 서로 달라야 함');
      const [answer, same, other] = ids;
      if (has(items, answer) && has(items, same) && obj(items[answer]).kind !== obj(items[same]).kind) {
        fail(where, 'same 보기가 정답과 같은 종류가 아님');
      }
      const labels = ids.map(labelOf);
      const answerLabel = labels[0];
      const said = (text) => mentions(text, labels);

      // 원문
      const source = arr(task.source);
      if (!source.length) fail(`${where} 원문`, '원문이 없음');
      if (new Set(source).size !== source.length) fail(`${where} 원문`, '대사가 중복됨');
      for (const id of source) useLine(id, `${where} 원문`);
      const sourceSaid = said(source.map(textOf).join('\n'));
      if (filled(answerLabel) && !sourceSaid.has(answerLabel)) fail(`${where} 원문`, `정답 '${answerLabel}'이 나오지 않음`);
      if (filled(labelOf(other)) && !sourceSaid.has(labelOf(other))) {
        fail(`${where} 원문`, `other 보기 '${labelOf(other)}'이 나오지 않음`);
      }
      for (const label of [labels[1], labels[3]]) {
        if (filled(label) && sourceSaid.has(label)) fail(`${where} 원문`, `same·extra 보기 '${label}'이 나옴`);
      }

      // 최초 제시
      const intro = arr(task.intro);
      const introLines = intro.map((part) => obj(part).line).filter((id) => id !== undefined);
      if (!introLines.length) fail(`${where} 최초 제시`, '대사가 없음');
      const bells = [];
      intro.forEach((part, i) => {
        const { line, cue } = obj(part);
        if (cue !== undefined && line !== undefined) fail(`${where} 최초 제시`, '대사와 소리를 한 칸에 함께 둠');
        if (cue === undefined) useLine(line, `${where} 최초 제시`);
        else if (cue === 'bell') bells.push(i);
        else fail(`${where} 최초 제시`, `알 수 없는 소리 ${show(cue)}`);
      });
      const textIntro = task.textIntro;
      const rows = arr(textIntro);
      if (textIntro !== undefined && !rows.length) fail(`${where} 글 최초 제시`, '내용이 없음');
      const textBells = [];
      rows.forEach((row, r) => {
        const { speaker, segments } = obj(row);
        if (!has(speakers, speaker)) fail(`${where} 글 최초 제시`, `없는 화자 ${show(speaker)}`);
        if (!arr(segments).length) fail(`${where} 글 최초 제시`, '글 조각이 없음');
        arr(segments).forEach((segment, s) => {
          needText(obj(segment).text, `${where} 글 최초 제시`);
          if (obj(segment).bell) textBells.push([r, s]);
        });
      });

      if (typeof task.needsAsk !== 'boolean') fail(where, 'needsAsk는 true 또는 false여야 함');
      if (task.needsAsk === true) {
        const at = bells[0];
        const between = bells.length === 1 && obj(intro[at - 1]).line !== undefined && obj(intro[at + 1]).line !== undefined;
        if (!between) fail(`${where} 최초 제시`, '종소리는 대사와 대사 사이에 한 번 있어야 함');
        if (textIntro !== undefined) {
          const [r, s] = textBells[0] || [];
          const parts = textBells.length === 1 ? arr(rows[r].segments) : [];
          if (textBells.length !== 1 || s === 0 || s === parts.length - 1) {
            fail(`${where} 글 최초 제시`, '종 표시는 글 조각 사이에 한 번 있어야 함');
          } else if (between) {
            const join = (list) => list.map((p) => String(obj(p).text)).join('').trim();
            const before = intro[at - 1].line;
            const after = intro[at + 1].line;
            if (join(parts.slice(0, s)) !== textOf(before) || join(parts.slice(s + 1)) !== textOf(after)) {
              fail(`${where} 글 최초 제시`, '종 앞뒤 글이 음성 대사와 다름');
            }
            if ([before, after].some((id) => has(lines, id) && obj(lines[id]).speaker !== rows[r].speaker)) {
              fail(`${where} 글 최초 제시`, '종 앞뒤 화자가 음성 대사와 다름');
            }
          }
        }
      } else if (bells.length || textBells.length) {
        fail(`${where} 최초 제시`, '종소리가 있으면 needsAsk가 true여야 함');
      }

      // 원문 일부를 감춘 채 시작하는 단계는 감춘 정답을 먼저 말하면 안 된다.
      const partial = task.needsAsk === true || source.some((id) => !introLines.includes(id));
      if (partial && filled(answerLabel)) {
        if (introLines.some((id) => said(textOf(id)).has(answerLabel))) {
          fail(`${where} 최초 제시`, `정답 '${answerLabel}'이 음성 대사에 드러남`);
        }
        const written = rows.map((row) => arr(obj(row).segments).map((p) => String(obj(p).text)).join(''));
        if (written.some((text) => said(text).has(answerLabel))) {
          fail(`${where} 글 최초 제시`, `정답 '${answerLabel}'이 글에 드러남`);
        }
      }

      // 도움과 반응
      if (useLine(task.easy, `${where} 쉬운 말`) && filled(answerLabel) && said(textOf(task.easy)).has(answerLabel)) {
        fail(`${where} 쉬운 말`, `정답 '${answerLabel}'이 드러남`);
      }
      if (useLine(task.model, `${where} 모범 답`)) {
        const modelSaid = said(textOf(task.model));
        if (filled(answerLabel) && !modelSaid.has(answerLabel)) fail(`${where} 모범 답`, `정답 '${answerLabel}'이 없음`);
        for (const label of labels.slice(1)) {
          if (filled(label) && label !== answerLabel && modelSaid.has(label)) fail(`${where} 모범 답`, `다른 보기 '${label}'이 나옴`);
        }
      }
      useLine(task.ok, `${where} 정답 반응`);

      const focus = obj(task.focus);
      if (!filled(focus.text)) fail(`${where} 초점`, '초점 구절이 없음');
      if (!source.includes(focus.line)) fail(`${where} 초점`, `원문 묶음에 없는 대사 ${show(focus.line)}`);
      else if (filled(focus.text)) {
        const n = count(textOf(focus.line), focus.text);
        if (n !== 1) fail(`${where} 초점`, `'${focus.text}'이 원문에 한 번이 아니라 ${n}번 나옴`);
      }

      if (!isObj(task.phrases)) fail(`${where} 구절`, '구절 정보가 없음');
      for (const [id, parts] of Object.entries(obj(task.phrases))) {
        if (!source.includes(id)) fail(`${where} 구절`, `원문 묶음에 없는 대사 '${id}'`);
        else if (!arr(parts).length || !arr(parts).every(filled)) fail(`${where} 구절`, `'${id}'의 구절이 비어 있음`);
        else if (parts.join(' ') !== textOf(id)) fail(`${where} 구절`, `'${id}'의 구절을 이은 글이 원문과 다름`);
      }

      const results = Object.entries(obj(task.result));
      if (results.length !== 1) fail(`${where} 결과`, '결과는 하나여야 함');
      for (const [place, id] of results) {
        if (!PLACES.includes(place)) fail(`${where} 결과`, `알 수 없는 자리 '${place}'`);
        else placed.add(place);
        if (!has(items, id)) fail(`${where} 결과`, `없는 소재 ${show(id)}`);
        else if (place === 'drawing' && obj(items[id]).kind !== 'drawing') fail(`${where} 결과`, '그림 자리에 그림이 아닌 소재를 둠');
        else if (place === 'sticker' && obj(items[id]).kind !== 'sticker') fail(`${where} 결과`, '스티커 자리에 스티커가 아닌 소재를 둠');
        if ((place === 'desk' || place === 'sticker') && id !== answer) fail(`${where} 결과`, '고른 정답과 다른 소재가 놓임');
      }
    }
  }

  NS.validateEpisode = validateEpisode;
})(globalThis);
