import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium} from '@playwright/test';
import {env} from './env.mjs';
import {readJson, writeJson} from './reconstruction-io.mjs';
import {mapillary, prepareView, VIEW_FORMAT} from './reconstruction-imagery.mjs';

const [id, ...args] = process.argv.slice(2);
if (!/^[a-z0-9-]+$/.test(id || '')) throw Error('Usage: npm run city:compare -- <id> [--only=view1,view2] [--limit=6]');
const option = (name, fallback) => args.find(a => a.startsWith('--' + name + '='))?.slice(name.length + 3) || fallback;
const dir = path.join('data/raw/cities', id, 'reconstruction');
const out = option('out', path.join('test-results', id + '-reconstruction'));
const base = process.env.GAME_URL || 'http://127.0.0.1:5173';
const quality = option('quality', 'default');
const wanted = option('only', '').split(',').filter(Boolean);
const limit = Number(option('limit', '6'));
const {views, matches} = readJson(path.join(dir, 'matching.json'));
const ranked = views.toSorted((a, b) =>
  matches.filter(m => m.view === b.id).length - matches.filter(m => m.view === a.id).length);
const samples = (wanted.length ? wanted.map(key => {
  const view = views.find(v => v.id === key);
  if (!view) throw Error('Unknown comparison view ' + key);
  return view;
}) : ranked).slice(0, limit);
if (!samples.length) throw Error('No photo observations available. Build this city with Mapillary imagery first.');
fs.mkdirSync(out, {recursive: true});

const argsGPU = ['--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'];
const browser = await chromium.launch({channel: process.env.PW_CHANNEL || undefined, headless: true, args: argsGPU});
const errors = [], shots = [];
const frame = {width: samples[0].width, height: samples[0].height};
const page = await browser.newPage({viewport: frame, deviceScaleFactor: 1});
page.on('pageerror', e => errors.push(e.message));
page.on('response', r => {
  if (r.status() >= 400 && new URL(r.url()).pathname.includes('/cities/' + id + '/')) {
    errors.push('HTTP ' + r.status() + ' ' + new URL(r.url()).pathname);
  }
});

