import json,re,subprocess,time
from urllib.parse import urlparse
Y=json.load(open('/tmp/gsoc.json')); names=[{x['name'].lower() for x in o} for o in Y]; last=[0]
def search(kind,q,n,*a):
    for t in range(4):
        time.sleep(max(0,2.15-(time.time()-last[0]))); last[0]=time.time()
        r=subprocess.run(['gh','api','-X','GET','search/'+kind,'-f','q='+q,'-f',f'per_page={n}',*a],capture_output=True,text=True)
        if r.returncode==0: return json.loads(r.stdout)
        if 'rate limit' in (r.stderr+r.stdout).lower(): time.sleep(30); continue
        return None
host=lambda u:(urlparse(u if '//' in u else 'https://'+u).hostname or '').replace('www.','')
root=lambda h:'.'.join(h.split('.')[-2:])
SHARED={'github.io','github.com','readthedocs.io','gitlab.io','google.com','wordpress.com','org.uk'}
bot=re.compile(r'\[bot\]|bot$|^app/|dependabot|renovate|weblate|copybara|gardener',re.I)
out=[]
for x in Y[0]:
    years=1+sum(x['name'].lower() in n for n in names[1:])
    text=' '.join([x['website_url'] or '',x['ideas_list_url'] or '',x['description_html'],json.dumps(x['contact_links'])])
    links=[m for m in re.findall(r'github\.com/(?:orgs/)?([\w-]+)(?:/([\w.-]+))?',text) if m[0] not in('sponsors','topics','orgs')]+[(m,'') for m in re.findall(r'https?://([\w-]+)\.github\.io',text)]
    h=host(x['website_url'] or ''); parts=h.split('.'); nm=re.sub(r'\(.*?\)|foundation|project|organi[sz]ation|the ','',x['name'],flags=re.I).strip()
    cands=[(a,'linked') for a,_ in links[:2]]+[(c,'guess') for c in [parts[-2] if len(parts)>1 else '',re.sub(r'[^\w]','',nm),re.sub(r'[^\w]+','-',nm).strip('-')] if len(c)>1]
    login=how=None; repos=[]; tried=set()
    for c,w in cands:
        c=c.lower()
        if c in tried: continue
        tried.add(c); r=search('repositories',f'user:{c} archived:false',30,'-f','sort=stars')
        if not r or not r['items']: continue
        same=[i for i in r['items'] if root(host(i.get('homepage') or 'x.x'))==root(h) and root(h) not in SHARED]
        if w=='linked' or same: login=r['items'][0]['owner']['login'];how='linked' if w=='linked' else 'same site';repos=r['items'];break
    row=dict(name=x['name'],slug=x['slug'],about=x['tagline'],tech=x['tech_tags'],topics=x['topic_tags'],cats=x['categories'],ideas=x['ideas_list_url'],site=x['website_url'],years=years,login=login,how=how)
    fresh=[i for i in repos if i['pushed_at']>'2026-11-20' and not re.search(r'website|\.github|awesome|docs?$|\.io$|gsoc',i['name'],re.I)]
    named=[f'{a}/{b}'.lower() for a,b in links if b]
    fresh.sort(key=lambda i:(i['full_name'].lower() not in named,-i['stargazers_count']))
    row['repos']=[]
    for i in fresh[:2]:
        f=i['full_name']; m=search('issues',f'repo:{f} is:pr is:merged merged:>=2026-10-25',100)
        o=[p for p in (m or {}).get('items',[]) if p['author_association'] in('CONTRIBUTOR','NONE','FIRST_TIME_CONTRIBUTOR','FIRST_TIMER') and not bot.search(p['user']['login'])]
        row['repos'].append(dict(repo=f,about=i['description'],lang=i['language'],stars=i['stargazers_count'],labels=None,merged=(m or {}).get('total_count'),outside=len(o),people=len({p['user']['login'] for p in o})))
    out.append(row); json.dump(out,open('/tmp/orgs/orgs.json','w'))
print('done',len(out),sum(bool(r['login']) for r in out),sum(bool(r['repos']) for r in out))
