"""Build the G2 version of the La Phu pillar house from build-set photos only.

Extends the v1 reference spec with depth blocks (gate piers, leaves, awning, arches, balcony,
column), a separated volumetric bougainvillea canopy, neutral plaster where the tree was masked
out of the wall, and multi-angle fills. Writes schemaVersion 2 model + atlas.
"""
import argparse
import importlib.util
import json
import math
from pathlib import Path

import cv2
import numpy as np


def load_base():
    here = Path(__file__).resolve().parent
    spec = importlib.util.spec_from_file_location('house_poc_base', here / 'build-house-poc.py')
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


base = load_base()


def unit(v):
    v = np.asarray(v, dtype=float)
    n = np.linalg.norm(v)
    return v / n if n else v


def poly_frame(normal):
    n = unit(normal)
    axis = unit(np.cross(n, [0, 1, 0])) if abs(n[1]) < 0.95 else np.array([1.0, 0, 0])
    vertical = unit(np.cross(axis, n))
    return axis, vertical


def project2d(points, origin, axis, vertical):
    d = np.asarray(points, dtype=float) - origin
    return np.column_stack([d @ axis, d @ vertical])


def earclip(pts):
    pts = [tuple(map(float, p)) for p in pts]
    n = len(pts)
    idx = list(range(n))
    area = sum(pts[i][0] * pts[(i + 1) % n][1] - pts[(i + 1) % n][0] * pts[i][1] for i in range(n))
    if area < 0:
        idx.reverse()
    tris = []
    guard = 0

    def cross(a, b, c):
        return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

    def inside(p, a, b, c):
        d1 = cross(a, b, p)
        d2 = cross(b, c, p)
        d3 = cross(c, a, p)
        return d1 >= -1e-12 and d2 >= -1e-12 and d3 >= -1e-12

    while len(idx) > 3 and guard < 1000:
        guard += 1
        found = False
        for k in range(len(idx)):
            i0, i1, i2 = idx[k - 1], idx[k], idx[(k + 1) % len(idx)]
            a, b, c = pts[i0], pts[i1], pts[i2]
            if cross(a, b, c) <= 1e-12:
                continue
            if any(inside(pts[j], a, b, c) for j in idx if j not in (i0, i1, i2)):
                continue
            tris.append((i0, i1, i2))
            idx.pop(k)
            found = True
            break
        if not found:
            break
    if len(idx) == 3:
        tris.append(tuple(idx))
    return tris


class Mesh:
    def __init__(self):
        self.v = []
        self.uv = []
        self.idx = []
        self.with_uv = False

    def add_vert(self, p, uv=(0.0, 0.0)):
        self.v.append([round(float(x), 4) for x in p])
        self.uv.append([round(float(uv[0]), 6), round(float(uv[1]), 6)])
        return len(self.v) - 1

    def quad(self, a, b, c, d, uvs=None):
        uvs = uvs or [(0, 0)] * 4
        i = [self.add_vert(p, q) for p, q in zip((a, b, c, d), uvs)]
        self.idx += [(i[0], i[1], i[2]), (i[0], i[2], i[3])]

    def tri(self, a, b, c):
        i = [self.add_vert(p) for p in (a, b, c)]
        self.idx.append(tuple(i))

    def polygon(self, points, normal):
        origin = np.mean(np.asarray(points, dtype=float), axis=0)
        axis, vertical = poly_frame(normal)
        p2 = project2d(points, origin, axis, vertical)
        base_i = len(self.v)
        for p in points:
            self.add_vert(p)
        for tri in earclip(p2):
            self.idx.append(tuple(base_i + k for k in tri))

    def box(self, lo, hi):
        x0, y0, z0 = lo
        x1, y1, z1 = hi
        c = [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0),
             (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]
        for face in [(0, 1, 2, 3), (5, 4, 7, 6), (4, 0, 3, 7), (1, 5, 6, 2), (3, 2, 6, 7), (4, 5, 1, 0)]:
            self.quad(*[c[k] for k in face])

    def to_json(self, keep_uv):
        out = {'xyz': self.v, 'indices': [int(k) for t in self.idx for k in t]}
        if keep_uv:
            out['uv'] = self.uv
        return out