try {
  const url = new URL('/', base);
  url.searchParams.set('city', id);
  url.searchParams.set('village', '1');
  if (quality !== 'default') url.searchParams.set('quality', quality);
  await page.goto(url.href);
  await page.waitForFunction(() => window.openCityDrive?.getState().ready || window.helsinkiBootError, null, {timeout: 240000});
  const startup = await page.evaluate(() => window.helsinkiBootError || window.openCityDrive.getState());
  assert.ok(!startup.housePoc, 'Expected the whole city, not the isolated house');
  const boot = startup.reconstruction;
  assert.equal(boot?.schemaVersion, 1, JSON.stringify(startup));
  await page.addStyleTag({content: '#world{visibility:visible!important} body *:not(#world){visibility:hidden!important}'});
  for (const view of samples) {
    const file = path.join(dir, 'views', 'v' + VIEW_FORMAT, view.id + '.jpg');
    if (!fs.existsSync(file)) {
      const token=env('MAPILLARY_TOKEN');
      if(!token)throw Error('Comparison image is missing from cache. Set MAPILLARY_TOKEN to download '+view.imageId);
      const dimensions=view.originalWidth&&view.originalHeight?{width:view.originalWidth,height:view.originalHeight}:
        await mapillary('/'+view.imageId,{fields:'width,height'},token);
      await prepareView({...view,...dimensions,id:view.imageId},view,{dir,token});
    }
    const passed = await page.evaluate(async v => {
      const game = window.openCityDrive;
      const [x, z] = v.xy, h = v.heading * Math.PI / 180;
      const [dx, dz] = [Math.sin(h), -Math.cos(h)];
      const walls = game.world().cameraBuildings;
      const clear = (a,b)=>!walls.at(a,b)&&!walls.at(a+.65*dx,b+.65*dz);
      let eyeX = x, eyeZ = z, placed = false, movedFromWall = false;
      const exact = clear(x,z);
      for (let r = 0; r < 35 && !placed; r += .5) for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
        const [px, pz] = [x + Math.cos(a) * r, z + Math.sin(a) * r];
        if (!clear(px,pz)) continue;
        try {
          game.inspectView({x:px,z:pz});
          if (!exact) {eyeX=px;eyeZ=pz;movedFromWall=true;}
          placed = true;
          break;
        } catch {}
      }
      if (!placed) {
        game.teleport(x, z);
        const car=game.getState().car;
        if(!exact){eyeX=car.x;eyeZ=car.z;movedFromWall=true;}
      }
      const y = game.groundAt(eyeX, eyeZ) + v.eyeHeight;
      const fov = 2 * Math.atan(Math.tan(v.hfov * Math.PI / 360) * v.height / v.width) * 180 / Math.PI;
      game.inspectCamera({eye:[eyeX,y,eyeZ],target:[eyeX+30*dx,y,eyeZ+30*dz],fov});
      const tiles = await game.inspectStreaming();
      return {tiles, placed, eye:[eyeX,y,eyeZ],fov,movedFromWall,cameraOffsetMetres:+Math.hypot(eyeX-x,eyeZ-z).toFixed(2)};
    }, view);
    const performance = await page.evaluate(async () => {
      const times = [];
      for (let i = 0; i < 26; i++) times.push(await new Promise(requestAnimationFrame));
      const intervals = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
      const {drawCalls, triangles, pixelRatio, quality, cpuMs} = window.openCityDrive.getState();
      return {fps: +(1000 * (times.length - 1) / (times.at(-1) - times[0])).toFixed(1),
        p95FrameMs: +intervals[Math.floor(.95 * intervals.length)].toFixed(1), drawCalls, triangles, pixelRatio, quality, cpuMs:+cpuMs.toFixed(1)};
    });
    assert.ok(passed.tiles.loaded > 0 && passed.tiles.near > 0, 'No nearby streamed tiles');
    const scene = await page.screenshot({path: path.join(out, view.id + '-3d.jpg'), type: 'jpeg', quality: 92});
    const photo = fs.readFileSync(file);
    const pair = await browser.newPage({viewport: {width: frame.width * 2 + 24, height: frame.height + 90}});
    try {
      await pair.setContent('<style>body{margin:0;background:#1f2428;color:#f3f3ee;font:16px system-ui}main{display:flex;gap:12px;padding:8px}figure{margin:0}a{color:#c5dfef}figcaption{padding:8px 0}</style><main></main>');
      const source = {
        image: scene.toString('base64'), photo: photo.toString('base64'),
        author: view.author, captured: view.captured, id: view.imageId,
        heading: view.heading, coordinates: view.position, offset: passed.cameraOffsetMetres, width: frame.width, height: frame.height
      };
      await pair.evaluate(s => {
        for (const [type, data] of [['photo', s.photo], ['scene', s.image]]) {
          const figure = document.createElement('figure'), img = new Image();
          img.width = s.width; img.height = s.height; img.src = 'data:image/jpeg;base64,' + data;
          const label = document.createElement('figcaption');
          const add = (text, href) => {
            const a = document.createElement('a'); a.href = href; a.textContent = text; label.append(a);
          };
          if (type === 'photo') {
            add('Mapillary ' + s.id, 'https://www.mapillary.com/app/?pKey=' + s.id);
            if (s.author) {label.append(' · '); add(s.author, 'https://www.mapillary.com/app/user/' + encodeURIComponent(s.author));}
            label.append(' · ' + s.captured.slice(0, 10) + ' · '); add('CC BY-SA', 'https://creativecommons.org/licenses/by-sa/4.0/');
            label.append(' · reprojected from source imagery');
          } else label.textContent = 'Worldhood 3D · ' + s.coordinates.map(n => n.toFixed(6)).join(', ') + ' · ' + s.heading + '°' + (s.offset ? ' · moved ' + s.offset + ' m to clear mapped wall' : '');
          figure.append(img,label); document.querySelector('main').append(figure);
        }
      }, source);
      await pair.locator('img').evaluateAll(images => Promise.all(images.map(i => i.decode())));
      await pair.screenshot({path: path.join(out, view.id + '-compare.jpg'), type: 'jpeg', quality: 92});
    } finally {
      await pair.close();
    }
    shots.push({view: view.id, imageId: view.imageId, author: view.author, captured: view.captured,
      imageUrl: 'https://www.mapillary.com/app/?pKey=' + view.imageId,
      licence: 'https://creativecommons.org/licenses/by-sa/4.0/',
      matches: matches.filter(match => match.view === view.id), ...passed, ...performance});
    console.log(view.id, 'comparison saved', JSON.stringify(performance));
  }
  await page.evaluate(spawn=>{
    const game=window.openCityDrive;
    game.inspectCamera(null);
    game.teleport(spawn.x,spawn.z,spawn.heading);
  },startup.spawn);
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>window.openCityDrive.getState().started,null,{timeout:30000});
  const beforeDrive=await page.evaluate(()=>window.openCityDrive.getState().car);
  await page.keyboard.down('KeyW');
  let drivingFps;
  try{
    await page.waitForFunction(start=>{
      const {car}=window.openCityDrive.getState();
      return Math.hypot(car.x-start.x,car.z-start.z)>.5;
    },beforeDrive,{timeout:25000});
    drivingFps=await page.evaluate(async()=>{
      const a=await new Promise(requestAnimationFrame);
      let b=a;
      for(let i=0;i<30;i++)b=await new Promise(requestAnimationFrame);
      return +(30000/(b-a)).toFixed(1);
    });
  }finally{await page.keyboard.up('KeyW');}
  const afterDrive=await page.evaluate(()=>window.openCityDrive.getState().car);
  const driving={metres:+Math.hypot(afterDrive.x-beforeDrive.x,afterDrive.z-beforeDrive.z).toFixed(2),fps:drivingFps};
  const streaming = await page.evaluate(async () => {
    const game = window.openCityDrive;
    const initial = game.getState().car;
    const context = document.getElementById('world').getContext('webgl2');
    const debug = context?.getExtension('WEBGL_debug_renderer_info');
    const gpu = debug ? context.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null;
    const dest = [...game.mobility.roads.nodes].filter(([x,z])=>Math.hypot(x,z)<1850)
      .sort((a,b)=>Math.hypot(b[0]-initial.x,b[1]-initial.z)-Math.hypot(a[0]-initial.x,a[1]-initial.z))[0];
    game.inspectCamera(null); game.teleport(...dest);
    return {before: [initial.x, initial.z], after: dest, gpu, ...await game.inspectStreaming()};
  });
  assert.ok(Math.hypot(streaming.before[0] - streaming.after[0], streaming.before[1] - streaming.after[1]) > 1000);
  assert.ok(streaming.near > 0 && streaming.far > 0, 'Near and far levels required after streaming across the city');
  writeJson(path.join(out,'report.json'), {city: id, coverage: boot, views: shots, driving, crossCity: streaming, errors});
  assert.deepEqual(errors, [], 'Browser errors');
} finally {
  await browser.close();
}
