"""Check the delivered static files against the original commit. Run in the repo root."""
import json
import re
import subprocess
import xml.etree.ElementTree as ET
from collections import Counter, deque
from html.parser import HTMLParser
from http.server import SimpleHTTPRequestHandler
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit

from bs4 import BeautifulSoup as Soup

ROOT = Path(__file__).resolve().parents[1]
AUDIT = ROOT / '.astra'
BASE = 'https://convoshelf.com/'
old = json.loads((AUDIT/'baseline.json').read_text())
before = old['commit']
errors = []
metrics = Counter()


def check(ok, text):
    if not ok:
        errors.append(text)


def original(path):
    return subprocess.check_output(['git','-C',str(ROOT),'show',before+':'+path],text=True)


def url(path):
    return '/'+str(path.relative_to(ROOT)).removesuffix('index.html')


def local(source, ref):
    target = urlsplit(urljoin(urljoin(BASE,source),ref))
    if target.netloc not in ('convoshelf.com','www.convoshelf.com') or target.scheme not in ('http','https'):
        return None, ''
    return unquote(target.path) or '/', unquote(target.fragment)


def protected(href):
    return urlsplit(href).hostname in {'polar.sh','buy.polar.sh','checkout.polar.sh','chromewebstore.google.com','chrome.google.com','microsoftedge.microsoft.com','addons.mozilla.org'}