def patch_plane_normals(spec, planes):
    return {p['name']: np.array(planes[p['plane']][1], dtype=float) for p in spec['patches']}


def extrude_patch(mesh, P, normal, depth, top_material_face=True):
    P = np.asarray(P, dtype=float)
    n = unit(normal)
    Q = P - n * depth
    m = len(P)
    for i in range(m):
        a, b = P[i], P[(i + 1) % m]
        c, d = Q[(i + 1) % m], Q[i]
        mesh.quad(a, b, c, d)
    mesh.polygon(Q, -n)


def top_cap(mesh, P, normal, depth, thickness, overhang):
    P = np.asarray(P, dtype=float)
    n = unit(normal)
    p0, p1 = P[0], P[1]
    edge = unit(p1 - p0)
    y_top = max(p0[1], p1[1]) + 0.01
    y_bot = y_top - thickness
    a0 = p0 - edge * overhang + n * overhang
    b0 = p1 + edge * overhang + n * overhang
    b1 = p1 + edge * overhang - n * depth
    a1 = p0 - edge * overhang - n * depth
    foot = [(a0[0], a0[2]), (b0[0], b0[2]), (b1[0], b1[2]), (a1[0], a1[2])]
    slab_polygon(mesh, foot, y_bot, y_top)


def awning_slab(mesh, P, normal, thickness):
    P = np.asarray(P, dtype=float)
    n = unit(normal)
    T = P + n * thickness
    mesh.polygon(T, n)
    m = len(P)
    for i in range(m):
        mesh.quad(P[i], P[(i + 1) % m], T[(i + 1) % m], T[i])


def edge_strip(mesh, P, normal, edges, height, project):
    P = np.asarray(P, dtype=float)
    n = unit(normal)
    down = np.array([0.0, -height, 0])
    if project > 0:
        for i, j in edges:
            A, B = P[i], P[j]
            A0, B0 = A + n * project, B + n * project
            A1, B1 = A0 + down, B0 + down
            Ai, Bi = A + down, B + down
            mesh.quad(A0, B0, B1, A1)
            mesh.quad(Ai, Bi, B0, A0)
            mesh.quad(A1, B1, B, A)
            mesh.quad(A, B, B0, A0)
            mesh.quad(A, A0, A1, Ai)
            mesh.quad(B, B1, B0, Bi)
    else:
        lo = np.array([0.0, -0.06, 0])
        hi = np.array([0.0, 0.16, 0])
        for i, j in edges:
            A, B = P[i], P[j]
            mesh.quad(A + lo, B + lo, B + hi, A + hi)


def slab_polygon(mesh, foot, y0, y1):
    pts = [(float(x), float(z)) for x, z in foot]
    tris = earclip(pts)
    top = [(x, y1, z) for x, z in pts]
    bot = [(x, y0, z) for x, z in pts]
    b0 = len(mesh.v)
    for p in top:
        mesh.add_vert(p)
    for p in bot:
        mesh.add_vert(p)
    n = len(pts)
    for a, b, c in tris:
        mesh.idx.append((b0 + a, b0 + b, b0 + c))
        mesh.idx.append((b0 + n + c, b0 + n + b, b0 + n + a))
    for i in range(n):
        j = (i + 1) % n
        mesh.quad(top[i], top[j], bot[j], bot[i])


