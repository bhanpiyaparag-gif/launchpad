"""Discover publicly designated enquiry contacts. Never infer an address or send a probe."""
import concurrent.futures as futures
import datetime as dt
import html, ipaddress, re, socket, subprocess, unicodedata
from urllib.parse import urljoin,urlsplit,urldefrag
from functools import lru_cache

MAIL=re.compile(r"[a-z0-9][a-z0-9._+-]*@[a-z0-9.-]+\.[a-z]{2,}",re.I)
ANCHOR=re.compile(r"""<a\b[^>]*?\bhref=["']([^"']+)["'][^>]*>(.*?)</a>""",re.I|re.S)
ROLE=r'(?:program(?:me)? (?:co-?)?(?:chair|director|coordinator)|site director|committee (?:member|chair|contact)|admissions? (?:chair|director|coordinator)|faculty contact|principal investigator|organizing chair|contact|questions? (?:to|for)|enquir(?:y|ies))'
NAME=r"([A-ZÀ-Þ][^\W\d_]*(?:[-’'][^\W\d_]+)?(?: (?:[A-ZÀ-Þ][^\W\d_]*(?:[-’'][^\W\d_]+)?\.?)){1,3}?)"
NAMED=re.compile(r'(?i:('+ROLE+r')\s*[:–-]?\s*(?:(?:Dr|Prof|Professor)\.?\s+)?)'+NAME+r'(?=\s*(?:[,(|:–-]|at\b|Assistant Professor|Associate Professor|Professor|Email|[a-zA-Z0-9_.+-]+@))')
EXCLUDE=re.compile(r'(?i)do not (?:email|contact)|no (?:direct )?(?:email|contact)|technical support|sponsorship|accessibility requests|media inquiries|privacy officer|recommendations? only')
# Only recognize phrases actually present in the research section.
TOPICS=[
 ('robot learning from humans','robot learning from humans','robotics,robot,imitation learning,human feedback,reinforcement learning'),
 ('efficiency and robustness of deep neural network','efficient and robust neural networks','pytorch,tensorflow,deep learning,quantization,model compression,neural networks'),
 ('human-robot interaction','human–robot interaction','robotics,hri,robot'),
 ('natural language processing','natural language processing','nlp,transformers,language models'),
 ('computer vision','computer vision','opencv,image classification,object detection'),
 ('generative model','generative modeling','generative ai,diffusion models'),
 ('game theory','game theory','economics,multi-agent'),
 ('reinforcement learning','reinforcement learning','rl,robotics'),
 ('optimization','optimization','operations research'),
 ('artificial intelligence','artificial intelligence','ai'),
 ('machine learning','machine learning','ml,scikit-learn'),
 ('robotics','robotics','ros'),
 ('information theory','information theory','coding theory'),
 ('cognitive science','cognitive science','psychology'),
 ('data science','data science','pandas,analytics'),
 ('distributed systems','distributed systems','cloud computing'),
 ('human-computer interaction','human–computer interaction','hci,ux'),
 ('quantum computing','quantum computing','quantum'),
 ('particle physics','particle physics','physics'),
 ('computational biology','computational biology','bioinformatics')]

def text(s):
    s=re.sub(r'<(script|style|noscript)\b.*?</\1>',' ',s,flags=re.S|re.I)
    return ' '.join(html.unescape(re.sub(r'<[^>]+>',' ',s)).split())

def norm(s):
    return re.sub('[^a-z0-9]','',unicodedata.normalize('NFKD',s.lower().replace('ı','i')))

def host(url):return (urlsplit(url).hostname or '').lower()
def within(url,domain):return host(url)==domain or host(url).endswith('.'+domain)

