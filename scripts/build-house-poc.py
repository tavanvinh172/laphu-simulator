"""Build one georeferenced photo mesh from audited, camera-calibrated observations."""
import argparse
import json
from pathlib import Path
import cv2
import numpy as np
from scipy.optimize import least_squares


def unit(vec):
    return vec / np.linalg.norm(vec)


def camera(shot, eye):
    heading,pitch=np.radians([shot['heading'],shot['pitch']])
    direction=np.array([np.sin(heading),0,-np.cos(heading)])
    right=np.array([np.cos(heading),0,np.sin(heading)])
    up=np.array([0,1,0])
    rotation=np.vstack([right,direction*np.sin(pitch)-up*np.cos(pitch),
                        direction*np.cos(pitch)+up*np.sin(pitch)])
    C=np.array([shot['xy'][0],eye,shot['xy'][1]])
    w,h=shot['width'],shot['height']
    f=w/(2*np.tan(np.radians(shot['hfov'])/2))
    K=np.array([[f,0,w/2],[0,f,h/2],[0,0,1]])
    A=K@rotation
    return C,A,np.column_stack([A,-A@C])


def project(P, points):
    pts=np.column_stack([np.atleast_2d(points),np.ones(len(np.atleast_2d(points)))])
    uv=pts@P.T
    return uv[:,:2]/uv[:,2:3]


def fit_track(track,cameras):
    pairs=[(cameras[key][2],np.array(px)) for key,px in track.items()]
    if len(pairs)<2:
        raise ValueError('A measured point requires two camera centers')
    i,j=max(((i,j) for i in range(len(pairs)) for j in range(i+1,len(pairs))),
            key=lambda pair:np.linalg.norm(cameras[list(track)[pair[0]]][0]-cameras[list(track)[pair[1]]][0]))
    P,a=pairs[i];Q,b=pairs[j]
    if np.linalg.norm(cameras[list(track)[i]][0]-cameras[list(track)[j]][0])<1:
        raise ValueError('Insufficient stereo baseline')
    t=cv2.triangulatePoints(P,Q,a.astype(float)[:,None],b.astype(float)[:,None])[:,0]
    def residual(q):
        return np.concatenate([(project(p,q)[0]-xy) for p,xy in pairs])
    xyz=least_squares(residual,t[:3]/t[3],loss='soft_l1',f_scale=4).x
    errors=np.linalg.norm(residual(xyz).reshape(-1,2),axis=1)
    return xyz, errors


def fit_plane(spec,points):
    anchors=np.array([points[x] for x in spec.get('tracks',[])])
    if spec.get('horizontal'):
        return anchors.mean(axis=0)+np.array([0,spec.get('rise',0),0]), np.array([0.,1.,0])
    if spec.get('base'):
        raise ValueError('Plane alias must be resolved first')
    if spec.get('vertical',True):
        center=anchors.mean(axis=0)
        _,_,vectors=np.linalg.svd(anchors[:,[0,2]]-center[[0,2]])
        normal=np.array([vectors[-1,0],0,vectors[-1,1]])
    else:
        center=anchors.mean(axis=0)
        _,_,vectors=np.linalg.svd(anchors-center)
        normal=vectors[-1]
    if 'toward' in spec and normal@np.array(spec['toward'])<0:
        normal=-normal
    elif 'toward' not in spec and not spec.get('vertical',True) and normal[np.argmax(np.abs(normal))]<0:
        normal=-normal  # SVD sign is arbitrary across LAPACK builds; fix it so cache replays match
    return center+normal*spec.get('offset',0),normal


def intersect(camera,plane,poly):
    C,A,_=camera
    origin,n=plane
    dirs=np.column_stack([poly,np.ones(len(poly))])@np.linalg.inv(A).T
    t=((origin-C)@n)/(dirs@n)
    if t.min()<=0 or t.max()>45:
        raise ValueError(f'Surface outside calibrated view: {t}')
    return C+dirs*t[:,None]


