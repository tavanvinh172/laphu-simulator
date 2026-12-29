import fs from 'node:fs';
import path from 'node:path';
import {env} from './env.mjs';
import {areaBox, loadJson, writeJson} from './reconstruction-io.mjs';
import {acquireImages, availableHeadings, makeView, prepareView, worldRay, VIEW_FORMAT} from './reconstruction-imagery.mjs';
import {analyzeView, validateVision, VISION_REVISION} from './reconstruction-vision.mjs';
import {fuseFacades, viewCandidates, wallHit} from './reconstruction-matching.mjs';
import {ATTRIBUTION, LICENCE, SOURCE, buildFurnitureLayer, cellsFor, fetchFeatures, generatedSignalPosts} from './mapillary-features.mjs';
import {SpatialIndex} from '../src/geo.js';

function candidateViews(images, buildings, spacing) {
  const index = new SpatialIndex(buildings);
  const cells = new Set();
  const rows = [];
  for (const image of images) {
    const cell = image.xy.map(v => Math.floor(v / spacing)).join(',');
    if (cells.has(cell)) continue;
    const headings = availableHeadings(image);
    if (!headings.length) continue;
    const views = headings.map(heading => makeView(image, heading)).filter(view => {
      const near = viewCandidates(index, view);
      return [.12, .3, .5, .7, .88].some(u => near.some(building =>
        building.rings[0].slice(1).some((p, i) => wallHit(view, u, .58, building.rings[0][i], p))));
    });
    if (!views.length) continue;
    cells.add(cell);
    rows.push(views);
  }
  // First view in each occupied cell before reading the rest of the panoramas.
  return [0, 1, 2, 3].flatMap(i => rows.flatMap(views => views[i] ? [views[i]] : []));
}

export async function reconstructStreet({settings, frame, radius, raw, footprints, seed = null, scopeRefresh = false}) {
  const dir = path.join(raw, 'reconstruction');
  const token = env('MAPILLARY_TOKEN'), key = env('OPENAI_API_KEY');
  const model = env('RECONSTRUCTION_VISION_MODEL') || 'gpt-4.1-mini';
  const cache = path.join(dir, 'observations.json');
  const previous = loadJson(cache);
  const settingsKey = JSON.stringify([VIEW_FORMAT, VISION_REVISION, areaBox(frame, radius), settings.sampleMetres ?? 16, model]);
  const compatible = previous?.settingsKey === settingsKey;
  const reviewed = loadJson(path.join(dir, 'reviewed-observations.json')) || (seed && loadJson(seed));
  let observations = compatible ? previous.observations : [];
  let coverage = compatible ? previous.coverage : null;
  let images = null;
  const imageCache = loadJson(path.join(dir, 'images-' + areaBox(frame, radius).join('_') + '.json'));
  if (token || imageCache) {
    images = token ? await acquireImages({frame, radius, dir, token, refresh: scopeRefresh}) : imageCache.images;
    const available = candidateViews(images, footprints, settings.sampleMetres ?? 16);
    const old = new Map(observations.map(row => [row.view.id, row]));
    if (scopeRefresh) {
      const poses = new Map(available.map(view => [view.id, view]));
      for (const [id, row] of old) {
        const view = poses.get(id);
        if (!view || JSON.stringify(view) !== JSON.stringify(row.view)) old.delete(id);
      }
    }
    const byId = new Map(images.map(image => [image.id, image]));
    const max = Number(env('RECONSTRUCTION_VISION_BUDGET') || settings.visionViewsPerBuild || 60);
    if (!Number.isInteger(max) || max < 0 || max > 10000) throw Error('Invalid RECONSTRUCTION_VISION_BUDGET');
    const pending = key && token ? available.filter(view => !old.has(view.id)).slice(0, max) : [];
    const checkpoint = () => {
      observations = [...old.values()];
      coverage = {images: images.length, eligibleViews: available.length, analyzedViews: observations.length,
        pendingViews: Math.max(0, available.length - observations.length)};
      writeJson(cache, {settingsKey, coverage, observations});
    };
    checkpoint();
    let complete = 0;
    await Promise.all(Array.from({length: Math.min(3, pending.length)}, async () => {
      while (pending.length) {
        const view = pending.shift();
        const photo = await prepareView(byId.get(view.imageId), view, {dir, token});
        const result = await analyzeView(photo, {dir, key, model});
        if (result) {
          old.set(view.id, {view, ...result});
          checkpoint();
          if (++complete % 10 === 0) console.log('  Vision: ' + complete + ' views completed this run');
        }
      }
    }));
  }
  const rows = new Map(observations.map(row => [row.view.id, row]));
  for (const record of reviewed?.observations || []) {
    if (record.view?.imageId && record.observer && Math.hypot(...record.view.xy) <= radius) {
      rows.set(record.view.id, {...record, facades: validateVision(record)});
    }
  }
  const used = [...rows.values()];
  const fused = fuseFacades(footprints, used);
  writeJson(path.join(dir, 'matching.json'), {
    views: used.map(({view, observer}) => ({...view, observer})), matches: fused.matches,
    detections: fused.detections, rejected: fused.rejected
  });
  return {...fused, coverage, analyzedViews: used.length, reviewedViews: reviewed?.observations?.length || 0,
    status: observations.length ? 'vision-observations' : used.length ? 'reviewed-observations' : images ? 'imagery-only' : 'estimated-only'};
}

export async function reconstructFurniture({frame, radius, raw, city, mobility, refresh, out}) {
  const dir = path.join(raw, 'reconstruction');
  const token = env('MAPILLARY_TOKEN');
  const bbox = areaBox(frame, radius + 50);
  const cache = path.join(dir, 'cached-features.json');
  const full = loadJson(cache);
  const cached = JSON.stringify(full?.bbox) === JSON.stringify(bbox) ? full : null;
  const localSample = loadJson(path.join(dir, 'reviewed-features.json'));
  if (!token && !cached && !localSample) return loadJson(path.join(out, 'furniture.json'));
  const cells = cellsFor(bbox).filter(([w, s, e, n]) => {
    const [a, b] = frame.local(w, n), [c, d] = frame.local(e, s);
    return Math.hypot(Math.max(a, Math.min(0, c)), Math.max(b, Math.min(0, d))) <= radius + 50;
  });
  let fetched = cached || localSample;
  if (token && (!cached || refresh)) {
    const result = await fetchFeatures(cells, {token, dir: path.join(dir, 'features'), refresh});
    fetched = {features: result.features, coverage: 'city-scope', bbox, fetchedAt: new Date().toISOString()};
    writeJson(cache, fetched);
  }
  const existing = [...generatedSignalPosts(mobility, city), ...city.trees.map(t => ({kind: 'tree', x: t.p[0], z: t.p[1]}))];
  const layer = buildFurnitureLayer(fetched.features, {local: frame.local, city, mobility, existing, radius});
  const payload = {
    source: SOURCE, licence: LICENCE, attribution: ATTRIBUTION,
    coverage: fetched.coverage === 'city-scope' ? 'city-scope' : 'review-sample',
    note: 'Mapillary positions are triangulated from imagery. Moved objects preserve the original projected position.',
    ...layer
  };
  writeJson(path.join(out, 'furniture.json'), payload);
  console.log('  Mapillary map features: ' + layer.items.length + ' objects placed (' + payload.coverage + ')');
  return payload;
}
