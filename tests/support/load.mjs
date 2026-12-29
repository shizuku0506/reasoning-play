// 앱과 같은 일반 스크립트를 index.html의 순서대로 읽어 새 AnimalSchool 객체를 만든다.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

export function scriptOrder() {
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  return [...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map((m) => m[1]);
}

/** files를 생략하면 index.html에서 main.js를 뺀 전체를 읽는다. */
export function loadApp(files = scriptOrder().filter((f) => f !== 'js/main.js')) {
  const previous = globalThis.AnimalSchool;
  globalThis.AnimalSchool = {};
  try {
    for (const file of files) {
      vm.runInThisContext(readFileSync(path.join(ROOT, file), 'utf8'), { filename: path.join(ROOT, file) });
    }
    return globalThis.AnimalSchool;
  } finally {
    if (previous === undefined) delete globalThis.AnimalSchool;
    else globalThis.AnimalSchool = previous;
  }
}
