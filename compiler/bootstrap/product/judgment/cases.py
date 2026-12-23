"""Host fixtures. No hidden preference in the candidate generator."""
from pathlib import Path
import sys,re
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from session.decisions import evaluate
from session.preview import materialize

# Each entry calls the real business functions. The last probe checks an invariant.
CASES=[
    ("会员运费要下调。不同订单金额都可能是免邮起点，普通用户规则保持原样。",
     "module rates pub fn member(n: U64)->U64{if n < 60 {return 6} return 0} pub fn regular(n: U64)->U64{return 9}",
     ["rates.member(10)","rates.member(20)","rates.member(30)","rates.member(40)","rates.member(50)","rates.regular(30)"],
     ["会员订单 10 元的运费","会员订单 20 元的运费","会员订单 30 元的运费","会员订单 40 元的运费","会员订单 50 元的运费","普通订单 30 元的运费"],
     [[("rates","60",str(v))] for v in (10,20,30,40,50)]+[[("rates","9","8")]],
     [("普通运费不变",lambda a,b:a[-1]==b[-1])]),
    ("高峰期把某个处理环节的限额提高到 12，保持其他环节不变。没有指定目标函数。",
     "module rates pub fn pack(n: U64)->U64{return 3} pub fn sort(n: U64)->U64{return 4} pub fn send(n: U64)->U64{return 5} pub fn scan(n: U64)->U64{return 6}",
     ["rates.pack(1)","rates.sort(1)","rates.send(1)","rates.scan(1)","rates.pack(1) + rates.sort(1)"],
     ["打包限额","分拣限额","发货限额","扫码限额","打包和分拣合计限额"],
     [[("rates",str(v),"12")] for v in (3,4,5,6)]+[[("rates","3","12"),("rates","4","12")]],
     [("只增加一个环节",lambda a,b:sum(x!=y for x,y in zip(a[:4],b[:4]))==1)]),
    ("把顾客支付的服务费在商家和平台间重分，顾客支付总额不变。平台至少留 2 元。",
     "module rates pub fn seller(n: U64)->U64{return 9}",
     ["rates.seller(1)","reserve.platform(1)","rates.seller(1) + reserve.platform(1)"],
     ["商家分成","平台分成","顾客支付总额"],
     [[("rates","9",str(a)),("reserve","1",str(b))] for a,b in [(2,8),(3,7),(4,6),(6,4),(7,3),(8,2),(10,0),(4,5)]],
     [("总额守恒",lambda a,b:a[2]==b[2]),("平台最低分成",lambda a,b:b[1]>=2)]),
    ("调整试用期结束后的每日下载次数，老客户额度不变。宽限天数和新上限都需要确定。",
     "module rates pub fn quota(day: U64)->U64{if day < 8 {return 20} return 5} pub fn legacy(n: U64)->U64{return 30}",
     ["rates.quota(8)","rates.quota(10)","rates.quota(12)","rates.quota(15)","rates.legacy(1)"],
     ["第 8 天的下载上限","第 10 天的下载上限","第 12 天的下载上限","第 15 天的下载上限","老客户下载上限"],
     [[("rates","8",str(a)),("rates","5",str(b))] for a in (9,11,14) for b in (6,12)]+[[("rates","30","15")]],
     [("老客户额度不变",lambda a,b:a[-1]==b[-1])])
]


def make(i,root,cli):
    request,lib,expr,labels,changes,rules=CASES[i]
    probes=[(str(j),l) for j,l in enumerate(labels)]
    app="module app import rates import reserve pub fn start()->U64{val option = arg(0) "+" ".join(
        f"if byte(option, 0) == {48+j} {{return {e}}}" for j,e in enumerate(expr))+" return 63}"
    files={"app":app,"rates":lib,"reserve":"module reserve pub fn platform(n: U64)->U64{return 1}"}
    materialize(root,tuple((k,v.encode()) for k,v in files.items()))
    def change(path,old,new):
        pos,=[m.start() for m in re.finditer(r"\b"+old+r"\b",files[path])]
        return path,pos,old,new
    edits=[[change(*a) for a in row] for row in changes]
    edits.append([("rates",0,"module","oops")])
    return evaluate(cli,root,files,"app.start",edits,probes,rules,trusted=True)
