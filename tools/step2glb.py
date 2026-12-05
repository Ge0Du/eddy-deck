"""STEP -> GLB with per-solid colors (via XCAF). Usage: step2glb.py in.step out.glb [lin_defl_mm]"""
import sys, numpy as np, trimesh
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TDocStd import TDocStd_Document
from OCP.TCollection import TCollection_ExtendedString
from OCP.XCAFDoc import XCAFDoc_DocumentTool, XCAFDoc_ColorType
from OCP.TDF import TDF_Label, TDF_ChildIterator
from OCP.Quantity import Quantity_Color
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.TopExp import TopExp_Explorer
from OCP.TopAbs import TopAbs_FACE, TopAbs_SOLID, TopAbs_REVERSED
from OCP.TopoDS import TopoDS
from OCP.BRep import BRep_Tool
from OCP.TopLoc import TopLoc_Location
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib

inp, out = sys.argv[1], sys.argv[2]
defl = float(sys.argv[3]) if len(sys.argv) > 3 else 0.3

doc = TDocStd_Document(TCollection_ExtendedString("doc"))
r = STEPCAFControl_Reader(); r.SetColorMode(True); r.SetNameMode(True)
assert r.ReadFile(inp) == 1, "read failed"
r.Transfer(doc)
st = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
ct = XCAFDoc_DocumentTool.ColorTool_s(doc.Main())

def color_of(shape):
    c = Quantity_Color()
    for t in (XCAFDoc_ColorType.XCAFDoc_ColorSurf, XCAFDoc_ColorType.XCAFDoc_ColorGen):
        if ct.GetColor(shape, t, c):
            return (c.Red(), c.Green(), c.Blue())
    lab = TDF_Label()
    if st.Search(shape, lab, True, True, True):
        for t in (XCAFDoc_ColorType.XCAFDoc_ColorSurf, XCAFDoc_ColorType.XCAFDoc_ColorGen):
            try:
                if ct.GetColor_s(lab, t, c):
                    return (c.Red(), c.Green(), c.Blue())
            except Exception:
                return None
    return None

from OCP.TopoDS import TopoDS_Compound
from OCP.BRep import BRep_Builder
b = BRep_Builder(); comp = TopoDS_Compound(); b.MakeCompound(comp)
import os, re, json
from OCP.TDataStd import TDataStd_Name
from OCP.TopLoc import TopLoc_Location
def nm(l):
    a = TDataStd_Name(); return a.Get().ToExtString() if l.FindAttribute(TDataStd_Name.GetID_s(), a) else ''
KEEP = re.compile(os.environ['KEEP']) if os.environ.get('KEEP') else None   # regex on top-level component names
RECOL = json.loads(os.environ.get('RECOLOR', '[]'))                          # [[regex, [r,g,b]], ...]
override = {}  # solid TShape -> colour
it = TDF_ChildIterator(st.BaseLabel(), False)
while it.More():
    lab = it.Value(); it.Next()
    if not (st.IsFree_s(lab) and st.IsShape_s(lab)): continue
    if not KEEP: b.Add(comp, st.GetShape_s(lab)); continue
    ci = TDF_ChildIterator(lab, False)
    while ci.More():
        c = ci.Value(); ci.Next()
        if not st.IsComponent_s(c): continue
        ref = TDF_Label(); st.GetReferredShape_s(c, ref); name = nm(ref)
        if not KEEP.search(name): continue
        sh = st.GetShape_s(ref).Moved(st.GetLocation_s(c))
        for rx, col in RECOL:
            if re.search(rx, name):
                e = TopExp_Explorer(sh, TopAbs_SOLID)
                while e.More(): override[len(override)] = (e.Current(), tuple(col)); e.Next()
                break
        b.Add(comp, sh)

box = Bnd_Box(); BRepBndLib.Add_s(comp, box)
p0, p1 = box.CornerMin(), box.CornerMax(); x0, y0, z0, x1, y1, z1 = p0.X(), p0.Y(), p0.Z(), p1.X(), p1.Y(), p1.Z()
print("bbox mm:", round(x1 - x0, 1), round(y1 - y0, 1), round(z1 - z0, 1))
BRepMesh_IncrementalMesh(comp, defl, False, 0.5, True)

groups = {}  # color -> (verts list, faces list, offset)
def add_face(face, col):
    loc = TopLoc_Location()
    tri = BRep_Tool.Triangulation_s(face, loc)
    if tri is None: return
    trsf = loc.Transformation()
    n = tri.NbNodes()
    V = np.empty((n, 3))
    for k in range(1, n + 1):
        p = tri.Node(k).Transformed(trsf); V[k - 1] = (p.X(), p.Y(), p.Z())
    F = np.empty((tri.NbTriangles(), 3), dtype=np.int64)
    rev = face.Orientation() == TopAbs_REVERSED
    for k in range(1, tri.NbTriangles() + 1):
        a, bb, c = tri.Triangle(k).Get()
        F[k - 1] = (a - 1, c - 1, bb - 1) if rev else (a - 1, bb - 1, c - 1)
    g = groups.setdefault(col, [[], [], 0])
    g[0].append(V); g[1].append(F + g[2]); g[2] += n

exp = TopExp_Explorer(comp, TopAbs_SOLID)
seen_faces = 0
solids = []
while exp.More():
    solids.append(TopoDS.Solid(exp.Current())); exp.Next()
targets = solids if solids else [comp]
for s in targets:
    scol = color_of(s)
    oc = next((c for (so, c) in override.values() if so.IsSame(s)), None)
    fe = TopExp_Explorer(s, TopAbs_FACE)
    while fe.More():
        f = TopoDS.Face(fe.Current())
        col = oc or color_of(f) or scol or (0.62, 0.64, 0.68)
        col = tuple(round(x, 2) for x in col)
        add_face(f, col); seen_faces += 1; fe.Next()

scene = trimesh.Scene()
tot = 0
for col, (Vs, Fs, _) in groups.items():
    m = trimesh.Trimesh(np.vstack(Vs), np.vstack(Fs), process=True)
    m.merge_vertices()
    rgba = [int(c * 255) for c in col] + [255]
    m.visual = trimesh.visual.ColorVisuals(m, face_colors=np.tile(rgba, (len(m.faces), 1)))
    # use PBR material instead of face colors to keep file small
    m.visual = trimesh.visual.TextureVisuals(material=trimesh.visual.material.PBRMaterial(
        baseColorFactor=rgba, metallicFactor=0.35, roughnessFactor=0.55, doubleSided=True))
    scene.add_geometry(m, node_name="c_%02x%02x%02x" % tuple(rgba[:3]))
    tot += len(m.faces)
print("faces", seen_faces, "tris", tot, "colors", len(groups))
scene.export(out)
