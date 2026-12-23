import { readFileSync, readdirSync } from "node:fs";
const { rankIssues, locateFiles, issuesFixedBy } = await import("../../web/src/lib/rag/issue-scout.ts");
const { toScoutIssue } = await import("../../web/src/lib/rag/issue-scout.server.ts");
const refs=(pr:any)=>{const t=`${pr.title}\n${pr.body??""}`;return new Set([...t.matchAll(/\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?|refs?|addresses|issue|for)\b[:\s]*(?:https:\/\/github\.com\/[^\s/]+\/[^\s/]+\/issues\/|#)(\d+)/gi)].map(m=>+m[1]!));};
let picks=0,taken=0;
for(const f of readdirSync("/tmp/scout").filter(f=>f.endsWith(".i"))){
  const AFTER=process.argv[2]==='after';const iss=JSON.parse(readFileSync(`/tmp/scout/${f}`,"utf8")).items.map(toScoutIssue), prs=JSON.parse(readFileSync(`/tmp/scout/${f.slice(0,-1)}p`,"utf8")).items;
  const by=new Map<number,number>();for(const p of prs)for(const n of refs(p))by.set(n,p.number);
  const fx=new Map<number,any>();for(const p of prs)for(const n of issuesFixedBy(p))fx.set(n,{number:p.number,url:''});const top=rankIssues(AFTER?iss.map((i:any)=>({...i,openFix:fx.get(i.number)})):iss,null,{}).filter((s:any)=>s.pickable).slice(0,5);
  const t=top.filter((s:any)=>by.has(s.issue.number));picks+=top.length;taken+=t.length;
  console.log(f.padEnd(32),`${t.length}/${top.length} already have an open PR`,t.map((s:any)=>`#${s.issue.number}->PR#${by.get(s.issue.number)}`).join(" "));
}
console.log(`TOTAL ${taken} of ${picks} picks`);
