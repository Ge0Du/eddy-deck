"""Put a cold plate (+ fittings) under an inverter board model, both STEP->GLB exports in CAD mm.
Usage: mount_plate.py boards.glb plate.glb fittings.glb out.glb cx cy ztop
The plate is turned so its thin axis is vertical and its long axis is along X, fittings pointing down,
then centred under (cx, cy) with its top face at ztop."""
import sys, numpy as np, trimesh
bp, pp, fp, out = sys.argv[1:5]; cx, cy, zt = map(float, sys.argv[5:8])  # add --fittings to keep the coolant fittings
B = trimesh.load(bp); P = trimesh.load(pp); F = trimesh.load(fp)
pm = P.to_geometry() if hasattr(P, 'to_geometry') else P.dump(concatenate=True)
ext = pm.bounds[1] - pm.bounds[0]; order = np.argsort(ext)  # thin, mid, long
R = np.zeros((3, 3)); R[0, order[2]] = 1; R[1, order[1]] = 1; R[2, order[0]] = 1   # rows: new x,y,z
if np.linalg.det(R) < 0: R[1] *= -1
M = np.eye(4); M[:3, :3] = R
c0 = pm.bounds.mean(0)
fm = F.to_geometry() if hasattr(F, 'to_geometry') else F.dump(concatenate=True)
fc = R @ (fm.bounds.mean(0) - c0)
if fc[2] > 0:  # fittings must point away from the boards
    M[:3, :3] = np.diag([1, -1, -1]) @ R
T = np.eye(4); T[:3, 3] = -c0; M = M @ T
top = trimesh.transform_points(pm.vertices, M)[:, 2].max()
ctr = trimesh.transform_points(pm.vertices, M)[:, :2]; ctr = (ctr.min(0) + ctr.max(0)) / 2
S = np.eye(4); S[:3, 3] = [cx - ctr[0], cy - ctr[1], zt - top]; M = S @ M
scene = B if isinstance(B, trimesh.Scene) else trimesh.Scene(B)
for tag, src in (('plate', P),) + ((('fit', F),) if '--fittings' in sys.argv else ()):
    for name, g in (src.geometry.items() if isinstance(src, trimesh.Scene) else [('m', src)]):
        g = g.copy(); g.apply_transform(M)
        if tag == 'plate':  # aluminium plate, a touch darker than the default part grey so it reads as a separate piece
            g.visual = trimesh.visual.TextureVisuals(material=trimesh.visual.material.PBRMaterial(
                baseColorFactor=[150, 156, 166, 255], metallicFactor=0.5, roughnessFactor=0.45, doubleSided=True))
        scene.add_geometry(g, node_name=f'{tag}_{name}')
print('bounds', np.round(scene.bounds, 1))
scene.export(out)