def tile_patch(patch,plane,cameras,images):
    origin,normal=plane
    axis=unit(np.cross(normal,[0,1,0])) if abs(normal[1])<.95 else np.array([1.,0,0])
    vertical=unit(np.cross(axis,normal))
    cam=patch['photo']
    ring=np.array(patch.get('outline',[]),dtype=float)
    xyz=np.array(patch['vertices']) if 'vertices' in patch else intersect(cameras[cam],plane,ring)
    quad_uv=np.column_stack([(xyz-origin)@axis, -(xyz-origin)@vertical])
    bounds=quad_uv.min(axis=0)
    sizes=quad_uv.max(axis=0)-bounds
    if np.any(sizes<.018) or np.any(sizes>27):
        raise ValueError(f'Bad patch {patch["name"]} dimensions {sizes}')
    ppm=min(56 if 'swatch' in patch else 130,1200/max(sizes))
    w,h=np.maximum(12,np.ceil(sizes*ppm).astype(int)+5)
    tex_coords=(quad_uv-bounds)*ppm+2
    uu,vv=np.meshgrid((np.arange(w)-2)/ppm+bounds[0],(np.arange(h)-2)/ppm+bounds[1])
    grid=origin+uu[...,None]*axis-vv[...,None]*vertical
    mask=np.zeros((h,w),np.uint8)
    cv2.fillPoly(mask,[np.round(tex_coords).astype(np.int32)],255,lineType=cv2.LINE_AA)
    draw=np.zeros((h,w,4),np.uint8)
    if 'swatch' in patch or 'swatchQuad' in patch:
        if 'swatchQuad' in patch:
            q=np.float32(patch['swatchQuad'])
            sw,sh=patch.get('swatchSize',[320,90])
            M=cv2.getPerspectiveTransform(q,np.float32([[0,0],[sw,0],[sw,sh],[0,sh]]))
            src=cv2.warpPerspective(images[cam],M,(sw,sh),flags=cv2.INTER_CUBIC)
        else:
            x0,y0,x1,y1=patch['swatch']
            src=images[cam][y0:y1,x0:x1]
        if patch.get('swatchRepeat'):
            scale=patch.get('swatchScale',1.0)
            tw=max(4,int(round(src.shape[1]*scale))); th=max(4,int(round(src.shape[0]*scale)))
            base=cv2.resize(src,(tw,th),interpolation=cv2.INTER_CUBIC)
            block=np.concatenate([base[:,::-1],base],axis=1)
            block=np.concatenate([block[::-1],block],axis=0)
            tex=block[np.arange(h)[:,None]%block.shape[0],np.arange(w)[None,:]%block.shape[1]]
        else:
            tex=cv2.resize(src,(w,h),interpolation=cv2.INTER_CUBIC)
        if 'swatchTint' in patch:
            tex=np.clip(tex.astype(np.float32)*np.array(patch['swatchTint'],np.float32),0,255).astype(np.uint8)
        draw[:,:,:3]=tex
        draw[:,:,3]=mask
        return xyz,tex_coords,draw
    donors=[{'photo':cam,'holes':patch.get('holes',[])}]+patch.get('fillFrom',[])
    for donor in donors:
        photo=donor['photo']; src=images[photo]
        uv=project(cameras[photo][2],grid.reshape(-1,3)).reshape(h,w,2)
        overlay=cv2.remap(src,uv[...,0].astype('float32'),uv[...,1].astype('float32'),cv2.INTER_LINEAR)
        visible=np.full(src.shape[:2],255,np.uint8)
        if 'outline' in donor:
            visible.fill(0)
            cv2.fillPoly(visible,[np.array(donor['outline'],dtype=np.int32)],255)
        for hole in donor.get('holes',[]):
            cv2.fillPoly(visible,[np.array(hole,dtype=np.int32)],0)
        good=(cv2.remap(visible,uv[...,0].astype('float32'),uv[...,1].astype('float32'),cv2.INTER_NEAREST)>0)&(mask>0)&(draw[:,:,3]==0)
        draw[good,:3]=overlay[good]
        draw[good,3]=mask[good]
    if patch.get('retainSourceAtGaps'):
        # Preserve the attributed source pixels if all alternate views are occluded.
        # This avoids literal holes without generating texture or inventing a hidden detail.
        uv=project(cameras[cam][2],grid.reshape(-1,3)).reshape(h,w,2)
        image=cv2.remap(images[cam],uv[...,0].astype('float32'),uv[...,1].astype('float32'),cv2.INTER_LINEAR)
        good=(mask>0)&(draw[:,:,3]==0)
        draw[good,:3]=image[good]
        draw[good,3]=mask[good]
    if patch.get('fillSwatch') and np.any((mask>0)&(draw[:,:,3]==0)):
        # Neutral material fill for pixels hidden by a removed object (G2); sampled from a build-set view.
        fs=patch['fillSwatch']; src=images[fs['photo']]
        x0,y0,x1,y1=fs['swatch']; crop=src[y0:y1,x0:x1]
        if fs.get('repeat'):
            scale=fs.get('scale',1.0)
            tw=max(4,int(round(crop.shape[1]*scale))); th=max(4,int(round(crop.shape[0]*scale)))
            base=cv2.resize(crop,(tw,th),interpolation=cv2.INTER_CUBIC)
            block=np.concatenate([base[:,::-1],base],axis=1)
            block=np.concatenate([block[::-1],block],axis=0)
            tex=block[np.arange(h)[:,None]%block.shape[0],np.arange(w)[None,:]%block.shape[1]]
        else:
            tex=cv2.resize(crop,(w,h),interpolation=cv2.INTER_CUBIC)
        if 'tint' in fs:
            tex=np.clip(tex.astype(np.float32)*np.array(fs['tint'],np.float32),0,255).astype(np.uint8)
        good=(mask>0)&(draw[:,:,3]==0)
        draw[good,:3]=tex[good]
        draw[good,3]=mask[good]
    return xyz,tex_coords,draw


