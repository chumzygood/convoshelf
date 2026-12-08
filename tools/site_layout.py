"""Apply ConvoShelf's static layout. Run from any directory with Python 3, bs4 and Pillow.

For a new guide, start with a main/article, its real head metadata and a single h1.
Use python3 tools/site_layout.py path/to/index.html --updated YYYY-MM-DD.
For a guide copied from an already styled article, update its canonical, language
links, metadata and body, then use --refresh-guide with that path and date.
"""
import argparse
import json
import re
import unicodedata
from datetime import date
from html import escape
from pathlib import Path
from urllib.parse import urljoin, urlsplit

from bs4 import BeautifulSoup, Tag
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
BASE = 'https://convoshelf.com/'
STORE = 'https://chromewebstore.google.com/detail/hjlbelfgmmhiimpcppljhlgeeiblakgj'
ANALYTICS = '<script data-goatcounter="https://convoshelf.goatcounter.com/count" async src="//gc.zgo.at/count.js"></script>'
CSS = '/assets/css/site.css?v=20261130'
FAMILY = {'x-bookmarks': 'X Bookmarks Shelf', 'watch-later': 'Watch Later Shelf', 'reddit-saved': 'Saved Shelf for Reddit'}


def soup(html):
    return BeautifulSoup(html, 'html.parser')


def node(html):
    return soup(html).find()


def url_for(path):
    return '/' + path.relative_to(ROOT).as_posix().removesuffix('index.html')


def link(url, label):
    return f'<a href="{escape(url, quote=True)}">{escape(label)}</a>'


def install(pt=False, dark=False, url=STORE):
    return f'<a class="button arrow{" dark" if dark else ""}" data-goatcounter-click="install" href="{escape(url, quote=True)}">{"Adicionar ao Chrome" if pt else "Add to Chrome"}</a>'


def layout(s, path, pt):
    main = s.main
    main['id'] = 'main'
    family = FAMILY.get(path.relative_to(ROOT).parts[0])
    nav = [('/features/', 'Recursos' if pt else 'Features'), ('/compare.html','Comparar' if pt else 'Compare'),
           ('/pt-br/guias/' if pt else '/guides/','Guias' if pt else 'Guides'),('/pro/','Pro'),('/faq.html','FAQ')]
    links = ''.join(link(*item) for item in nav)
    brand = '<a class="brand" href="/"><img src="/icon.png" width="32" height="32" alt="">ConvoShelf</a>'
    if family:
        slug = path.relative_to(ROOT).parts[0]
        s.body['class'] = [slug]
        family_url = '/'+slug+'/'
        brand = f'<a class="brand" href="{family_url}"><img src="{family_url}icon.png" width="32" height="32" alt="">{family}</a>'
        links = ''.join(link(family_url+fragment,label) for fragment,label in [('#features','Features'),('compare/','Compare'),('#pricing','Pricing'),('#faq','FAQ')])
    group = f'<nav aria-label="{"Principal" if pt else "Primary"}">{links}</nav>'
    nav_cta = install(pt, True) if not family else link('/#family','All tools')
    hdr = node(f'<header class="site-header"><div class="bar">{brand}{group}{nav_cta}<details class="menu"><summary>Menu</summary>{group}</details></div></header>')
    if s.header:
        s.header.replace_with(hdr)
    else:
        main.insert_before(hdr)
    hdr.insert_before(node(f'<a class="skip" href="#main">{"Pular para o conteúdo" if pt else "Skip to content"}</a>'))
    language = s.select_one('link[hreflang="en"]' if pt else 'link[hreflang="pt-BR"]')
    alt = urlsplit(language['href']).path if language else ('/guides/' if pt else '/pt-br/guias/')
    columns = [('Produto' if pt else 'Product', [nav[0],('/why-convoshelf/','Why ConvoShelf'),nav[3],('/#release','Novidades' if pt else 'Release notes')]),
               ('Recursos' if pt else 'Resources',[nav[2],nav[1],('/convoshelf-vs-chatfolders/','ConvoShelf vs ChatFolders'),nav[4]]),
               ('Suporte' if pt else 'Support',[('/privacy.html','Privacidade' if pt else 'Privacy'),('mailto:toolshed+convoshelf@mail.grokbot.com','Email'),(alt,'English' if pt else 'Português (Brasil)')])]
    old = s.footer
    extra_node = old.select_one('.more-ext') if old else None
    if extra_node is None and family:
        extra_node = soup((ROOT/'index.html').read_text()).select_one('footer .more-ext')
    extra = str(extra_node) if extra_node else ''
    disclaimer = 'Not affiliated with OpenAI, Anthropic, Google or xAI. ChatGPT, Claude, Gemini and Grok are trademarks of their owners.'
    if pt:
        disclaimer = 'Sem afiliação com OpenAI, Anthropic, Google ou xAI. As marcas pertencem aos respectivos titulares.'
    if family:
        disclaimer = {'X Bookmarks Shelf':'Not affiliated with X Corp.', 'Saved Shelf for Reddit':'Saved Shelf is an independent tool, not made by or affiliated with Reddit, Inc.', 'Watch Later Shelf':'Not affiliated with YouTube or Google. YouTube is a trademark of Google LLC.'}[family]
    site_home = soup((ROOT/'index.html').read_text(encoding='utf-8'))
    resource_groups = ''.join(str(group) for group in site_home.select('footer details.footer-seo'))
    cols = ''.join(
        '<div><h2>'+title+'</h2>'+''.join(link(*item) for item in items)
        +(resource_groups if index == 1 else '')+'</div>'
        for index,(title,items) in enumerate(columns)
    )
    if family:
        slug = path.relative_to(ROOT).parts[0]
        cols += '<div><h2>'+family+'</h2>'+link('/'+slug+'/', 'Product overview')+link('/'+slug+'/compare/','Compare options')+link('/'+slug+'/bye.html','Uninstall feedback')+'</div>'
    foot = node(f'<footer class="site-footer"><div class="foot-inner"><div class="foot-top"><div>{brand}<p>ConvoShelf by Toolshed</p></div><div class="foot-links">{cols}</div></div><div class="foot-base">{extra}<p>{escape(disclaimer)}</p></div></div></footer>')
    if old:
        old.replace_with(foot)
    else:
        main.insert_after(foot)
    if not s.select_one('script[data-goatcounter]'):
        s.body.append(node(ANALYTICS))