class StoreLinks(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.values=set()
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        value=dict(attrs).get('href','')
        if tag=='a' and protected(value):
            match=re.search(r"""\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))""",self.get_starttag_text(),re.I)
            self.values.add(next(v for v in match.groups() if v is not None))


def graph_depth(edges):
    depth={'/':0}
    queue=deque(['/'])
    while queue:
        src=queue.popleft()
        for dest in edges.get(src,()):
            if dest not in depth:
                depth[dest]=depth[src]+1
                queue.append(dest)
    return depth


def crawl():
    files=sorted(p for p in ROOT.rglob('*.html') if not any(s.startswith('.') for s in p.relative_to(ROOT).parts))
    current=[str(p.relative_to(ROOT)) for p in files]
    routes=sorted(n.text for n in ET.parse(ROOT/'sitemap.xml').findall('.//{*}loc'))
    for kind,now in [('html',current),('sitemap',routes)]:
        missing=set(old[kind])-set(now)
        check(not missing,f'{kind} missing {sorted(missing)}')
    (AUDIT/'after.json').write_text(json.dumps({'html':current,'sitemap':routes},indent=2)+'\n')
    docs={}; edges={}; oldstores=set(); newstores=set(); rawold=set(); rawnew=set()
    for path in files:
        if path.name.startswith('google'): continue
        rel=str(path.relative_to(ROOT)); raw=path.read_text()
        prior=original(rel) if rel in old['html'] else ''
        a=Soup(prior,'html.parser'); b=Soup(raw,'html.parser'); u=url(path)
        docs[u]=b
        check(len(b.select('h1'))==1,f'{u} H1')
        check(not b.select('style'),f'{u} inline style block')
        check(bool(b.select_one('link[rel="stylesheet"][href="/assets/css/site.css?v=20261130"]')),f'{u} shared CSS')
        check({t['id'] for t in a.select('[id]')} <= {t['id'] for t in b.select('[id]')},f'{u} lost original fragment')
        if u in ['/pro/','/bye.html']:
            code=lambda dom: [x.string for x in dom.select('script:not([src]):not([type])')]
            check(code(a)==code(b),f'{u} functional scripts changed')
        literal=r'<script\b[^>]*data-goatcounter=[^>]*></script>'
        check(re.findall(literal,prior,re.I)==re.findall(literal,raw,re.I),f'{u} literal analytics snippet')
        check(bool(b.main and b.header and b.footer and b.select_one('a.skip[href="#main"]')),f'{u} landmarks')
        old_count=a.select('script[data-goatcounter]')
        if old_count:metrics['pages originally tracked']+=1
        for prev in old_count:
            check(any(x.attrs==prev.attrs and x.get_text()==prev.get_text() for x in b.select('script[data-goatcounter]')),f'{u} analytics')
        for name,sel in [('canonical','link[rel="canonical"]'),('hreflang','link[hreflang]')]:
            check([x.attrs for x in a.select(sel)]==[x.attrs for x in b.select(sel)],f'{u} changed {name}')
        for sel in ['meta[property^="og:"]','meta[name^="twitter:"]']:
            for m in a.select(sel):
                attr='property' if m.has_attr('property') else 'name'
                check(bool(b.find('meta',attrs={attr:m[attr]})),f'{u} missing {m[attr]}')
        for o,n in zip([a,b],[oldstores,newstores]):
            n.update(t['href'] for t in o.select('a[href]') if protected(t['href']))
        rawold.update(StoreLinks(prior).values);rawnew.update(StoreLinks(raw).values)
        check({t['href'] for t in a.select('a[href]') if protected(t['href'])} <= {t['href'] for t in b.select('a[href]') if protected(t['href'])},f'{u} dropped original store/checkout link')
        for c in a.select('[data-goatcounter-click]'):
            attrs={k:c.get(k) for k in ['href','data-goatcounter-click'] if c.has_attr(k)}
            check(bool(b.find(c.name,attrs=attrs)),f'{u} missing click event {attrs.get("data-goatcounter-click")}')
        for k in ['title','meta[name="description"]']:
            m,n=a.select_one(k),b.select_one(k)
            if m and n:
                v=lambda t:t.get('content',t.get_text())
                if v(m)!=v(n):
                    low,high=(1,60) if k=='title' else (120,158)
                    check(low<=len(v(n))<=high,f'{u} changed {k} length {len(v(n))}')
        types=[]
        for t in b.select('script[type="application/ld+json"]'):
            obj=json.loads(t.string);metrics['JSON-LD blocks']+=1
            if isinstance(obj,dict):types.append(obj.get('@type'))
        prior_types=[json.loads(t.string).get('@type') for t in a.select('script[type="application/ld+json"]') if isinstance(json.loads(t.string),dict)]
        check(not(Counter(prior_types)-Counter(types)),f'{u} lost schema type')
        if 'Article' in types:
            article=next(json.loads(t.string) for t in b.select('script[type="application/ld+json"]') if json.loads(t.string).get('@type')=='Article')
            check(article.get('author')=={'@type':'Person','name':'Howard'} and article.get('dateModified')==b.select_one('.byline time')['datetime'],f'{u} author/date')
            metrics['articles with Howard byline']+=1
            check(bool(b.select_one('.byline time') and b.select_one('.crumbs') and b.select_one('.related') and b.select_one('.call')),f'{u} article layout')
        for t in b.select('img'):
            check(all(t.has_attr(k) for k in ['alt','width','height']),f'{u} image attributes')
        if u in ['/','/faq.html']:
            scope=b.select_one('#questions') if u=='/' else b.main
            visible=[(t.summary.get_text(' ',strip=True),t.p.get_text(' ',strip=True)) for t in scope.select('details') if t.p]
            data=[json.loads(t.string) for t in b.select('script[type="application/ld+json"]')]
            questions=next(obj['mainEntity'] for obj in data if obj.get('@type')=='FAQPage')
            check(visible==[(q['name'],q['acceptedAnswer']['text']) for q in questions],f'{u} FAQ parity')
    check(oldstores==newstores,f'protected href set lost={len(oldstores-newstores)}, added={len(newstores-oldstores)}')
    check(rawold==rawnew,f'raw protected href spelling lost={len(rawold-rawnew)}, added={len(rawnew-rawold)}')
    for u,b in docs.items():
        ids=[t['id'] for t in b.select('[id]')]
        check(len(ids)==len(set(ids)),f'{u} duplicate IDs')
        refs=[(tag,tag[key]) for key in ['href','src','poster','data-poster-m','data-src-m'] for tag in b.select('['+key+']')]
        refs.extend((tag,item.strip().split()[0]) for tag in b.select('[srcset]') for item in tag['srcset'].split(','))
        edges[u]=set()
        for tag,ref in refs:
            dest,frag=local(u,ref)
            if not dest:continue
            target=ROOT/dest.lstrip('/')
            if target.is_dir():target=target/'index.html'
            check(target.is_file(),f'{u} broken {ref}')
            route=url(target)
            if frag and route in docs:
                check(bool(docs[route].find(id=frag) or docs[route].find('a',attrs={'name':frag})),f'{u} missing anchor {ref}')
            if tag.name=='a' and route in docs:edges[u].add(route)
            if tag.get('hreflang') and route in docs:
                check(any(local(route,t['href'])[0]==u for t in docs[route].select('link[hreflang]')),f'{u} nonreciprocal {ref}')
            metrics['internal references checked']+=1
    priority=['chatgpt-folders-extension','character-ai-chat-auction-export-delete','chatgpt-account-deactivated-save-your-chats','chatgpt-chat-history-disappeared','chatgpt-data-export-incomplete-zip','chatgpt-folders-firefox-edge','chatgpt-keyboard-shortcuts','chatgpt-nested-folders','chatgpt-projects-vs-folders-extension']
    for slug in priority:
        dest='/'+slug+'/'
        check(dest in edges['/'] and dest in edges['/guides/'],f'{dest} missing hub link')
        sources={u for u,b in docs.items() if u!=dest and b.select_one('.byline') and any(local(u,t['href'])[0]==dest for t in b.select('main article a[href]'))}
        check(len(sources)>=2,f'{dest} missing related articles')
        metrics['priority pages with verified incoming links']+=1
    check((ROOT/'assets/css/site.css').stat().st_size<40000,'CSS exceeds 40 KB')
    for row in ET.parse(ROOT/'sitemap.xml').findall('.//{*}url'):
        check(row.findtext('{*}lastmod')=='2026-11-30','sitemap lastmod')
    depth=graph_depth(edges)
    for u in docs:check(depth.get(u,99)<=3,f'{u} depth {depth.get(u,"unreachable")}')
    metrics.update({'HTML paths':len(files),'sitemap URLs':len(routes),'protected href values':len(oldstores),'largest click depth':max(depth.values())})
    return sorted({url(p) for p in files} | {urlsplit(r).path for r in routes})


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self,*args):
        pass


def static_responses(routes):
    # Exercise the same static HTTP handler without binding a listening socket.
    from io import BytesIO
    class LocalResponse(QuietHandler):
        def __init__(self, route):
            self.rfile=BytesIO(f'HEAD {route} HTTP/1.0\r\nHost: localhost\r\n\r\n'.encode())
            self.wfile=BytesIO()
            self.directory=str(ROOT)
            self.client_address=('localhost',0)
            self.handle_one_request()
    for route in routes:
        line=LocalResponse(route).wfile.getvalue().splitlines()[0]
        check(b' 200 ' in line,f'{route} {line.decode()}')
        metrics['local static-handler 200 responses']+=int(b' 200 ' in line)


if __name__=='__main__':
    static_responses(crawl())
    print(json.dumps(dict(metrics),indent=2))
    for error in sorted(set(errors)):print(error)
    raise SystemExit(bool(errors))
