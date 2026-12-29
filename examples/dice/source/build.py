"""Build with the CourseForge Data Chart 0.2.0 renderer and its original share math."""
import json, sys
from itertools import product
from pathlib import Path
import importlib.util
root=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("chart_builder",root/"scripts"/"build.py")
builder=importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)
data=json.loads((root/"work.json").read_text(encoding="utf-8"),object_pairs_hook=builder.unique)
model=builder.normalize(data)
pairs=list(product(range(1,7),repeat=2))
expected=[(str(k),sum(x+y==k for x,y in pairs)) for k in range(2,13)]
if [(r["label"],r["ticks"]) for r in model["rows"]]!=expected or model.get('denominator')!='visible' or model["digits"]!=0:
    raise ValueError("请逐行核对 36 对有序结果、筛选后分母和整数计数。")
out=Path(sys.argv[1]) if len(sys.argv)>1 else root.parent/"index.html"
out.write_text(builder.build(data),encoding="utf-8")
print(out)