def schema(s, kind, fields):
    for tag in s.select('script[type="application/ld+json"]'):
        obj = json.loads(tag.string)
        if isinstance(obj,dict) and obj.get('@type') == kind:
            obj.update(fields)
            tag.string = json.dumps(obj,ensure_ascii=False).replace('</','<\\/')
            return
    tag = s.new_tag('script',type='application/ld+json')
    tag.string = json.dumps({'@context':'https://schema.org','@type':kind,**fields},ensure_ascii=False).replace('</','<\\/')
    s.head.append(tag)


def heading_id(text):
    return re.sub(r'[^a-z0-9]+','-',unicodedata.normalize('NFKD',text).encode('ascii','ignore').decode().lower()).strip('-') or 'section'


def article_shell(s, path, updated, pt):
    a = s.article
    heading = a.h1.get_text(' ',strip=True)
    url = urljoin(BASE,url_for(path))
    hub = ('/pt-br/guias/','Guias') if pt else ('/guides/','Guides')
    crumbs = [('ConvoShelf','/'),(hub[1],hub[0]),(heading,url)]
    schema(s,'BreadcrumbList',{'itemListElement':[{'@type':'ListItem','position':i,'name':n,'item':urljoin(BASE,u)} for i,(n,u) in enumerate(crumbs,1)]})
    schema(s,'Article',{'author':{'@type':'Person','name':'Howard'},'dateModified':updated,'headline':heading,'mainEntityOfPage':url})
    a.insert(0,node(f'<nav class="crumbs" aria-label="Breadcrumb">{link("/","ConvoShelf")} / {link(*hub)} / <span>{"Guia" if pt else "Guide"}</span></nav>'))
    for tag in a.select('p.muted'):
        if re.match(r'^(Updated |Published |Guide ·|Atualizado |Publicado |Guia ·)',tag.get_text(strip=True),re.I):
            tag.decompose()
    stamp = date.fromisoformat(updated)
    display = stamp.strftime('%B %d, %Y').replace(' 0',' ') if not pt else stamp.strftime('%d/%m/%Y')
    a.h1.insert_after(node(f'<p class="byline"><b>{"Por" if pt else "By"} Howard</b> · {"Atualizado em" if pt else "Updated"} <time datetime="{updated}">{display}</time></p>'))
    headings = [h for h in a.select('h2') if h.get_text(strip=True).lower() not in ['sources','related','fontes','relacionados','related guides','guias relacionados']]
    if len(headings)>=3:
        items=[]
        for h in headings:
            if not h.get('id'):
                base=heading_id(h.get_text(' ',strip=True))
                uid=base
                i=2
                while s.find(id=uid):
                    uid=f'{base}-{i}'
                    i+=1
                h['id']=uid
            items.append('<li>'+link('#'+h['id'],h.get_text(' ',strip=True))+'</li>')
        toc=node('<details class="toc"><summary>'+('Neste guia' if pt else 'On this page')+'</summary><ul>'+''.join(items)+'</ul></details>')
        first=headings[0]
        first.insert_before(toc)
    related=next((h for h in a.select('h2') if h.get_text(strip=True).lower() in ['related','related guides','relacionados','guias relacionados']),None)
    if related and related.find_next_sibling('ul'):
        ul=related.find_next_sibling('ul').extract()
        related.string='Guias relacionados' if pt else 'Related guides'
        related.wrap(s.new_tag('section',attrs={'class':'related'})).append(ul)
    else:
        a.append(node(f'<section class="related"><h2>{"Guias relacionados" if pt else "Related guides"}</h2>{link(*hub)}</section>'))
    original=a.select_one('a[href*="hjlbelfgmmhiimpcppljhlgeeiblakgj"]')
    a.append(node('<aside class="call"><h2>'+('Organize suas conversas com o ConvoShelf' if pt else 'Keep your AI chats in one library')+'</h2><p>'+('Pastas gratuitas para ChatGPT, Claude, Gemini e Grok.' if pt else 'File a ChatGPT conversation beside a Claude thread in a free top-level folder.')+'</p>'+install(pt,url=original['href'] if original else STORE)+'</aside>'))