@lru_cache(maxsize=256)
def read_public(url):
    u=urlsplit(url)
    if u.scheme!='https' or u.port not in (None,443) or not re.fullmatch(r'[a-z0-9.-]+',u.netloc.lower()) or not u.hostname or '.' not in u.hostname or re.search(r'[\s<>"\\]',url):
        raise ValueError('Not a public HTTPS link')
    addresses=[a[4][0] for a in socket.getaddrinfo(u.hostname,443,socket.AF_INET)]
    if not addresses or not all(ipaddress.ip_address(a).is_global for a in addresses):raise ValueError('Not public')
    # Pin the checked address. No redirects, credentials or cookies.
    raw=subprocess.check_output(['curl','-q','-gfs','--proto','=https','--resolve',u.hostname+':443:'+addresses[0],'--max-time','12','--max-filesize','5000000','-w','%{http_code}',url],timeout=16)
    if raw[-3:]!=b'200':raise ValueError('Page unavailable')
    return raw[:-3].decode('utf8','replace')

def links(page,url):
    for link,label in ANCHOR.findall(page):
        dest=urldefrag(urljoin(url,html.unescape(link)))[0]
        if dest.startswith('https://') and dest!=url: yield dest,text(label)

def research(profile,name,email):
    body=text(profile)
    if email.lower() not in {x.lower() for x in MAIL.findall(body)} or norm(name) not in norm(body):return []
    topics=[]
    for part in re.split(r'(?i)research (?:summary|interests?|focus|areas?|aims?|includes?|explores?)|(?:his|her|their) research\b|works on\b',body)[1:]:
        span=re.split(r'(?i)prior to |teaching interests|publications|awards|education|contact information|previously ',part[:580])[0].lower()
        for phrase,topic,aliases in TOPICS:
            if phrase in span and not any(t['topic']==topic for t in topics):
                topics.append(dict(topic=topic,keywords=aliases.split(',')))
    for value in re.findall(r'(?i)(?:research interests|research focus|research areas)\s*:\s*([^.!?\n]{4,112})[.!?]',body):
        for term in re.split(', |; | and ',value):
            term=term.strip()
            if re.fullmatch(r"[a-zA-Z][a-zA-Z -]{3,50}",term) and len(term.split())<=5 and not any(t['topic']==term.lower() for t in topics):
                topics.append(dict(topic=term.lower(),keywords=[]))
    return sorted(topics,key=lambda t:-len(t['topic']))[:8]

def profiles(page,url,name,domain):
    surname=norm(name.split()[-1])
    seen=set()
    for link,label in links(page,url):
        if within(link,domain) and (norm(name) in norm(label) or surname in norm(urlsplit(link).path)) and link not in seen:
            seen.add(link)
            yield link
    # Official directory entry for a program whose only outbound faculty link is a personal website.
    if domain=='usc.edu' and norm(name)=='erdembiyik':
        yield 'https://www.cs.usc.edu/directory/faculty/profile/?fname=Erdem&lname=Biyik'

