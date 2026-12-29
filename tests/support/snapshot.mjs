// 이야기 개정별 승인 기준본과 앱 버전 일치 검사.
// 새 개정의 기준본 등록(이미 있으면 거부): node tests/support/snapshot.mjs --approve <이야기 ID>
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { ROOT, loadApp } from './load.mjs';

export const SNAPSHOT_DIR = path.join(ROOT, 'tests/snapshots');

/** 키는 정렬하고 배열 순서는 보존한다. */
export function normalize(value) {
  if (Array.isArray(value)) return value.map(normalize);
  if (value === null || typeof value !== 'object') return value;
  // 숫자처럼 생긴 키가 있어도 같은 내용이면 항상 같은 순서가 된다.
  return Object.fromEntries(Object.keys(value).sort().map((key) => [key, normalize(value[key])]));
}

export const serialize = (episode) => `${JSON.stringify(normalize(episode), null, 2)}\n`;
export const snapshotName = (id, rev) => `${id}.r${rev}.json`;

/** 두 값에서 달라진 위치 목록. */
export function diff(expected, actual, at = '') {
  if (Object.is(expected, actual)) return [];
  const nested = (v) => v !== null && typeof v === 'object';
  if (!nested(expected) || !nested(actual) || Array.isArray(expected) !== Array.isArray(actual)) {
    return [`${at || '(전체)'}: ${JSON.stringify(expected)} → ${JSON.stringify(actual)}`];
  }
  const keys = new Set([...Object.keys(expected), ...Object.keys(actual)]);
  return [...keys].flatMap((key) => diff(expected[key], actual[key], at ? `${at}.${key}` : key));
}

/** 현재 개정이 기준본과 같고 앞선 개정의 기준본도 남아 있는지 본다. 파일을 만들지 않는다. */
export function checkSnapshot(episode, dir = SNAPSHOT_DIR) {
  const errors = [];
  for (let rev = 1; rev <= episode.rev; rev += 1) {
    const name = snapshotName(episode.id, rev);
    const file = path.join(dir, name);
    if (!existsSync(file)) {
      errors.push(`${name}: 승인 기준본이 없음`);
      continue;
    }
    let saved;
    try {
      saved = JSON.parse(readFileSync(file, 'utf8'));
    } catch {
      errors.push(`${name}: 기준본을 읽을 수 없음`);
      continue;
    }
    if (saved?.id !== episode.id || saved?.rev !== rev) errors.push(`${name}: 기준본 안의 ID·개정이 파일명과 다름`);
    // undefined 등은 JSON과 같은 규칙으로 비교한다.
    if (rev === episode.rev) {
      errors.push(...diff(saved, JSON.parse(serialize(episode))).map((d) => `${name}: 내용이 다름 ${d}`));
    }
  }
  return errors;
}

/** 변경 이력에서 맨 위 버전 제목. 첫 2단계 제목이 버전이 아니면 null. */
export function latestChangelogVersion(changelog) {
  const heading = String(changelog).match(/^##\s+(.+)$/m)?.[1] ?? '';
  return heading.match(/^\[?v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\]?(?=\s|$)/)?.[1] ?? null;
}

/**
 * 버전이 어긋난 곳의 목록. 빈 배열이면 모두 같다.
 * changelog는 CHANGELOG.md 전체 글, guardianText는 보호자 화면의 버전 표시 글이다.
 */
export function checkVersions({ changelog, appVersion, recordVersion, guardianText }) {
  if (typeof appVersion !== 'string' || !appVersion) return ['앱 버전 정의가 없음'];
  const shown = [...new Set(String(guardianText ?? '').match(/\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/g) ?? [])];
  const found = {
    '변경 이력': latestChangelogVersion(changelog),
    기록: recordVersion,
    '보호자 화면': shown.length ? shown.join(', ') : null
  };
  return Object.entries(found)
    .filter(([, version]) => version !== appVersion)
    .map(([where, version]) => `${where}: ${version ?? '버전 없음'} (앱 정의 ${appVersion})`);
}

/** 새 기준본만 쓴다. 이미 있으면 EEXIST로 실패한다. */
export function approveSnapshot(episode, dir = SNAPSHOT_DIR) {
  const file = path.join(dir, snapshotName(episode.id, episode.rev));
  writeFileSync(file, serialize(episode), { flag: 'wx' });
  return file;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [flag, id] = process.argv.slice(2);
  if (flag !== '--approve' || !/^[a-z0-9-]+$/.test(id ?? '')) {
    console.error('사용법: node tests/support/snapshot.mjs --approve <이야기 ID>');
    process.exitCode = 1;
  } else {
    try {
      const NS = loadApp(['js/content/validate.js', `js/content/${id}.js`]);
      const episode = NS.episodes[id];
      const errors = NS.validateEpisode(episode);
      if (errors.length) throw new Error(`이야기 검사 실패\n${errors.join('\n')}`);
      console.log(`기준본 등록: ${approveSnapshot(episode)}`);
    } catch (error) {
      console.error(error.code === 'EEXIST' ? '이미 승인된 기준본은 덮어쓰지 않는다. 새 개정 번호를 쓴다.' : error.message);
      process.exitCode = 1;
    }
  }
}