def pack_tiles(tiles,target_size=2048):
    tiles=sorted(tiles,key=lambda row:row[3].shape[0],reverse=True)
    for size in [target_size,4096]:
        atlas=np.zeros((size,size,4),np.uint8)
        x=y=3;row_h=0
        for patch,xyz,uv,img in tiles:
            h,w=img.shape[:2]
            if x+w+3>size:
                x=3;y+=row_h+6;row_h=0
            if y+h+3>size:break
            atlas[y:y+h,x:x+w]=img
            patch['xyz']=np.round(xyz,4).tolist()
            patch['uv']=np.round((uv+[x,y])/size,6).tolist()
            row_h=max(row_h,h);x+=w+6
        else:return atlas
    raise ValueError('Photo patches do not fit an atlas')


def main():
    p=argparse.ArgumentParser()
    p.add_argument('spec',type=Path)
    p.add_argument('cache',type=Path)
    p.add_argument('output',type=Path)
    a=p.parse_args()
    spec=json.loads(a.spec.read_text(encoding='utf-8-sig'))
    shots={s['id']:s for s in json.loads((a.cache/'views.json').read_text(encoding='utf8'))}
    cams={k:camera(s,0) for k,s in shots.items()}
    evidence={name:fit_track(track,cams) for name,track in spec['tracks'].items()}
    ground_y=float(np.median([evidence[k][0][1] for k in spec['groundTracks']]))
    eye=-ground_y
    points={k:q+np.array([0,eye,0]) for k,(q,_) in evidence.items()}
    for key,s in spec.get('points',{}).items():
        points[key]=points[s['anchor']]+np.array(s['delta']) if isinstance(s,dict) else np.array(s,dtype=float)
    cams={k:camera(s,eye) for k,s in shots.items()}
    planes={}
    for key,s in spec['planes'].items():
        if 'base' in s:
            center,n=planes[s['base']]
            planes[key]=(center+n*s.get('offset',0)+np.array(s.get('translate',[0,0,0])),n)
        else:planes[key]=fit_plane(s,points)
    images={}
    ids=set()
    tiles=[]
    for patch in spec['patches']:
        for id in [patch['photo'],*(r['photo'] for r in patch.get('fillFrom',[]))]:
            ids.add(id)
            if id not in images:
                image=cv2.imread(str(a.cache/f'{id}-view.jpg'))
                if image is None:raise FileNotFoundError(id+' rectilinear image')
                images[id]=image
        data={k:patch[k] for k in ['name','photo','plane','confidence','retainSourceAtGaps'] if k in patch}
        tiles.append((data,*tile_patch(patch,planes[patch['plane']],cams,images)))
    atlas=pack_tiles(tiles)
    a.output.mkdir(parents=True,exist_ok=True)
    cv2.imwrite(str(a.output/'photo-atlas.png'),atlas,[cv2.IMWRITE_PNG_COMPRESSION,8])
    for track in spec['tracks'].values():ids.update(track)
    meta={key:shots[key] for key in sorted(ids)}
    views=[{k:s[k] for k in ['id','xy','position','heading','pitch','hfov','width','height','author','captured','sourcePixels']} for s in
           (shots[k] for k in spec['comparisonViews'])]
    for shot in views:shot['eyeHeight']=round(eye,3)
    model={
        'schemaVersion':1,'name':spec['name'],'overture':spec['overture'],'spawn':spec['spawn'],
        'anchor':spec['anchor'],'collision':spec['collision'],'atlas':'photo-atlas.png',
        'patches':[r[0] for r in tiles], 'comparisonViews':views,
        'trackEvidence':{k:{'xyz':np.round(points[k],3).tolist(),'rmsPixels':round(float(np.sqrt(np.mean(err**2))),2),
                           'images':list(spec['tracks'][k])} for k,(_,err) in evidence.items()},
        'planeEvidence':{k:{'point':np.round(v[0],3).tolist(),'normal':np.round(v[1],4).tolist(),
                            'status':spec['planes'][k].get('status','multi-view')} for k,v in planes.items()},
        'sources':[{k:s[k] for k in ['id','author','captured','position']} for s in meta.values()],
        'uncertainty':spec['uncertainty']
    }
    (a.output/'house.json').write_text(json.dumps(model,ensure_ascii=False,indent=1),encoding='utf8')
    print('Eye',round(eye,3),'m;',len(tiles),'photo patches;',
          len(evidence),'tracks;',len(views),'comparison views')
    for k,(q,error) in evidence.items():print(k,np.round(points[k],2),np.round(error,1))


if __name__=='__main__':
    main()
