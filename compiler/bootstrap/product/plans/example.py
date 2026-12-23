"""Static, read-only rendering of a recorded revision. No active approval controls."""
from html import escape
import json
from pathlib import Path
here=Path(__file__).resolve().parent
record=next(r for r in map(json.loads,(here/"trials.jsonl").read_text().splitlines()) if r["key"]=="4/0/short")
assert [t["event"] for t in record["turns"]]==["revise","approve"]
print("""<!doctype html><html lang="zh-CN"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Tenon · 审阅一次跨文件改名</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f5f6f1;color:#20352d;font:16px/1.6 system-ui,sans-serif}
main{margin:auto;max-width:980px;padding:40px 5%}header{border-top:4px solid #146752;padding-top:18px}
h1{font-size:clamp(24px,5vw,40px);margin:14px 0}h2{font-size:22px;margin:6px 0}
small{color:#476a60;font-weight:600}section{background:white;border:1px solid #d3e0db;padding:22px;border-radius:12px;margin:24px 0}
blockquote{margin:16px 0;border-left:3px solid #c2d7ce;padding-left:16px;white-space:pre-wrap}
code,pre{font:14px/1.6 ui-monospace,monospace;overflow-wrap:anywhere;white-space:pre-wrap}
pre{padding:10px 12px;margin:2px 0;background:#f4f6f5}pre.del{background:#fff0ed;color:#843125}
pre.add{background:#e5f6ee;color:#075742}summary{cursor:pointer;margin-top:16px}
b{color:#16634e}details{margin-top:20px}p{overflow-wrap:anywhere}
</style><main><header><small>TENON　/　0.2　/　MS-077</small>
<h1>同一函数，两次审阅</h1>真实 Small 提案与模拟用户事件回放。仅展示已归档记录，未写入工作树。</header>""")
for i,t in enumerate(record["turns"]):
    d=t["document"]
    op,=d["operations"]
    assert op["op"]=="rename" and d["sampleEqual"]
    print("<section><small>版本",i+1," · ",["已撤回","模拟确认，交付文件集"][i],"</small>")
    print("<h2><code>",escape(op["target"]),"</code> → <b>",escape(op["args"][0]),"</b></h2>")
    print("<blockquote>",escape(d["request"]),"</blockquote>")
    print("<p>入口 <code>",escape(d["entry"]),"</code>　修改",len(d["changes"]),"个文件　其余文件保持原样</p>")
    for c in d["changes"]:
        print("<p><strong>",escape(c["file"]),"</strong></p>")
        for line in c["diff"][2:]:
            cls={"-":"del","+":"add"}.get(line[0],"")
            print(f'<pre class="{cls}">{escape(line.rstrip())}</pre>')
    print("<p><b>冷编译与预览生成的 C 一致。</b>本次无参数运行前后退出码均为",d["sample"][1][0],"，标准输出与错误输出一致。这不能证明其他输入下的行为。</p>")
    print("<details><summary>查看快照、确认编号与完整 JSON</summary><pre>",escape(json.dumps(d,ensure_ascii=False,indent=2)),"</pre></details></section>")
print("</main></html>")
