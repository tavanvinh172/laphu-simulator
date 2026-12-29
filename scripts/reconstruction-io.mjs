import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';

export const run = promisify(execFile);
export const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
export const loadJson = file => fs.existsSync(file) ? readJson(file) : null;

export function atomicWrite(file, data) {
  fs.mkdirSync(path.dirname(file), {recursive: true});
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, data);
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, {force: true});
  }
}

export const writeJson = (file, data) => atomicWrite(file, JSON.stringify(data));

export function areaBox(frame, radius) {
  const points = [-radius, radius].flatMap(x => [-radius, radius].map(z => frame.lonLat(x, z)));
  const [xs, ys] = [0, 1].map(i => points.map(p => p[i]));
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
    .map((value, i) => (i < 2 ? Math.floor(value * 1e6) : Math.ceil(value * 1e6)) / 1e6);
}

export async function request(url, label, options = {}, retries = 3) {
  for (let i = 0;; i++) {
    const response = await fetch(url, {...options, redirect: 'error', signal: AbortSignal.timeout(45000)})
      .catch(() => null);
    if (response?.ok) return response;
    const status = response?.status;
    if (i === retries || (status && ![408, 429].includes(status) && status < 500)) {
      throw Error(label + ': ' + (status ? 'HTTP ' + status : 'network timeout or connection failure'));
    }
    const retryAfter = Number(response?.headers.get('retry-after'));
    await new Promise(resolve => setTimeout(resolve, Math.min(15000, retryAfter * 1000 || 750 * 2 ** i)));
  }
}