def canopy_clusters(mesh, clusters, tile_rect):
    u0, v0, u1, v1 = tile_rect
    stacks, slices = 6, 10
    for cl in clusters:
        c = np.array(cl['center'], dtype=float)
        r = np.array(cl['radii'], dtype=float)
        seed = int(cl.get('seed', 1))
        base_i = len(mesh.v)
        ox = ((seed * 37) % 100) / 100.0 * 0.35
        oy = ((seed * 53) % 100) / 100.0 * 0.35
        span = 0.65
        for iy in range(stacks + 1):
            theta = math.pi * iy / stacks
            for ix in range(slices + 1):
                phi = 2 * math.pi * ix / slices
                sx = math.sin(theta) * math.cos(phi)
                sy = math.cos(theta)
                sz = math.sin(theta) * math.sin(phi)
                bump = 1.0 + 0.16 * math.sin(3 * phi + seed * 1.3) * math.sin(2 * theta + seed * 0.7) + 0.08 * math.sin(5 * phi + theta + seed * 2.1)
                p = c + r * np.array([sx, sy, sz]) * bump
                u = u0 + (ox + span * ix / slices) * (u1 - u0)
                v = v0 + (oy + span * iy / stacks) * (v1 - v0)
                mesh.add_vert(p, (u, v))
        mesh.with_uv = True
        for iy in range(stacks):
            for ix in range(slices):
                a = base_i + iy * (slices + 1) + ix
                b = a + slices + 1
                mesh.idx.append((a, b, a + 1))
                mesh.idx.append((a + 1, b, b + 1))


def swatch_tile_image(tile, src):
    x0, y0, x1, y1 = tile['swatch']
    crop = src[y0:y1, x0:x1]
    w, h = tile.get('size', [256, 224])
    if tile.get('repeat'):
        scale = tile.get('scale', 1.0)
        tw = max(4, int(round(crop.shape[1] * scale)))
        th = max(4, int(round(crop.shape[0] * scale)))
        base_img = cv2.resize(crop, (tw, th), interpolation=cv2.INTER_CUBIC)
        block = np.concatenate([base_img[:, ::-1], base_img], axis=1)
        block = np.concatenate([block[::-1], block], axis=0)
        tex = block[np.arange(h)[:, None] % block.shape[0], np.arange(w)[None, :] % block.shape[1]]
    else:
        tex = cv2.resize(crop, (w, h), interpolation=cv2.INTER_CUBIC)
    if 'tint' in tile:
        tex = np.clip(tex.astype(np.float32) * np.array(tile['tint'], np.float32), 0, 255).astype(np.uint8)
    out = np.zeros((h, w, 4), np.uint8)
    out[:, :, :3] = tex
    out[:, :, 3] = 255
    return out


def side_join_diagnostics(spec, shots):
    cams0 = {k: base.camera(s, 0) for k, s in shots.items()}
    out = {}
    for name in [k for k in spec['tracks'] if 'side_join' in k]:
        track = spec['tracks'][name]
        full_xyz, full_err = base.fit_track(track, cams0)
        per_image = {img: round(float(e), 2) for img, e in zip(track, full_err)}
        loo = {}
        for held in track:
            sub = {k: v for k, v in track.items() if k != held}
            if len(sub) < 2:
                continue
            try:
                xyz, _ = base.fit_track(sub, cams0)
                px = base.project(cams0[held][2], xyz)[0]
                loo[held] = round(float(np.linalg.norm(px - np.array(track[held]))), 2)
            except Exception as exc:  # baseline too small etc.
                loo[held] = f'{type(exc).__name__}: {exc}'
        out[name] = {
            'images': list(track),
            'rmsPixels': round(float(np.sqrt(np.mean(full_err ** 2))), 2),
            'perImageErrorPixels': per_image,
            'leaveOneOutHeldOutErrorPixels': loo,
            'status': 'needs-review',
            'keyPoint': False,
            'reason': 'residual >10 px persists when each image is held out; same physical junction could not be re-identified reliably (eave/grille seam ambiguity). Downgraded per plan 07 §1 instead of deleting; reshoot from side alley is queued (S3/S4 in row reshoot route).',
        }
    return out