def extract(page,url,stamp,fetch=read_public):
    body=text(page)
    if re.search(r'(?i)do not (?:directly )?(?:contact|email) (?:the )?(?:faculty|professors|committee)',body):return []
    results={}
    for m in MAIL.finditer(body):
        addr=m[0];domain=addr.split('@')[1].lower()
        if not within(url,domain) or len(domain.split('.'))<2:continue
        pre=body[max(0,m.start()-150):m.start()]
        post=body[m.end():m.end()+42]
        if EXCLUDE.search(pre[-90:]+post):continue
        matches=list(NAMED.finditer(pre+addr))
        valid=None
        for candidate in reversed(matches):
            role,name=candidate.groups()
            if any(x in name.split() for x in ['Team','Professor','Office','Contact','Admissions','Assistant','Questions','Director','Program','Information']):continue
            gap=pre[candidate.end():].strip(' ,:(–-｜|')
            if not re.fullmatch(r'(?i)(?:at|email|e-mail|(?:assistant |associate )?professor(?:, [^@]{1,65})?)?[: ]*',gap):continue
            if role.lower()=='contact' and not re.search('questions?|enquir|inquir|applica|admission|program|contact contact|faculty',pre.lower()+' '+post.lower()):continue
            valid=(role,name);break
        c=dict(email=addr,source=url,checked=stamp,topics=[],kind='team')
        if valid:
            role,name=valid
            profile=None
            conflict=False
            for dest in list(profiles(page,url,name,domain))[:2]:
                try:doc=fetch(dest)
                except Exception:continue
                normbody=text(doc)
                if norm(name) not in norm(normbody) or addr.lower() not in {x.lower() for x in MAIL.findall(normbody)}:
                    conflict=True
                    continue
                profile=dest
                c.update(profile=dest,topics=research(doc,name,addr))
                break
            if not profile and (conflict or role.lower() in ('contact','questions to','questions for','enquiries','enquiry')):continue
            professor=profile and re.search(r'(?i)\bprofessor\b',normbody)
            c.update(name=('Professor ' if professor else '')+name,greeting=('Professor '+name.split()[-1] if professor else name),kind='person',scope=role.capitalize() if role.lower()!='contact' else 'Program questions')
        elif re.search(r'(?i)non-member states:\s*$',pre) and domain=='cern.ch':
            c.update(name='CERN Summer Student coordinators',greeting='Summer Student coordinators',scope='Only for students from CERN non-member states')
        elif re.search(r'(?i)(?:for (?:application |program(?:me)? )?(?:enquiries|inquiries|questions)|admissions (?:office|committee)|program(?:me)? committee|application questions)[:, ]*(?:(?:you may )?(?:please )?(?:contact|email|write to)(?: us)?)?[: ]*$',pre) and re.search('admission|committee|application|program|intern|enquir|sri|chair|student|^reu|^cfp',addr.split('@')[0],re.I):
            c.update(name='Program enquiries',greeting='Program team',scope='Official enquiry inbox')
        else:continue
        results.setdefault(addr.lower(),c)
    return sorted(results.values(),key=lambda c:(not bool(c['topics']),c['kind']=='team'))[:4]

def discover(entry,stamp,fetch=read_public):
    row=entry['row'];url=row[9] if entry.get('paper') else row[10]
    if entry.get('ref')=='SUMM-2027':url='https://admin-eguide.web.cern.ch/en/contact/coordinators-summer-students-programme'
    page=fetch(url)
    if len(text(page))<100 or 'captcha_form' in page:raise ValueError('No readable page')
    if within(url,'unstop.com'):
        official=next((u for u,label in links(page,url) if label.lower()=='official website'),None)
        if not official:return []
        page=fetch(official);url=official
        if norm(row[0]) not in norm(text(page)):return []
    found=extract(page,url,stamp,fetch)
    if not found:
        for dest,label in list((d,l) for d,l in links(page,url) if host(d)==host(url) and re.search(r'(?i)program(?:me)? committee|(?:application|admission|organizer|faculty) contacts?|organizing committee',l))[:2]:
            try:
                sub=fetch(dest)
                if norm(row[0]) in norm(text(sub)):found.extend(extract(sub,dest,stamp,fetch))
            except Exception:pass
    for c in found:
        if c['name']=='Program enquiries':
            c.update(name=row[1]+' program team',greeting=row[1]+' team')
    return found[:4]

def enrich(entries,stamp,fetch=read_public):
    now=dt.datetime.fromisoformat(stamp)
    def check(e):
        if e['row'][5][:10]<now.date().isoformat():return
        previous=e.get('contacts',[])
        try:
            found=discover(e,stamp,fetch)
            e['contactCheck']=dict(at=stamp,state='verified' if found else 'none')
        except Exception:
            found=[c for c in previous if (now-dt.datetime.fromisoformat(c['checked'])).total_seconds()<604800]
            e['contactCheck']=dict(at=stamp,state='unavailable')
        e['contacts']=found
        e.pop('contact',None)
        if found:e['contact']=found[0]
    with futures.ThreadPoolExecutor(5) as pool:list(pool.map(check,entries))
