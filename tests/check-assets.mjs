// 정식 소재 59개 검사. 실행: node tests/check-assets.mjs
import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ROOT, loadApp } from './support/load.mjs';

// docs/ASSETS.md와 docs/SCRIPT.md의 고정 목록. 이야기 데이터에서 만들지 않고 따로 대조한다.
export const VOICE_IDS = [
  'check', 'stamp', 'ask', 'retry', 'offer', 'lost', 'place',
  'top-left', 'top-right', 'bottom-left', 'bottom-right',
  ...['a', 'b'].flatMap((p) => [
    'plan', 'prepare', 'prepare-easy', 'prepare-model', 'prepare-ok',
    'recall', 'recall-easy', 'recall-model', 'recall-ok',
    'gap', 'full', 'repair-easy', 'repair-model', 'repair-ok'
  ].map((id) => `${p}-${id}`)),
  'gap-end'
];
const group = (kind, dir, ids, format, spec = {}) =>
  ids.map((id) => ({ kind, path: `assets/${dir}/${id}.${format}`, format, ...spec }));

export const ASSETS = [
  ...group('음성', 'audio/ko/art-class/r1', VOICE_IDS, 'm4a'),
  ...group('음악', 'audio/music', ['art-room'], 'm4a'),
  ...group('효과', 'audio/sfx', ['stamp', 'bell', 'stick'], 'm4a'),
  ...group('그림', 'img/cast', ['teacher', 'teacher-hand', 'mong', 'mong-paw'], 'png', { width: 768, height: 768 }),
  ...group('그림', 'img/items', ['pencils', 'brush', 'rainbow', 'sun', 'star', 'heart', 'flower', 'paw'], 'png', { width: 384, height: 384 }),
  ...group('그림', 'img/theme', ['forest', 'cloud', 'space'], 'webp', { width: 1600, height: 1200 })
];
export const EXPECTED_COUNTS = { 음성: 40, 음악: 1, 효과: 3, 그림: 15 };

/** MP4 상자 목록. 길이가 파일을 벗어나면 null. */
function boxes(buf, start = 0, end = buf.length) {
  const list = [];
  let at = start;
  while (at < end) {
    if (at + 8 > end) return null;
    let size = buf.readUInt32BE(at);
    let head = 8;
    if (size === 1) {
      if (at + 16 > end) return null;
      size = Number(buf.readBigUInt64BE(at + 8));
      head = 16;
    } else if (size === 0) size = end - at;
    if (size < head || at + size > end) return null;
    list.push({ type: buf.toString('latin1', at + 4, at + 8), start: at + head, end: at + size });
    at += size;
  }
  return list;
}

/** mp4a 항목의 esds에서 코덱 번호(objectTypeIndication)를 읽는다. */
function codecOf(buf, entry) {
  const mark = buf.subarray(entry.start, entry.end).indexOf('esds', 0, 'latin1');
  if (mark < 0) return null;
  let at = entry.start + mark + 8;
  const descriptor = (tag) => {
    if (buf[at++] !== tag) return false;
    while (at < entry.end && buf[at] & 0x80) at += 1;
    at += 1;
    return at < entry.end;
  };
  if (!descriptor(0x03)) return null;
  const flags = buf[at + 2];
  at += 3;
  if (flags & 0x80) at += 2;
  if (flags & 0x40) at += 1 + buf[at];
  if (flags & 0x20) at += 2;
  return descriptor(0x04) ? buf[at] : null;
}

export function inspectM4a(buf) {
  if (buf.length < 12 || buf.toString('latin1', 4, 8) !== 'ftyp') return ['M4A 서명(ftyp)이 아님'];
  const top = boxes(buf);
  if (!top) return ['M4A 구조가 잘렸거나 손상됨'];
  const problems = [];
  if (!top.some((b) => b.type === 'mdat' && b.end > b.start)) problems.push('오디오 데이터(mdat)가 없음');
  const find = (parents, type) => parents.flatMap((p) => (boxes(buf, p.start, p.end) ?? []).filter((b) => b.type === type));
  const tracks = find(top.filter((b) => b.type === 'moov'), 'trak');
  const tables = ['mdia', 'minf', 'stbl', 'stsd'].reduce(find, tracks);
  const entries = tables.flatMap((b) => boxes(buf, Math.min(b.start + 8, b.end), b.end) ?? []);
  const aac = entries.some((e) => e.type === 'mp4a' && [0x40, 0x67].includes(codecOf(buf, e)));
  if (!aac) problems.push('AAC(mp4a) 트랙이 없음');
  return problems;
}

function checkSize(actual, { width, height }) {
  return actual.width === width && actual.height === height
    ? []
    : [`크기 ${actual.width}×${actual.height} (기준 ${width}×${height})`];
}

export function inspectPng(buf, spec) {
  if (buf.length < 33 || buf.toString('latin1', 0, 8) !== '\x89PNG\r\n\x1a\n' || buf.toString('latin1', 12, 16) !== 'IHDR') {
    return ['PNG 서명이 아님'];
  }
  const seen = new Set();
  let at = 8;
  while (at + 12 <= buf.length && !seen.has('IEND')) {
    const next = at + 12 + buf.readUInt32BE(at);
    if (next > buf.length) break;
    seen.add(buf.toString('latin1', at + 4, at + 8));
    at = next;
  }
  const problems = checkSize({ width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }, spec);
  if (!seen.has('IDAT') || !seen.has('IEND')) problems.push('PNG 구조가 잘렸거나 손상됨');
  if (![4, 6].includes(buf[25]) && !seen.has('tRNS')) problems.push('투명(알파) 정보가 없음');
  return problems;
}

