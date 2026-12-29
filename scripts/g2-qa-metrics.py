#!/usr/bin/env python3
"""G2 QA metrics against independent verification views (doc 10 M1/M2).

Reads hand-traced marks from scripts/g2-qa-annotations.json (verification photos only),
projects the runtime model (public/cities/laphu/house-poc/house.json) through the same
camera model used by the QA renderer, and writes test-results/g2/qa/metrics.json.
"""
import importlib.util
import json
import math
import os
import sys

import cv2
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
os.chdir(ROOT)

spec = importlib.util.spec_from_file_location('base', 'scripts/build-house-poc.py')
base = importlib.util.module_from_spec(spec)
spec.loader.exec_module(base)

EYE = 1.617
RAW = 'data/raw/laphu-house'
QA = 'test-results/g2/qa'
os.makedirs(QA, exist_ok=True)

model = json.load(open('public/cities/laphu/house-poc/house.json'))
ann = json.load(open('scripts/g2-qa-annotations.json'))
views = {v['id']: v for v in json.load(open(f'{RAW}/views.json'))}
measurements = json.load(open('cities/laphu/row/measurements.json'))


def proj_point(P, p):
    q = P @ np.array([p[0], p[1], p[2], 1.0])
    return [float(q[0] / q[2]), float(q[1] / q[2])], float(q[2])


def poly_mask(shape, polys, value=255):
    m = np.zeros(shape[:2], np.uint8)
    for poly in polys:
        cv2.fillPoly(m, [np.array(poly, np.int32)], value)
    return m


def model_silhouette(shape, P):
    mask = np.zeros(shape[:2], np.uint8)
    for p in model['patches']:
        if p.get('plane') == 'floor':
            continue
        pts = [proj_point(P, q) for q in p['xyz']]
        if any(z <= 0 for _, z in pts):
            continue
        cv2.fillPoly(mask, [np.array([u for u, _ in pts], np.int32)], 255)
    for part in model['parts']:
        if part.get('group') == 'tree':
            continue
        xyz = part['xyz']
        uv = [proj_point(P, q) for q in xyz]
        for tri in np.array(part['indices'], int).reshape(-1, 3):
            if any(uv[k][1] <= 0 for k in tri):
                continue
            cv2.fillPoly(mask, [np.array([uv[k][0] for k in tri], np.int32)], 255)
    return mask


def stats(values):
    a = np.array(values, float)
    if len(a) == 0:
        return None
    return {
        'n': int(len(a)),
        'median': round(float(np.percentile(a, 50)), 2),
        'p90': round(float(np.percentile(a, 90)), 2),
        'max': round(float(a.max()), 2),
        'mean': round(float(a.mean()), 2),
    }


def inside(poly, x, y):
    return cv2.pointPolygonTest(np.array(poly, np.float32), (float(x), float(y)), False) >= 0


