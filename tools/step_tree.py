"""List the component tree of a STEP assembly (names + leaf bbox). Usage: step_tree.py in.step [depth]"""
import sys
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TDocStd import TDocStd_Document
from OCP.TCollection import TCollection_ExtendedString
from OCP.XCAFDoc import XCAFDoc_DocumentTool
from OCP.TDF import TDF_Label, TDF_ChildIterator
from OCP.TDataStd import TDataStd_Name
from OCP.TopLoc import TopLoc_Location
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
from collections import Counter
doc = TDocStd_Document(TCollection_ExtendedString("doc"))
r = STEPCAFControl_Reader(); r.SetNameMode(True); assert r.ReadFile(sys.argv[1]) == 1; r.Transfer(doc)
st = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main())
maxd = int(sys.argv[2]) if len(sys.argv) > 2 else 2
def nm(l):
    a = TDataStd_Name(); return a.Get().ToExtString() if l.FindAttribute(TDataStd_Name.GetID_s(), a) else '?'
cnt = Counter()
def walk(lab, loc, d):
    if d <= maxd:
        sh = st.GetShape_s(lab).Moved(loc); bb = Bnd_Box(); BRepBndLib.Add_s(sh, bb, True)
        s = '' if bb.IsVoid() else ' [%.0f %.0f %.0f]' % tuple(b - a for a, b in zip(bb.CornerMin().Coord(), bb.CornerMax().Coord()))
        cnt[('  ' * d) + nm(lab) + s] += 1
    if not st.IsAssembly_s(lab): return
    it = TDF_ChildIterator(lab, False)
    while it.More():
        c = it.Value(); it.Next()
        if not st.IsComponent_s(c): continue
        ref = TDF_Label(); st.GetReferredShape_s(c, ref)
        walk(ref, loc.Multiplied(st.GetLocation_s(c)), d + 1)
it = TDF_ChildIterator(st.BaseLabel(), False)
while it.More():
    l = it.Value(); it.Next()
    if st.IsFree_s(l): walk(l, TopLoc_Location(), 0)
for k, v in cnt.items(): print(k, '×%d' % v if v > 1 else '')