export function inspectWebp(buf, spec) {
  if (buf.length < 30 || buf.toString('latin1', 0, 4) !== 'RIFF' || buf.toString('latin1', 8, 12) !== 'WEBP') {
    return ['WebP 서명이 아님'];
  }
  const type = buf.toString('latin1', 12, 16);
  let width;
  let height;
  let alpha = false;
  if (type === 'VP8X') {
    alpha = Boolean(buf[20] & 0x10);
    width = 1 + buf.readUIntLE(24, 3);
    height = 1 + buf.readUIntLE(27, 3);
  } else if (type === 'VP8L' && buf[20] === 0x2f) {
    const bits = buf.readUInt32LE(21);
    width = 1 + (bits & 0x3fff);
    height = 1 + ((bits >>> 14) & 0x3fff);
    alpha = Boolean((bits >>> 28) & 1);
  } else if (type === 'VP8 ' && buf.toString('latin1', 23, 26) === '\x9d\x01\x2a') {
    width = buf.readUInt16LE(26) & 0x3fff;
    height = buf.readUInt16LE(28) & 0x3fff;
  } else return ['WebP 그림 데이터를 읽을 수 없음'];
  const problems = checkSize({ width, height }, spec);
  if (buf.readUInt32LE(4) + 8 > buf.length) problems.push('WebP 구조가 잘렸거나 손상됨');
  if (alpha) problems.push('불투명해야 하는데 투명 정보가 있음');
  return problems;
}

const INSPECT = { m4a: inspectM4a, png: inspectPng, webp: inspectWebp };

/** 디렉터리 목록의 실제 이름과 비교한다. macOS처럼 대소문자를 무시하는 디스크에서도 잡는다. */
function locate(root, relative) {
  let dir = root;
  for (const part of relative.split('/')) {
    let names;
    try {
      names = readdirSync(dir);
    } catch {
      return '누락';
    }
    if (!names.includes(part)) {
      const near = names.find((name) => name.toLowerCase() === part.toLowerCase());
      if (near) return `대소문자 불일치(실제 이름 ${near})`;
      const stem = path.parse(part).name;
      const other = path.extname(part) && names.find((name) => path.parse(name).name === stem);
      return other ? `누락(확장자가 다른 ${other} 있음)` : '누락';
    }
    dir = path.join(dir, part);
  }
  return null;
}

export function inspectAsset(root, asset) {
  const missing = locate(root, asset.path);
  if (missing) return [missing];
  try {
    const file = path.join(root, asset.path);
    if (!statSync(file).isFile()) return ['파일이 아님'];
    const buf = readFileSync(file);
    return buf.length ? INSPECT[asset.format](buf, asset) : ['빈 파일'];
  } catch (error) {
    return [`읽을 수 없거나 손상됨(${error.code ?? error.message})`];
  }
}

/** 고정 목록과 이야기 데이터의 대사 ID·보기 ID·경로 개정을 대조한다. */
export function compareEpisode(episode) {
  const problems = [];
  const compare = (what, expected, actual) => {
    for (const id of expected) if (!actual.includes(id)) problems.push(`이야기 데이터에 없는 ${what}: ${id}`);
    for (const id of actual) if (!expected.includes(id)) problems.push(`소재 목록에 없는 ${what}: ${id}`);
  };
  compare('대사', VOICE_IDS, Object.keys(episode?.lines ?? {}));
  const itemIds = ASSETS.filter((a) => a.path.startsWith('assets/img/items/')).map((a) => path.parse(a.path).name);
  compare('보기', itemIds.filter((id) => id !== 'paw'), Object.keys(episode?.items ?? {}));
  if (episode?.id !== 'art-class' || episode?.rev !== 1) {
    problems.push(`소재 목록은 art-class r1 기준(이야기 데이터 ${episode?.id} r${episode?.rev})`);
  }
  return problems;
}

/** 반환: { ok, issues: [{ path, problem }], mapping: string[], counts: { 종류: { ok, total } } } */
export function checkAssets(root = ROOT, episode = loadApp(['js/content/art-class.js']).episodes['art-class']) {
  const mapping = compareEpisode(episode);
  const issues = [];
  const counts = {};
  for (const asset of ASSETS) {
    const problems = inspectAsset(root, asset);
    const tally = (counts[asset.kind] ??= { ok: 0, total: 0 });
    tally.total += 1;
    if (problems.length) issues.push(...problems.map((problem) => ({ path: asset.path, problem })));
    else tally.ok += 1;
  }
  return { ok: !issues.length && !mapping.length, issues, mapping, counts };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { ok, issues, mapping, counts } = checkAssets();
  for (const { path: file, problem } of issues) console.log(`✗ ${file} — ${problem}`);
  for (const problem of mapping) console.log(`✗ ${problem}`);
  const passed = Object.values(counts).reduce((sum, c) => sum + c.ok, 0);
  console.log(`정식 소재 ${passed}/${ASSETS.length} 통과 · ${Object.entries(counts).map(([k, c]) => `${k} ${c.ok}/${c.total}`).join(' · ')}`);
  console.log('별도 확인(이 검사로 통과 처리하지 않음): 브라우저 실제 재생, 발음·음량·길이·채널, 종소리 간격, 음악 이음새, 그림 식별성과 실제 투명 여백');
  process.exitCode = ok ? 0 : 1;
}
