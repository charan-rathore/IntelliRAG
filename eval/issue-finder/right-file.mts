import { readFileSync } from "node:fs";
const S = await import("../../web/src/lib/rag/issue-scout.ts"), R = await import("../../web/src/lib/rag/repo-definitions.server.ts");
for (const r of ["kivy/kivy","django/django","scikit-learn/scikit-learn","sveltejs/svelte","microsoft/vscode"]) { const [o,n]=r.split("/"); const t=performance.now(); const x=await R.repoDefinitions(o,n,"main")??await R.repoDefinitions(o,n,"master"); console.log(r, x?"read":"fell back", ((performance.now()-t)/1000).toFixed(1)+"s", Math.round(process.memoryUsage().rss/1e6)+"MB"); }
const all=JSON.parse(readFileSync("/tmp/mt/moatless/evaluation/swebench_lite_all_evaluations.json","utf8"));
const at:any={django:["django","e7fd69d051eaa67cb17f172a39b57253e9cb831a"],pytest:["pytest-dev","10ca84ffc56c2dd2d9dc4bd71b7b898e083500cd"],"scikit-learn":["scikit-learn","b90661d6a46aa3619d3eec94d5281f5888add501"],sphinx:["sphinx-doc","752d3285d250bbaf673cff25e83f03f247502021"]};
const T:any={names:[0,0,0],code:[0,0,0]};let n=0;const per:any={};
for(const k in at){const files=readFileSync(`/tmp/swe/${k}.files`,"utf8").trim().split("\n"),code=await R.repoDefinitions(at[k][0],k,at[k][1]);if(!code){console.log("no archive",k);continue;}
 for(const r of all){if(r.repo.split("/")[1]!==k)continue;n++;per[k]??=[0,0,0];per[k][0]++;const gold=new Set([...r.golden_patch.matchAll(/^\+\+\+ b\/(.+)$/gm)].map((m:any)=>m[1])),L=r.problem_statement.split("\n"),iss={title:L[0],body:L.slice(1).join("\n")};
  const a=S.locateFiles(iss,files),b=S.leadsFromCode(iss,a,code);for(const [w,l] of [["names",a],["code",b]] as any){const i=l.findIndex((x:any)=>gold.has(x.path));if(i===0){T[w][0]++;per[k][w==="names"?1:2]++;}if(i>=0&&i<3)T[w][1]++;if(i>=0)T[w][2]++;}}}
console.log(n,"bugs; first / top 3 / top 5");for(const w of ["names","code"])console.log(w,T[w].map((v:number)=>`${v} (${(v/n*100).toFixed(1)}%)`).join(" "));console.log("per project [n, first by names, first by code]",per);
