import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {env} from './env.mjs';
import {areaBox, loadJson, readJson, request, run, writeJson} from './reconstruction-io.mjs';

function contains(have, want, tolerance = 0) {
  return have?.length === 4 && [0, 1, 2, 3].every(i =>
    i < 2 ? have[i] <= want[i] + tolerance : have[i] >= want[i] - tolerance);
}

export async function acquireOverture({config, frame, radius, raw, refresh = false, offline = false}) {
  const settings = typeof config === 'string' ? {file: config} : config;
  const file = path.join(raw, settings.file || 'overture-buildings.geojson');
  const bbox = areaBox(frame, radius);
  const sidecar = file + '.source.json';
  const state = loadJson(file + '.state');
  const legacyBounds = state?.bbox && ['xmin', 'ymin', 'xmax', 'ymax'].map(key => state.bbox[key]);
  const collection = loadJson(file);
  const cached = collection?.overture || loadJson(sidecar) || (state?.last_release && {bbox: legacyBounds, release: state.last_release});
  const useCache = collection?.type === 'FeatureCollection' && contains(cached?.bbox, bbox, offline ? .0001 : 0)
    && (!settings.release || cached.release === settings.release);
  if (useCache && (!refresh || offline)) return {collection, release: cached.release};
  if (offline) throw Error('Overture cache is missing for this city area. Run city:build online first.');

  const catalog = settings.release ? null : await (await request('https://stac.overturemaps.org/catalog.json', 'Overture catalog')).json();
  const release = settings.release || catalog?.latest;
  if (!/^\d{4}-\d{2}-\d{2}\.\d+$/.test(release || '')) throw Error('Invalid Overture release');
  if (useCache && cached.release === release) return {collection, release};
  const temp = file + '.' + randomUUID() + '.geojson';
  const python = env('OVERTURE_PYTHON') || 'python';
  try {
    await run(python, ['-m', 'overturemaps', 'download', '--bbox=' + bbox.join(','), '--type=building',
      '-f', 'geojson', '--release=' + release, '--connect_timeout=15', '--request_timeout=60', '-o', temp],
      {timeout: 600000, maxBuffer: 1024 * 1024}).catch(error => {
      throw Error('Overture download failed. Install overturemaps (see cities/laphu/README.md). ' +
        String(error.stderr || error.message).trim().slice(-600));
    });
    const downloaded = readJson(temp);
    if (downloaded.type !== 'FeatureCollection' || !Array.isArray(downloaded.features)) throw Error('Invalid Overture GeoJSON');
    downloaded.overture = {bbox, release, fetchedAt: new Date().toISOString()};
    writeJson(file, downloaded);
    return {collection: downloaded, release};
  } finally {
    fs.rmSync(temp, {force: true});
    fs.rmSync(temp + '.state', {force: true});
  }
}