report = {'eyeHeightM': EYE, 'method': 'hand marks on rectified verification views; model projected with builder camera', 'views': {}}
for vid, va in ann['verification'].items():
    view = views[vid]
    img = cv2.imread(f'{RAW}/{vid}-view.jpg')
    shape = img.shape
    _, _, P = base.camera(view, EYE)

    # --- landmark errors
    marks, errors, lower, upper, occluded = {}, [], 0, 0, {}
    for name, m in va['landmarks'].items():
        ev = model['trackEvidence'].get(name)
        if ev is None:
            occluded[name] = 'not a tracked evidence point'
            continue
        pr, z = proj_point(P, ev['xyz'])
        o = m['obs']
        err = math.hypot(pr[0] - o[0], pr[1] - o[1])
        marked_occluded = any(inside(op.get('polygon', []), o[0], o[1]) for op in va['occluders'] if 'polygon' in op)
        if marked_occluded:
            occluded[name] = 'hand mark falls inside a marked occluder'
            continue
        marks[name] = {
            'observed': [int(o[0]), int(o[1])],
            'projected': [round(pr[0], 1), round(pr[1], 1)],
            'dx': round(pr[0] - o[0], 1),
            'dy': round(pr[1] - o[1], 1),
            'errorPx': round(err, 2),
            'depthZ': round(z, 2),
            'part': m.get('part'),
            'trackRmsPx': ev.get('rmsPixels'),
            'trackStatus': ev.get('status'),
        }
        errors.append(err)
        if m.get('part') == 'lower':
            lower += 1
        elif m.get('part') == 'upper':
            upper += 1
    for name, why in va.get('occludedLandmarks', {}).items():
        occluded[name] = why

    # --- silhouette IoU (observed part only; occluders removed from both)
    mod = model_silhouette(shape, P)
    obs_poly = poly_mask(shape, [va['observedOutline']])
    occ_polys = []
    for op in va['occluders']:
        if 'polygon' in op:
            occ_polys.append(op['polygon'])
        for pp in op.get('polygons', []):
            occ_polys.append(pp)
    occ = poly_mask(shape, occ_polys)
    obs = (obs_poly > 0) & (occ == 0)
    ms = (mod > 0) & (occ == 0)
    inter = int((obs & ms).sum())
    union = int((obs | ms).sum())
    iou = inter / union if union else 0.0
    ys, xs = np.where(mod > 0)
    bbox = [int(xs.min()), int(ys.min()), int(xs.max()), int(ys.max())] if len(xs) else None
    ys2, xs2 = np.where(obs_poly > 0)
    bbox_obs = [int(xs2.min()), int(ys2.min()), int(xs2.max()), int(ys2.max())] if len(xs2) else None

    # overlay image: yellow both, green observed-only, red model-only
    vis = img.copy()
    overlay = vis.copy()
    overlay[obs & ms] = (0, 220, 255)
    overlay[obs & ~ms] = (0, 220, 0)
    overlay[ms & ~obs] = (0, 0, 255)
    cv2.addWeighted(overlay, 0.45, vis, 0.55, 0, vis)
    cv2.imwrite(f'{QA}/iou-{vid}.jpg', vis)

    # landmark overlay: observed green circle, projected red cross
    lm = img.copy()
    for name, mk in marks.items():
        ox, oy = mk['observed']
        px, py = int(round(mk['projected'][0])), int(round(mk['projected'][1]))
        cv2.circle(lm, (ox, oy), 5, (0, 255, 0), 1, cv2.LINE_AA)
        cv2.line(lm, (px - 6, py), (px + 6, py), (0, 0, 255), 1, cv2.LINE_AA)
        cv2.line(lm, (px, py - 6), (px, py + 6), (0, 0, 255), 1, cv2.LINE_AA)
        cv2.line(lm, (ox, oy), (px, py), (0, 200, 255), 1, cv2.LINE_AA)
    cv2.imwrite(f'{QA}/landmarks-{vid}.jpg', lm)

    # --- gate relative length check (independent pixel distance vs projected model distance)
    length_check = None
    lp, rp = 'left_pier_ground', 'right_pier_ground'
    if lp in va['landmarks'] and rp in va['landmarks']:
        a, b = va['landmarks'][lp]['obs'], va['landmarks'][rp]['obs']
        obs_px = math.hypot(a[0] - b[0], a[1] - b[1])
        pa, _ = proj_point(P, model['trackEvidence'][lp]['xyz'])
        pb, _ = proj_point(P, model['trackEvidence'][rp]['xyz'])
        proj_px = math.hypot(pa[0] - pb[0], pa[1] - pb[1])
        length_check = {
            'observedPx': round(obs_px, 2),
            'projectedPx': round(proj_px, 2),
            'relativeErrorPct': round(abs(proj_px - obs_px) / obs_px * 100, 2),
            'tolerancePct': 5,
            'pass': abs(proj_px - obs_px) / obs_px * 100 <= 5,
        }

    report['views'][vid] = {
        'xy': view['xy'],
        'headingDeg': view['heading'],
        'pitchDeg': view['pitch'],
        'hfovDeg': view['hfov'],
        'landmarkCount': len(marks),
        'lowerLandmarks': lower,
        'upperLandmarks': upper,
        'landmarkStats': stats(errors),
        'landmarks': marks,
        'occluded': occluded,
        'silhouette': {
            'iou': round(iou, 4),
            'observedPx': int(obs.sum()),
            'modelPx': int(ms.sum()),
            'intersectionPx': inter,
            'unionPx': union,
            'observedOnlyPx': int((obs & ~ms).sum()),
            'modelOnlyPx': int((ms & ~obs).sum()),
            'modelBbox': bbox,
            'observedBbox': bbox_obs,
            'occluderAreaPx': int((occ > 0).sum()),
            'excluded': 'floor/ground patches and tree group omitted from model silhouette; marked occluders removed from both masks',
        },
        'gatePixelDistanceCheck': length_check,
    }

# build-set track residual summary
tracks = model['trackEvidence']
res = [(name, t['rmsPixels'], t.get('status'), t.get('keyPoint')) for name, t in tracks.items()]
all_rms = [r for _, r, _, _ in res]
accepted = [r for _, r, s, _ in res if s == 'accepted']
report['buildSetTracks'] = {
    'count': len(res),
    'acceptedCount': len(accepted),
    'needsReview': [{'name': n, 'rmsPixels': r, 'keyPoint': k} for n, r, s, k in res if s != 'accepted'],
    'allRmsPixels': {'median': round(float(np.median(all_rms)), 2), 'max': round(float(max(all_rms)), 2)},
    'acceptedRmsPixels': {'median': round(float(np.median(accepted)), 2), 'max': round(float(max(accepted)), 2)},
    'thresholdPx': 10,
    'note': 'Two side-join tracks stay needs-review (26.44 px, 19.53 px) and are downgraded per plan 07; they are not key structural points and are excluded from the structural pass count.',
}
report['gateMeasurements'] = measurements['gate']

with open(f'{QA}/metrics.json', 'w') as f:
    json.dump(report, f, indent=1, ensure_ascii=False)

for vid, v in report['views'].items():
    s = v['landmarkStats']
    print(vid, 'landmarks', v['landmarkCount'], '(lower', v['lowerLandmarks'], 'upper', v['upperLandmarks'], ')',
          'median', s['median'], 'p90', s['p90'], 'max', s['max'],
          'IoU', v['silhouette']['iou'], 'gate rel%', v['gatePixelDistanceCheck']['relativeErrorPct'])
print('build-set accepted median', report['buildSetTracks']['acceptedRmsPixels'], 'needs-review', report['buildSetTracks']['needsReview'])