def main():
    p = argparse.ArgumentParser()
    p.add_argument('spec', type=Path)
    p.add_argument('g2', type=Path)
    p.add_argument('cache', type=Path)
    p.add_argument('output', type=Path)
    p.add_argument('--verification-ids', type=Path, default=None)
    a = p.parse_args()
    spec = json.loads(a.spec.read_text(encoding='utf-8-sig'))
    g2 = json.loads(a.g2.read_text(encoding='utf-8-sig'))
    shots = {s['id']: s for s in json.loads((a.cache / 'views.json').read_text(encoding='utf8'))}
    cams0 = {k: base.camera(s, 0) for k, s in shots.items()}
    evidence = {name: base.fit_track(track, cams0) for name, track in spec['tracks'].items()}
    ground_y = float(np.median([evidence[k][0][1] for k in spec['groundTracks']]))
    eye = -ground_y
    points = {k: q + np.array([0, eye, 0]) for k, (q, _) in evidence.items()}
    for key, s in spec.get('points', {}).items():
        points[key] = points[s['anchor']] + np.array(s['delta']) if isinstance(s, dict) else np.array(s, dtype=float)
    cams = {k: base.camera(s, eye) for k, s in shots.items()}
    planes = {}
    for key, s in spec['planes'].items():
        if 'base' in s:
            center, n = planes[s['base']]
            planes[key] = (center + n * s.get('offset', 0) + np.array(s.get('translate', [0, 0, 0])), n)
        else:
            planes[key] = base.fit_plane(s, points)

    overrides = g2.get('patchOverrides', {})
    extra_fill = g2.get('extraFillFrom', {})
    patch_specs = []
    for original in spec['patches']:
        patch = json.loads(json.dumps(original))
        ov = overrides.get(patch['name'], {})
        for k, v in ov.items():
            if k not in ('evidenceNote',):
                patch[k] = v
        if patch['name'] in extra_fill:
            patch['fillFrom'] = list(patch.get('fillFrom', [])) + extra_fill[patch['name']]
        patch_specs.append(patch)

    images = {}

    def need(pid):
        if pid not in images:
            image = cv2.imread(str(a.cache / f'{pid}-view.jpg'))
            if image is None:
                raise FileNotFoundError(pid + ' rectilinear image')
            images[pid] = image

    tiles = []
    donors_used = set()
    fill_sources = set()
    for patch in patch_specs:
        need(patch['photo'])
        for donor in patch.get('fillFrom', []):
            need(donor['photo'])
            donors_used.add(donor['photo'])
        if 'fillSwatch' in patch:
            need(patch['fillSwatch']['photo'])
            fill_sources.add(patch['fillSwatch']['photo'])
        donors_used.add(patch['photo'])
        data = {k: patch[k] for k in ['name', 'photo', 'plane', 'confidence', 'retainSourceAtGaps'] if k in patch}
        tiles.append((data, *base.tile_patch(patch, planes[patch['plane']], cams, images)))

    for key, tile in g2.get('tiles', {}).items():
        need(tile['photo'])
        img = swatch_tile_image(tile, images[tile['photo']])
        dummy = {'name': '__tile_' + key, 'tileOnly': True, 'photo': tile['photo']}
        xyz = np.array([[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0]], dtype=float)
        th, tw = img.shape[:2]
        uv = np.array([[0, 0], [tw, 0], [tw, th], [0, th]], dtype=float)
        tiles.append((dummy, xyz, uv, img))

    # Verification captures must never be texture donors.
    verification = set()
    if a.verification_ids and a.verification_ids.exists():
        idx = json.loads(a.verification_ids.read_text(encoding='utf8'))
        verification = set(idx.get('split', {}).get('verification', []))
    leaked = (donors_used | fill_sources) & verification
    if leaked:
        raise RuntimeError(f'Verification captures leaked into donor set: {sorted(leaked)}')

    atlas = base.pack_tiles(tiles)
    patch_models = [t[0] for t in tiles if not t[0].get('tileOnly')]
    tile_rects = {}
    for t in tiles:
        d = t[0]
        if d.get('tileOnly'):
            uv = np.array(d['uv'])
            tile_rects[d['name'].replace('__tile_', '')] = (float(uv[:, 0].min()), float(uv[:, 1].min()), float(uv[:, 0].max()), float(uv[:, 1].max()))

    groups = g2.get('patchGroups', {})
    patch_by_name = {p['name']: p for p in patch_models}
    for pm in patch_models:
        pm['group'] = groups.get(pm['name'], 'walls')
        ov = overrides.get(pm['name'], {})
        estimated = pm['name'].startswith('Estimated ')
        pm['neutral'] = bool(ov.get('neutral', estimated))
        pm['basis'] = 'B-estimated-enclosure' if estimated else 'A-observed-photo'
        if ov.get('evidenceNote'):
            pm['evidenceNote'] = ov['evidenceNote']
        pm['material'] = 'atlas'

    normals = patch_plane_normals(spec, planes)
    for patch in patch_specs:
        if patch['name'] not in normals:
            normals[patch['name']] = np.array(planes[patch['plane']][1], dtype=float)

    materials = g2.get('materials', {})
    parts = []
    for part in g2.get('parts', []):
        op = part['op']
        mesh = Mesh()
        keep_uv = bool(materials.get(part['material'], {}).get('atlasTile')) or op == 'canopy-clusters'
        if op == 'extrude-patch':
            P = np.array(patch_by_name[part['sourcePatch']]['xyz'], dtype=float)
            extrude_patch(mesh, P, normals[part['sourcePatch']], part['depth'])
        elif op == 'top-cap':
            P = np.array(patch_by_name[part['sourcePatch']]['xyz'], dtype=float)
            top_cap(mesh, P, normals[part['sourcePatch']], part['depth'], part['thickness'], part['overhang'])
        elif op == 'awning-slab':
            P = np.array(patch_by_name[part['sourcePatch']]['xyz'], dtype=float)
            awning_slab(mesh, P, normals[part['sourcePatch']], part['thickness'])
        elif op == 'edge-strip':
            P = np.array(patch_by_name[part['sourcePatch']]['xyz'], dtype=float)
            edge_strip(mesh, P, normals[part['sourcePatch']], part['edges'], part['height'], part.get('project', 0))
        elif op == 'box':
            mesh.box(part['min'], part['max'])
        elif op == 'slab-polygon':
            slab_polygon(mesh, part['footprint'], part['y0'], part['y1'])
        elif op == 'canopy-clusters':
            tile_key = part.get('tile', 'leaf')
            if tile_key not in tile_rects:
                raise RuntimeError('Missing atlas tile ' + tile_key)
            canopy_clusters(mesh, part['clusters'], tile_rects[tile_key])
        else:
            raise ValueError('Unknown part op ' + op)
        entry = {
            'name': part['name'], 'group': part['group'], 'material': part['material'],
            'basis': part['basis'], 'neutral': bool(part.get('neutral', False)),
            'op': op, **mesh.to_json(keep_uv),
        }
        if 'sourcePatch' in part:
            entry['sourcePatch'] = part['sourcePatch']
        if 'clusters' in part:
            entry['clusters'] = part['clusters']
        parts.append(entry)

    # track evidence with status; G2 downgrades the two unresolvable side joins.
    side_diag = side_join_diagnostics(spec, shots)
    track_evidence = {}
    for k, (q, err) in evidence.items():
        rms = float(np.sqrt(np.mean(err ** 2)))
        item = {'xyz': np.round(points[k], 3).tolist(), 'rmsPixels': round(rms, 2), 'images': list(spec['tracks'][k])}
        if k in side_diag:
            item.update({kk: side_diag[k][kk] for kk in ('status', 'keyPoint', 'reason', 'leaveOneOutHeldOutErrorPixels')})
        else:
            item['status'] = 'accepted' if rms <= 10 else 'needs-review'
            item['keyPoint'] = rms <= 10
            if rms > 10:
                item['reason'] = 'residual above 10 px; kept but marked non-key until reshoot'
        track_evidence[k] = item

    meta = {key: shots[key] for key in sorted(donors_used | fill_sources | set().union(*[set(t['images']) for t in track_evidence.values()]))}
    views = [{k: s[k] for k in ['id', 'xy', 'position', 'heading', 'pitch', 'hfov', 'width', 'height', 'author', 'captured', 'sourcePixels']} for s in (shots[k] for k in spec['comparisonViews'])]
    for shot in views:
        shot['eyeHeight'] = round(eye, 3)
    verif_ids = ['361895486201905', '249848458097020', '899341835241466', '337419198931532', '358673096644114']
    verification_views = []
    for vid in verif_ids:
        if vid in shots:
            s = shots[vid]
            verification_views.append({k: s[k] for k in ['id', 'xy', 'position', 'heading', 'pitch', 'hfov', 'width', 'height', 'author', 'captured', 'sequence', 'sourcePixels']} | {'eyeHeight': round(eye, 3), 'role': 'verification'})

    multi = []
    for patch in patch_specs:
        if patch.get('fillFrom'):
            multi.append({'name': patch['name'], 'primary': patch['photo'], 'donors': [d['photo'] for d in patch['fillFrom']]})
    model = {
        'schemaVersion': 2,
        'name': spec['name'],
        'overture': spec['overture'],
        'spawn': spec['spawn'],
        'anchor': spec['anchor'],
        'collision': spec['collision'],
        'atlas': 'photo-atlas.png',
        'materials': materials,
        'patches': patch_models,
        'parts': parts,
        'comparisonViews': views,
        'verificationViews': verification_views,
        'trackEvidence': track_evidence,
        'planeEvidence': {k: {'point': np.round(v[0], 3).tolist(), 'normal': np.round(v[1], 4).tolist(), 'status': spec['planes'][k].get('status', 'multi-view')} for k, v in planes.items()},
        'sources': [{k: s[k] for k in ['id', 'author', 'captured', 'position']} for s in meta.values()],
        'diagnostics': {
            'phase': 'G2',
            'method': 'A1 multi-view photo planes for observed surfaces + B depth blocks for gate, awning, arches, balcony, column; volumetric canopy separated from walls; neutral swatch surfaces for unobserved areas',
            'patches': len(patch_models),
            'parts': len(parts),
            'groups': {g: sorted([p['name'] for p in parts if p['group'] == g]) for g in sorted({p['group'] for p in parts})},
            'multiAnglePatches': multi,
            'donorImages': sorted(donors_used),
            'neutralFillSources': sorted(fill_sources),
            'verificationCapturesUsedAsDonors': 0,
            'sideJoins': side_diag,
            'verificationIds': verif_ids,
            'g2Spec': 'cities/laphu/house-poc/g2.json',
            'atlasHashInputs': 'build-set view jpgs + reference.json + g2.json',
        },
        'uncertainty': list(spec['uncertainty']) + [
            'G2 depth blocks (piers 0.42 m, gate leaves 0.05 m, transom 0.06 m, awning 0.12 m slab + 0.14 m fascia, arch facade 0.18 m, balcony slab 0.18 m, column 0.34 m) are estimated from plan geometry and architecture, not independently surveyed.',
            'The bougainvillea canopy is rebuilt as volumetric clusters using a foliage crop from build view 1041426900431907; cluster positions/radii are estimated from the observed silhouette. The wall behind the masked tree region is neutral plaster, not invented detail.',
            'Two side-join tracks remain high residual (19.53 px and 26.44 px) after leave-one-out diagnosis; they are downgraded and excluded from key-point error claims until a side-alley reshoot.',
        ],
    }
    a.output.mkdir(parents=True, exist_ok=True)
    cv2.imwrite(str(a.output / 'photo-atlas.png'), atlas, [cv2.IMWRITE_PNG_COMPRESSION, 8])
    (a.output / 'house.json').write_text(json.dumps(model, ensure_ascii=False, indent=1), encoding='utf8')
    print('G2 eye', round(eye, 3), 'm;', len(patch_models), 'patches;', len(parts), 'parts;', len(views), 'comparison views;')
    print('Atlas', atlas.shape[1], 'x', atlas.shape[0], 'tiles', len(tiles), 'donors', sorted(donors_used), 'verification leaked', sorted(leaked))
    for k, v in side_diag.items():
        print('side join', k, 'rms', v['rmsPixels'], 'loo', v['leaveOneOutHeldOutErrorPixels'])


if __name__ == '__main__':
    main()
