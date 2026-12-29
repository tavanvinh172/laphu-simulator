import fs from 'node:fs';
import path from 'node:path';
import {Vector3, Matrix4} from 'three';
import {areaBox, atomicWrite, loadJson, request, run, writeJson} from './reconstruction-io.mjs';

const HOST = 'https://graph.mapillary.com';
const FIELDS = 'id,width,height,creator,camera_type,camera_parameters,geometry,computed_geometry,compass_angle,computed_compass_angle,computed_rotation,captured_at,thumb_2048_url,sequence,exif_orientation';
const rad = Math.PI / 180;
export const VIEW_FORMAT = 1;
// Reproject to a rectilinear, level camera. This exact projection is shared by Vision, matching and QA.
export const VIEW_SIZE = {width: 896, height: 672, hfov: 86};

export async function mapillary(endpoint, query, token) {
  const url = new URL(endpoint, HOST);
  if (url.origin !== HOST) throw Error('Unexpected Mapillary pagination origin');
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  url.searchParams.set('access_token', token);
  return (await request(url, 'Mapillary ' + url.pathname)).json();
}

export function imageRecord(raw, frame) {
  const position = raw.computed_geometry?.coordinates || raw.geometry?.coordinates;
  if (!/^\d+$/.test(String(raw.id)) || !position?.slice(0, 2).every(Number.isFinite) || position.length < 2) return null;
  const captured = new Date(raw.captured_at);
  if (!raw.captured_at || !Number.isFinite(captured.valueOf())) return null;
  const rotation = raw.computed_rotation;
  const heading = raw.computed_compass_angle ?? raw.compass_angle ?? null;
  return {
    id: String(raw.id), position: position.slice(0, 2), xy: frame.local(...position), heading,
    positionSource: raw.computed_geometry ? 'mapillary-sfm' : 'mapillary-gps',
    headingSource: raw.computed_compass_angle != null ? 'mapillary-sfm' : raw.compass_angle != null ? 'mapillary-exif' : null,
    rotation: rotation?.length === 3 && rotation.every(Number.isFinite) ? rotation : null,
    captured: captured.toISOString(), sequence: raw.sequence ?? null, author: raw.creator?.username ?? null,
    camera: raw.camera_type, parameters: raw.camera_parameters || [], orientation: raw.exif_orientation ?? 1,
    width: raw.width, height: raw.height
  };
}

export async function acquireImages({frame, radius, dir, token, refresh = false, bbox, ids = []}) {
  const extent = bbox || areaBox(frame, radius);
  const file = path.join(dir, 'images-' + (ids.length ? 'selected' : extent.join('_')) + '.json');
  const cached = loadJson(file);
  if (!ids.length && cached && !refresh) return cached.images;
  const raw = new Map();
  if (ids.length) {
    for (const id of ids) {
      if (!/^\d+$/.test(id)) throw Error('Invalid Mapillary image ID');
      raw.set(id, await mapillary('/' + id, {fields: FIELDS}, token));
    }
  } else {
    const queue = [];
    const [w, s, e, n] = extent;
    const size = .004;
    for (let x = w; x < e; x += size) for (let y = s; y < n; y += size) {
      queue.push([x, y, Math.min(e, x + size), Math.min(n, y + size)].map(v => v.toFixed(6)));
    }
    await Promise.all(Array.from({length: 4}, async () => {
      while (queue.length) {
        const cell = queue.shift().join(',');
        const cellFile = path.join(dir, 'image-cells', cell.replaceAll(',', '_') + '.json');
        let records = !refresh && loadJson(cellFile)?.images;
        if (!records) {
          records = [];
          let endpoint = '/images';
          let query = {bbox: cell, fields: FIELDS, limit: '500'};
          const pages = new Set();
          while (endpoint) {
            if (pages.has(endpoint)) throw Error('Repeated Mapillary cursor for ' + cell);
            pages.add(endpoint);
            const result = await mapillary(endpoint, query, token);
            if (!Array.isArray(result.data)) throw Error('Invalid Mapillary image collection');
            records.push(...result.data.map(({thumb_2048_url, ...record}) => record));
            endpoint = result.paging?.next;
            query = {};
          }
          writeJson(cellFile, {images: records});
        }
        for (const record of records) raw.set(String(record.id), record);
      }
    }));
  }
  const images = [...raw.values()].map(record => imageRecord(record, frame))
    .filter(image => image && Math.hypot(...image.xy) <= radius)
    .sort((a, b) => b.captured.localeCompare(a.captured) || a.id.localeCompare(b.id));
  writeJson(file, {bbox: extent, fetchedAt: new Date().toISOString(), images});
  return images;
}

export function cameraMatrix(image) {
  if (image.rotation) {
    const axis = new Vector3(...image.rotation);
    const angle = axis.length();
    return angle ? new Matrix4().makeRotationAxis(axis.normalize(), angle) : new Matrix4();
  }
  if (!Number.isFinite(image.heading)) return null;
  const h = image.heading * rad;
  // ENU world to local OpenSfM axes (right, down, forward). Fallback assumes a level camera.
  return new Matrix4().set(Math.cos(h), -Math.sin(h), 0, 0, 0, 0, -1, 0,
    Math.sin(h), Math.cos(h), 0, 0, 0, 0, 0, 1);
}

function usable(image) {
  return ['spherical', 'perspective', 'fisheye'].includes(image.camera) &&
    (image.camera === 'spherical' || image.parameters[0] > 0) &&
    image.orientation === 1 && !!cameraMatrix(image);
}

