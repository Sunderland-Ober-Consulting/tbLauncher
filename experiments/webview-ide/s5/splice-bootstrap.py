import sys, re, os
js_path, twin_path = sys.argv[1], sys.argv[2]
js = open(js_path, encoding="utf-8").read().rstrip("\n").split("\n")
# the bootstrap's "// @TB-STD@" line: tb-std.js (beside it), a function body over tb, run there
std_path = os.path.join(os.path.dirname(os.path.abspath(js_path)), "tb-std.js")
marks = [i for i, l in enumerate(js) if l.strip() == "// @TB-STD@"]
if marks:
    assert len(marks) == 1
    pad = js[marks[0]][: len(js[marks[0]]) - len(js[marks[0]].lstrip())]
    std = open(std_path, encoding="utf-8").read().rstrip("\n").split("\n")
    js[marks[0] : marks[0] + 1] = [pad + "// tb.page and tb.ide: tb-std.js"] + [pad + "((tb) => {"] + std + [pad + "})(tb);"]
twin = open(twin_path, encoding="utf-8", newline="").read().replace("\r\n", "\n")
lines = []
for l in js:
    assert "</script" not in l
    lines.append('        b.Append "' + l.replace('"', '""') + '" & vbLf')
start = twin.index("        '@BOOTSTRAP@\n") if "'@BOOTSTRAP@" in twin else None
if start is None:
    # re-splice: replace the lines between the opening Append and the closing one
    m = re.search(r'(<script>"" & vbLf\n|<script>" & vbLf\n)(.*?)(        b\.Append "</script>")', twin, re.S)
    twin = twin[: m.start(2)] + "\n".join(lines) + "\n" + twin[m.start(3):]
else:
    twin = twin.replace("        '@BOOTSTRAP@\n", "\n".join(lines) + "\n")
open(twin_path, "w", encoding="utf-8", newline="\r\n").write(twin)