def write_page(path, document, original):
    # Preserve the literal tracking snippet, including the async attribute spelling.
    pattern = r'<script\b[^>]*data-goatcounter=[^>]*></script>'
    previous = re.search(pattern, original, re.I)
    snippet = previous.group() if previous else ANALYTICS
    output = re.sub(pattern, lambda _: snippet, str(document).rstrip(), flags=re.I)
    path.write_text(output+'\n')


def frame(path, updated, refresh_guide=False):
    raw=path.read_text()
    if path.name.startswith('google') or 'google-site-verification:' in raw[:64]:
        return
    if 'class="site-header"' in raw:
        if refresh_guide:
            s = soup(raw)
            article = s.select_one('main article:has(.byline)')
            if article is None:
                raise ValueError(f'{path.name} has no styled article to refresh')
            for component in article.select('.crumbs, .byline, .toc, aside.call'):
                component.decompose()
            for related in article.select('section.related'):
                related.unwrap()
            article_shell(s, path, updated, url_for(path).startswith('/pt-br/'))
            write_page(path, s, raw)
        return
    s=soup(raw)
    rel=path.relative_to(ROOT).as_posix()
    if not s.main or not s.main.h1:
        raise ValueError(f'Missing main heading in {rel}')
    pt=rel.startswith('pt-br/')
    for style in s.head.select('style'):
        style.decompose()
    s.head.append(node(f'<link rel="stylesheet" href="{CSS}">'))
    layout(s,path,pt)
    page=url_for(path)
    guide=s.article and not (rel.startswith('features/') or page in ['/guides/','/pt-br/guias/'])
    if guide:
        article_shell(s,path,updated,pt)
    if page != '/':
        cls='guide-page' if guide else 'feature-page'
        if page in ['/features/','/guides/','/pt-br/guias/']: cls='catalogue'
        if '/compare' in page or 'convoshelf-vs-' in page: cls='comparison'
        s.main['class']=['doc',cls]
        container=s.article
        if not container:
            container=s.new_tag('div')
            for item in list(s.main.contents):
                container.append(item.extract())
            s.main.append(container)
        container['class']=[*container.get('class',[]),'reading']
        if not guide and not container.select_one('.crumbs'):
            parent=('/features/','Features') if rel.startswith('features/') and page!='/features/' else ('/','ConvoShelf')
            if rel.startswith('why-convoshelf/') and page!='/why-convoshelf/': parent=('/why-convoshelf/','Why ConvoShelf')
            old=container.find('p',recursive=False)
            if old and old.find('a') and old.find_previous('h1') is None and ('›' in old.text or ' / ' in old.text):old.decompose()
            label=' / '+('Recurso' if pt else 'Feature') if parent[0]=='/features/' else ''
            container.insert(0,node(f'<nav class="crumbs" aria-label="Breadcrumb">{link(*parent)}{label}</nav>'))
    for t in s.select('table'):
        t.wrap(s.new_tag('div',attrs={'class':'table-wrap','role':'region','aria-label':('Tabela' if pt else 'Comparison table'),'tabindex':'0'}))
        for th in t.select('tr:first-child th'):
            th['scope']='col'
    for img in s.select('img[src]'):
        src=img['src']; target=ROOT/urlsplit(urljoin(page,src)).path.lstrip('/')
        if target.is_file() and not (img.get('width') and img.get('height')):
            with Image.open(target) as im: img['width'],img['height']=map(str,im.size)
        img.attrs.setdefault('alt','')
        if not img.find_parent('header') and not img.get('fetchpriority'):img['loading']='lazy'
    write_page(path, s, raw)


def pages():
    return sorted(p for p in ROOT.rglob('*.html') if not any(part.startswith('.') for part in p.relative_to(ROOT).parts))


if __name__=='__main__':
    cli=argparse.ArgumentParser(description=__doc__)
    cli.add_argument('paths',nargs='*',type=Path)
    cli.add_argument('--refresh-guide',action='store_true',help='Refresh navigation, byline and schema on specified styled guides')
    cli.add_argument('--updated',default=date.today().isoformat())
    args=cli.parse_args()
    if args.refresh_guide and not args.paths:
        cli.error('--refresh-guide needs a guide path')
    for file in [p.resolve() for p in args.paths] or pages():
        frame(file,args.updated,args.refresh_guide)
