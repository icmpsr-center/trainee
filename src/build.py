"""Assemble index.html and teach.html from the shell + JS sources.
Usage: python3 -I build.py SRC_DIR SHELL_HEAD SHELL_TAIL OUT_DIR"""
import sys, os
src, head_p, tail_p, out = sys.argv[1:5]
rd = lambda p: open(p, encoding="utf-8").read()
head, tail = rd(head_p), rd(tail_p)
extra = rd(os.path.join(src, "cp.css")) + "\n" + rd(os.path.join(src, "extra.css"))
SBJS = '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/dist/umd/supabase.min.js"></script>\n'
head = head.replace("</style>", extra + "</style>", 1).replace("</head>", SBJS + "</head>", 1)
common = rd(os.path.join(src, "00_icons.js")) + "\n" + rd(os.path.join(src, "10_core.js")) + "\n" + rd(os.path.join(src, "15_cp.js")) + "\n"

def page(js_file, title=None, brand=None):
    h = head
    if title:
        h = h.replace("<title>بوابة المتدرّب · ICMPSR</title>", f"<title>{title}</title>")
    return h + "<script>\n{\n" + common + rd(os.path.join(src, js_file)) + "\n}\n</script>" + tail

open(os.path.join(out, "index.html"), "w", encoding="utf-8").write(page("20_trainee.js"))
if os.path.exists(os.path.join(src, "30_teach.js")):
    t = page("30_teach.js", "لوحة المحاضر · بوابة المتدرّب · ICMPSR")
    open(os.path.join(out, "teach.html"), "w", encoding="utf-8").write(t)
print("built")
