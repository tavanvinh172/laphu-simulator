"""Rectilinear reference views from Mapillary spherical imagery in OpenSfM camera axes."""
import argparse
import json
from pathlib import Path
import cv2
import numpy as np


def camera_basis(heading, pitch=0):
    heading, pitch = np.radians([heading, pitch])
    forward = np.array([np.sin(heading), np.cos(heading), 0])
    right = np.array([np.cos(heading), -np.sin(heading), 0])
    up = np.array([0, 0, 1])
    return np.vstack([right, -up*np.cos(pitch)+forward*np.sin(pitch),
                      forward*np.cos(pitch)+up*np.sin(pitch)])


def rectilinear(image, rotation, heading, pitch, hfov, width, height):
    focal = width / (2 * np.tan(np.radians(hfov) / 2))
    x, y = np.meshgrid((np.arange(width)+.5-width/2)/focal,
                       (np.arange(height)+.5-height/2)/focal)
    rays = np.stack((x, y, np.ones_like(x)), axis=-1)
    sphere = (rays @ camera_basis(heading, pitch)) @ rotation.T
    u = .5 + np.arctan2(sphere[..., 0], sphere[..., 2])/(2*np.pi)
    v = .5 + np.arctan2(sphere[..., 1], np.hypot(sphere[..., 0], sphere[..., 2]))/np.pi
    result = cv2.remap(image, (u*image.shape[1]-.5).astype('float32'),
                       (v*image.shape[0]-.5).astype('float32'),
                       cv2.INTER_LINEAR, borderMode=cv2.BORDER_WRAP)
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('cache', type=Path)
    parser.add_argument('--config', type=Path)
    parser.add_argument('--width', type=int, default=1200)
    args = parser.parse_args()
    directory = args.cache
    candidates = json.loads((directory/'candidates.json').read_text(encoding='utf8'))
    overrides = json.loads(args.config.read_text(encoding='utf8')) if args.config else {}
    shots = []
    for meta in candidates:
        key = meta['id']
        if overrides and key not in overrides:
            continue
        source = cv2.imread(str(directory/f'{key}.jpg'))
        if source is None:
            continue
        if not 1.97 < source.shape[1]/source.shape[0] < 2.03 or not meta.get('rotation'):
            continue
        x, z = np.array(meta['target']) - meta['xy']
        heading = np.degrees(np.arctan2(x, -z)) % 360
        spec = {'heading': heading, 'pitch': 15., 'hfov': 92., 'width': args.width, 'height': args.width*3//4,
                **overrides.get(key,{})}
        rotation = np.array(meta['R']).reshape(4,4).T[:3,:3]
        img = rectilinear(source, rotation, **spec)
        cv2.imwrite(str(directory/f'{key}-view.jpg'),img,[cv2.IMWRITE_JPEG_QUALITY,96])
        shots.append({**meta,**spec,'sourcePixels':[source.shape[1],source.shape[0]]})
    (directory/'views.json').write_text(json.dumps(shots,indent=1),encoding='utf8')


if __name__ == '__main__':
    main()