export function makeView(image, heading, overrides = {}) {
  return {...image, ...VIEW_SIZE, ...overrides, id: image.id + '-' + Math.round(heading), imageId: image.id,
    originalWidth: image.width, originalHeight: image.height,
    heading: (heading + 360) % 360, pose: image.rotation ? 'mapillary-sfm' : 'level-estimate',
    eyeHeight: overrides.eyeHeight ?? 2.3};
}

export function availableHeadings(image) {
  if (!usable(image)) return [];
  if (image.camera === 'spherical') return [0, 90, 180, 270];
  const axis = new Vector3(0, 0, 1).applyMatrix4(cameraMatrix(image).invert());
  return [Math.round((Math.atan2(axis.x, axis.y) / rad + 360) % 360)];
}

export function worldRay(view, u, v) {
  const h = view.heading * rad, scale = 2 * Math.tan(view.hfov * rad / 2);
  const right = (u - .5) * scale, up = (.5 - v) * scale * view.height / view.width;
  return [Math.sin(h) + right * Math.cos(h), up, -Math.cos(h) + right * Math.sin(h)];
}

export function imagePoint(image, local) {
  const {x, y, z} = local;
  if (image.camera === 'spherical') {
    return [.5 + Math.atan2(x, z) / (2 * Math.PI), .5 + Math.atan2(y, Math.hypot(x, z)) / Math.PI];
  }
  if (z <= 0) return null;
  const rho = Math.hypot(x, y), r = image.camera === 'fisheye' ? Math.atan2(rho, z) : rho / z;
  const [f, k1 = 0, k2 = 0] = image.parameters;
  const factor = rho ? f * r * (1 + k1 * r ** 2 + k2 * r ** 4) / rho : 0;
  const max = Math.max(image.width, image.height);
  return [.5 + x * factor * max / image.width, .5 + y * factor * max / image.height];
}

export async function prepareView(image, view, {dir, token, refresh = false}) {
  const file = path.join(dir, 'views', 'v' + VIEW_FORMAT, view.id + '.jpg');
  if (!refresh && fs.existsSync(file)) return file;
  const thumb = path.join(dir, 'thumbnails', image.id + '.jpg');
  if (refresh || !fs.existsSync(thumb)) {
    if (!token) throw Error('No cached thumbnail for Mapillary ' + image.id);
    const record = await mapillary('/' + image.id, {fields: 'thumb_2048_url'}, token);
    const url = new URL(record.thumb_2048_url);
    if (url.protocol !== 'https:') throw Error('Invalid Mapillary thumbnail URL');
    atomicWrite(thumb, Buffer.from(await (await request(url, 'Mapillary thumbnail ' + image.id)).arrayBuffer()));
  }
  const ffmpeg = process.env.FFMPEG || 'ffmpeg';
  const w = 1600, h = Math.round(w * image.height / image.width);
  if (!Number.isInteger(h) || h < 150 || h > 3200) throw Error('Unsupported Mapillary image dimensions');
  const {stdout: pixels} = await run(ffmpeg, ['-v', 'error', '-noautorotate', '-i', thumb, '-vf', 'scale=' + w + ':' + h,
    '-frames:v', '1', '-threads', '1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'],
  {encoding: 'buffer', maxBuffer: w * h * 3 + 4096});
  if (pixels.length !== w * h * 3) throw Error('Unexpected decoded Mapillary image size');
  const out = Buffer.alloc(view.width * view.height * 3);
  const local = new Vector3(), matrix = cameraMatrix(image);
  for (let y = 0; y < view.height; y++) for (let x = 0; x < view.width; x++) {
    const [east, up, south] = worldRay(view, (x + .5) / view.width, (y + .5) / view.height);
    local.set(east, -south, up).applyMatrix4(matrix);
    const uv = imagePoint(image, local);
    if (!uv || uv[1] < 0 || uv[1] >= 1 || (image.camera !== 'spherical' && (uv[0] < 0 || uv[0] >= 1))) continue;
    const src = (Math.floor(uv[1] * h) * w + (Math.floor(uv[0] * w) + w) % w) * 3;
    const dst = (y * view.width + x) * 3;
    out[dst] = pixels[src]; out[dst + 1] = pixels[src + 1]; out[dst + 2] = pixels[src + 2];
  }
  // BMP gives ffmpeg a portable file input, including on Windows where execFile has no stdin option.
  const bmp = file + '.bmp';
  const stride = Math.ceil(view.width * 3 / 4) * 4, imageBytes = stride * view.height;
  const data = Buffer.alloc(54 + imageBytes);
  data.write('BM'); data.writeUInt32LE(data.length, 2); data.writeUInt32LE(54, 10); data.writeUInt32LE(40, 14);
  data.writeInt32LE(view.width, 18); data.writeInt32LE(-view.height, 22); data.writeUInt16LE(1, 26); data.writeUInt16LE(24, 28);
  for (let y = 0; y < view.height; y++) for (let x = 0; x < view.width; x++) {
    const src = (y * view.width + x) * 3, dst = 54 + y * stride + x * 3;
    data[dst] = out[src + 2]; data[dst + 1] = out[src + 1]; data[dst + 2] = out[src];
  }
  atomicWrite(bmp, data);
  try {
    const {stdout} = await run(ffmpeg, ['-v', 'error', '-i', bmp, '-frames:v', '1', '-threads', '1',
      '-q:v', '3', '-f', 'mjpeg', 'pipe:1'], {encoding: 'buffer', maxBuffer: 3 * 1024 * 1024});
    atomicWrite(file, stdout);
  } finally {
    fs.rmSync(bmp, {force: true});
  }
  return file;
}
