import type { Details } from "./statement";
import type { TestCase } from "./practice";

export function slug(language: string) {
  return ({ "C++":"cpp", Python:"python", Python3:"python3", Java:"java" } as Record<string,string>)[language];
}

function argumentsFor(input: string, count: number) {
  const rows = input.trim().split(/\r?\n/).map(line=>line.replace(/^\s*\w+\s*=\s*/,""));
  if (rows.length !== count) throw Error("請將每個參數分行輸入，每行一個 JSON 值。");
  return rows.map(line=>JSON.parse(line));
}

function literal(value: unknown, kind: string, cpp: boolean): string {
  if (kind.endsWith("[]") && Array.isArray(value)) {
    return "{" + value.map(v=>literal(v,kind.slice(0,-2),cpp)).join(",") + "}";
  }
  if (kind === "string" && typeof value === "string") return JSON.stringify(value);
  if (kind === "character" && typeof value==="string" && value.length===1) {
    return "'" + JSON.stringify(value).slice(1,-1).replace(/'/g,"\\'") + "'";
  }
  if (kind === "boolean" && typeof value === "boolean") return String(value);
  if (["integer","long","double"].includes(kind) && typeof value === "number" && Number.isFinite(value)) {
    if (kind !== "double" && !Number.isSafeInteger(value)) throw Error("請改用標準輸入模式處理大整數。");
    return String(value) + (kind === "long" ? (cpp ? "LL":"L") : "");
  }
  throw Error("目前的函式轉接支援數字、字串、布林和陣列。請改用標準輸入模式處理其他型別。");
}

function typeName(type:string,cpp:boolean):string {
  if (type.endsWith("[]")) {
    const inner = typeName(type.slice(0,-2),cpp);
    return cpp ? "vector<"+inner+">" : inner+"[]";
  }
  const names:Record<string,string> = {integer:"int",long:cpp?"long long":"long",double:"double",character:"char",string:cpp?"string":"String",boolean:cpp?"bool":"boolean"};
  if (!Object.prototype.hasOwnProperty.call(names,type)) throw Error("此簽名需要自行撰寫標準輸入轉接。");
  return names[type];
}

const javaPrint = "static String render(Object o){\n    if (o != null && o.getClass().isArray()) {\n        StringJoiner j=new StringJoiner(\",\", \"[\", \"]\");\n        for(int i=0;i<java.lang.reflect.Array.getLength(o);i++)\n            j.add(render(java.lang.reflect.Array.get(o,i)));\n        return j.toString();\n    }\n    if(o instanceof String || o instanceof Character)\n        return \"\\\"\" + o.toString().replace(\"\\\\\",\"\\\\\\\\\").replace(\"\\\"\",\"\\\\\\\"\") + \"\\\"\";\n    return String.valueOf(o);\n}";
const cppPrint = "template<class T> void render(const T& x){\n    if constexpr (is_same_v<T,string>) cout<<quoted(x);\n    else if constexpr (is_same_v<T,char>) cout<<quoted(string(1,x));\n    else if constexpr (is_arithmetic_v<T>) cout<<boolalpha<<setprecision(15)<<x;\n    else {cout<<\"[\"; bool first=true; for(const auto &v:x){if(!first)cout<<\",\";first=false;render(v);} cout<<\"]\";}\n}";

export function adapt(language: string, source: string, tests: TestCase[] | undefined, info?: Details) {
  const meta=info?.signature;
  if (!meta?.params || !meta.name || !/^[A-Za-z_]\w*$/.test(meta.name)) throw Error("找不到可呼叫的 LeetCode 函式簽名。");
  const python=language.startsWith("Python"), cpp=language==="C++";
  const rows=tests ?? [];
  const ready=rows.map(t=>argumentsFor(t.input,meta.params!.length));
  const args=meta.params.map((_,i)=>"arg"+i).join(",");
  const method=meta.name;
  const cases=rows.map((row,i)=>({...row,input:String(i)+"\n"}));
  let code:string;
  if (python) {
    code="from __future__ import annotations\nfrom typing import *\n"+source+"\n"+
      "import json\nargs=json.loads("+JSON.stringify(JSON.stringify(ready))+")[int(input())]\n"+
      "print(json.dumps(Solution()."+method+"(*args),ensure_ascii=False,separators=(',',':')))";
  } else {
    const bodies=ready.map((values,i)=>{
      const decl=values.map((v,j)=>{
        const type=meta.params![j].type;
        return typeName(type,cpp)+" arg"+j+" = "+literal(v,type,cpp)+";";
      }).join("\n");
      const call=cpp ? "render(Solution()."+method+"("+args+"));" :
        "System.out.print(render(new Solution()."+method+"("+args+")));";
      return "case "+i+": {\n"+decl+"\n"+call+"\nbreak; }";
    }).join("\n");
    code=cpp ? "#include <bits/stdc++.h>\nusing namespace std;\n"+source+"\n"+cppPrint+"\nint main(){ int i; cin>>i; switch(i){\n"+bodies+"\n}}"
      : "import java.util.*;\n"+source.replace(/\bpublic\s+class\s+Solution\b/,"class Solution")+
      "\npublic class Main {\n"+javaPrint+"\npublic static void main(String[] args){int i=new Scanner(System.in).nextInt();switch(i){\n"+bodies+"\n}}}";
  }
  return {code,cases:tests ? cases : undefined};
}
