"""Launchpad scheduled refresh. Python 3.9+, curl. No access to browser data."""
import concurrent.futures as futures
import datetime as dt
import hashlib, html, json, os, re, subprocess, sys
from pathlib import Path
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo
import contacts

ROOT = Path(__file__).resolve().parent
NOW = dt.datetime.now(dt.timezone.utc).replace(microsecond=0)
STAMP = NOW.isoformat()
YEAR = NOW.year
CERN = 'https://careers.cern/jobs/'
UNSTOP = 'https://unstop.com/'
GRC = 'https://www.grc.org/'
CONF = 'https://raw.githubusercontent.com/tech-conferences/conference-data/main/conferences/{}/javascript.json'
LABELS = ['Title','Organizer','Category','Location','Fee','Deadline','Topics','Focus','Requirements','Application link','Source']
def get(url):
    return subprocess.check_output(['curl','-fsSL','--proto','=https','--max-time','18','--max-filesize','6000000',url],timeout=23).decode('utf8','replace')

def find(pattern,s):
    m=re.search(pattern,s,re.I|re.S)
    if not m: raise ValueError('Expected field unavailable')
    return m[1]

def plain(s):
    return ' '.join(html.unescape(re.sub('<[^>]+>',' ',s)).split())

def fingerprint(s):
    return hashlib.sha256(s.encode()).hexdigest()[:16]

def safe_url(s):
    u=urlsplit(s)
    if u.scheme!='https' or not u.hostname or u.username is not None or re.search(r'''[\x00-\x20\x7f\s<>"'\\]''',s): raise ValueError('Invalid URL')
    return s

def source(row):
    u=row[10]
    if u.startswith(CERN): return 'CERN'
    if u.startswith(UNSTOP): return 'Unstop'
    if u.startswith(GRC): return 'GRC'
    return 'Confs.tech'

def parse(row):
    a=row.copy()
    u=a[10]
    s=get(u)
    body=plain(re.sub(r'<(style|script)\b.*?</\1>','',s,flags=re.I|re.S))
    if source(a)=='CERN':
        a[0]=plain(find(r'<h1[^>]*>(.*?)</h1>',s))
        a[3]=plain(find(r'class="location">(.*?)</span>',s)).split(',')[0]
        ref=plain(find(r'class="ref">(.*?)</span>',s))
        when=find(r'Before (\d+/\d+/\d+ at \d+:\d+) \(Geneva Time\)',body)
        a[5]=dt.datetime.strptime(when,'%d/%m/%Y at %H:%M').replace(tzinfo=ZoneInfo('Europe/Zurich')).isoformat()
        a[9]=html.unescape(find(r'href="(https://jobs.smartrecruiters.com/[^"]+)"',s))
        eligibility=plain(find(r'class="block eligibility">(.*?)</ul>',s))
        a[8]='Reference '+ref+' · '+eligibility.replace('Be sure to meet the eligibility criteria','').strip()
        if not a[6]:
            a[6]=','.join(dict.fromkeys(['Technology' if 'Technical' in a[0] else 'Research']+[w.title() for w in re.findall(r'[A-Za-z]{3,}',a[0]) if w.lower() not in ('studentship','programme','student','technical','and','cern')][:4]))
        a[7]='Contribute to CERN projects in '+a[0]
        content=body.split('Apply now',1)[-1].split('Allow 15 minutes')[0]
        return a,fingerprint(content),ref
    if source(a)=='Unstop':
        a[0]=plain(find(r'<h1[^>]*>(.*?)</h1>',s))
        a[1]=plain(find(r'<h2[^>]*>(.*?)</h2>',s))
        raw=find(r"(\d{1,2} [A-Za-z]{3}'\d\d, \d+:\d+ [AP]M IST) Registration Deadline",body)
        a[5]=dt.datetime.strptime(raw,"%d %b'%y, %I:%M %p IST").replace(tzinfo=ZoneInfo('Asia/Kolkata')).isoformat()
        a[9]=find(r'href="(https://unstop.com/competitions/\d+/register)"',s)
        fee=plain(find(r'class="reg_fee">(.*?)</div>',s))
        a[4]=0 if fee.lower()=='free' else int(fee[1:].replace(',','')) if re.fullmatch(r'₹[0-9,]+',fee) else None
        team=find(r'Team Size (.{1,90}?) Eligibility',body) if 'Team Size ' in body else ''
        elig=find(r'Eligibility (.{1,350}?) (?:Refer & Win|Know more|Refer now)',body)
        a[8]=('Team size · '+team+' · ' if team else '')+'Eligibility · '+elig+' · Registration · '+fee
        content=body.split('Know more',1)[-1].split('Important dates')[0][:12000]
        if not a[6]:
            a[6]='Technology,Coding'+(',AI' if re.search(r'\bAI\b',content+' '+a[0]) else '')
            a[7]='Develop a project for '+a[0]
        return a,fingerprint(content),a[9].split('/')[-2]
    if source(a)=='GRC':
        day=find(r'must be submitted by (\w+ \d+, \d{4})',body)
        a[5]=dt.datetime.strptime(day,'%B %d, %Y').date().isoformat()
        a[9]=find(r'(https://my.grc.org/event-application/\d+)',s)
        a[4]=int(find(r'Conferee Off-Site:\s*\$([\d,]+)',body).replace(',','')) if 'Conferee Off-Site:' in body else None
        a[8]=' · '.join(k+' $'+v for k,v in re.findall(r'Conferee ([\w -]+):\s*\$([\d,]+)',body))
        return a,fingerprint(body.split('Apply Now')[-1][:12000]),a[9].split('/')[-1]
    raise ValueError('Unsupported host')

def discover(name):
    if name=='CERN':
        links=dict.fromkeys(re.findall(r'href="(https://careers.cern/jobs/(?:tsc-|cern-openlab-|cern-summer-student-|short-term-internship-)[a-z0-9-]+/)"',get(CERN)))
        if not links: raise ValueError('Empty index')
        return [[None,'CERN',0,'Geneva',None,None,'','','','',u] for u in sorted(links,key=lambda u:'short-term' in u)]
    year=int(name)
    result=[]
    for x in json.loads(get(CONF.format(year))):
        if not x.get('cfpEndDate') or not x.get('cfpUrl'): continue
        d=dt.date.fromisoformat(x['cfpEndDate'])
        place=x.get('city') or ('Remote' if x.get('online') else x.get('country','See source'))
        result.append([x['name'],'Speaker call · Confs.tech',2,place,None,d.isoformat(),'JavaScript,Web,Technology','Propose a talk for '+x['name'],'Speaker proposal deadline. Conference starts '+x['startDate']+' in '+x.get('country','')+'. Check the organizer for eligibility and costs.',safe_url(x['cfpUrl']),safe_url(x['url'])])
    return result

def merge(entry,row,digest,ref):
    old=entry['row']
    if len(row)!=11 or any(not isinstance(row[j],str) or not row[j] for j in (0,1,3,5,6,7,9,10)): raise ValueError('Incomplete listing')
    safe_url(row[9]);safe_url(row[10])
    dt.datetime.fromisoformat(row[5])
    changes=[]
    if entry.get('checked'):
        for j in range(11):
            if old[j]!=row[j]:
                changes.append(LABELS[j]+(' · '+str(old[j])+' → '+str(row[j]) if j in [4,5] else ' updated'))
        if entry.get('hash') and entry['hash']!=digest and not changes:
            changes.append('Source details changed · review the original')
    else: changes=['New listing']
    if changes:
        entry['history']=([{'at':STAMP,'changes':changes}]+entry.get('history',[]))[:6]
    entry.update(row=row,checked=STAMP,hash=digest,ref=ref,error=False)

def write(path,text):
    path=path.resolve()
    tmp=path.with_suffix('.tmp')
    tmp.write_text(text,encoding='utf8')
    tmp.replace(path)

def publish(feed,folder):
    index=folder/'index.html'
    page=index.read_text()
    # Preserve the script and the two update markers even if source text contains either.
    payload=json.dumps(feed,ensure_ascii=False,allow_nan=False,separators=(',',':'))
    payload=payload.replace('<','\\u003c').replace('/*','\\u002f*').replace('\u2028','\\u2028').replace('\u2029','\\u2029')
    if page.count('/*feed-start*/')!=1 or page.count('/*feed-end*/')!=1:
        raise ValueError('Expected exactly one embedded feed')
    before,after=page.split('/*feed-start*/')
    _,after=after.split('/*feed-end*/')
    write(index,before+'/*feed-start*/'+payload+'/*feed-end*/'+after)
    write(folder/'feed.js','window.receiveFeed('+payload+');\n')

NUS='https://www.comp.nus.edu.sg/programmes/pg/events/res-internship/'
USC='https://www.cs.usc.edu/reu/'
AZ='https://engineering.arizona.edu/ARISE'
NMS='https://admin-eguide.web.cern.ch/en/contact/coordinators-summer-students-programme'
PROGRAMS={
 NUS:['Summer Research Internship 2027','NUS Computing',0,'Singapore',None,None,'Technology,Research,Computer Science','Explore a computing research question with a faculty advisor','Open worldwide. Ten weeks starting in May. Students arrange their own accommodation.'],
 USC:['Robotics & Autonomous Systems REU 2027','USC Viterbi',0,'Los Angeles',None,None,'Robotics,AI,Research','Investigate robot learning and autonomous systems','US citizens or permanent residents enrolled as undergraduates who will not have graduated before the summer. Rank three research projects.'],
 AZ:['ARISE REU 2027','University of Arizona',0,'Tucson',None,None,'AI,Engineering,Research','Study how algorithms and hardware affect AI performance','Full-time undergraduates in ECE, CS or a related field with GPA 3.0 or higher. US citizens, nationals or permanent residents only.']}
def universities(entries,errors):
    for url in [NUS,USC,AZ]:
        entry=next((e for e in entries if e['row'][10]==url),None)
        if entry and dt.date.fromisoformat(entry['row'][5][:10]) < NOW.date()-dt.timedelta(days=30): continue
        try:
            page=get(url)
            body=plain(re.sub(r'<(script|style)\b.*?</\1>','',page,flags=re.I|re.S))
            if url==NUS:
                raw=find(r'Application Deadline:\s*(\d+\s*(?:st|nd|rd|th)?\s+\w+ \d{4})',body)
                date=dt.datetime.strptime(re.sub(r'(?<=\d)\s*(st|nd|rd|th)\b','',raw),'%d %B %Y').date().isoformat()
                link=find(r'href="(https://nus.syd1.qualtrics.com/[^"]+)"[^>]*>Application for 2027',page)
            elif url==USC:
                date=dt.datetime.strptime(find(r'Application deadline: (\w+ \d+, \d{4})',body),'%B %d, %Y').date().isoformat()
                link=find(r'href="(https://forms.gle/\w+)"',page)
            else:
                raw=find(r'(\w+ \d+, \d{4} Application deadline \(\d+:\d+ [AP]M ET\))',body)
                date=dt.datetime.strptime(raw,'%b %d, %Y Application deadline (%I:%M %p ET)').replace(tzinfo=ZoneInfo('America/New_York')).isoformat()
                link=find(r'(https://etap.nsf.gov/award/\d+/opportunity/\d+)',page)
            if not date.startswith('2027-'):raise ValueError('Different cycle')
            row=PROGRAMS[url]+[link,url]
            row[5]=date
            if not entry:
                if date[:10]<NOW.date().isoformat():continue
                entry={'row':row}
                entries.append(entry)
            merge(entry,row,fingerprint(body),url)
        except Exception as exc:
            print(url,exc)
            errors.append(urlsplit(url).hostname)
            if entry:
                entry['error']=True
                if entry.get('contact') and (NOW-dt.datetime.fromisoformat(entry['contact']['checked'])).days>=7:entry.pop('contact',None)


def papers(s,year):
 for conf in re.split('(?m)^- title: ',s)[1:]:
  ab=conf.splitlines()[0].strip()
  get=lambda field,text:next(iter(re.findall(r'(?m)^ +'+field+': (.+)',text)),'').strip(" '")
  for x in re.split('(?m)^  - year: ',conf)[1:]:
   if x.splitlines()[0].strip()!=year:continue
   days=re.findall("(?m)^    (?:- |  )(?:abstract_)?deadline: '([0-9-]+ [0-9:]+)'",x)
   if not days:continue
   yield ab,get('place',x),get('timezone',x),min(days),get('link',x),get('sub',conf),get('description',conf),get('date',x)

PAPER_INDEX='https://ccfddl.com/conference/allconf.yml'

def milestone(d,z):
    hours=-12 if z=='AoE' else int(z.removeprefix('UTC') or '0')
    return dt.datetime.fromisoformat(d).replace(tzinfo=dt.timezone(dt.timedelta(hours=hours))).isoformat()

def paper_note(dates):
    return 'First listed abstract or paper deadline (CCFDDL). Check the official call for track dates, eligibility and fees. Conference dates · '+dates

def refresh_papers(entries,errors):
    calls=[e for e in entries if e.get('paper') and e['row'][5][:10]>=(NOW.date()-dt.timedelta(days=30)).isoformat()]
    try:
        page=get(PAPER_INDEX)
        index={(t[0],str(y)):t for y in range(YEAR-1,YEAR+3) for t in papers(page,str(y))}
        if not index:raise ValueError('No paper calls')
    except Exception:
        errors.append('CCFDDL index')
        index={}
    for e in calls:
        try:
            key=(e['paper'],e['ref'][-4:])
            _,place,z,d,u,topic,name,dates=index[key]
            row=e['row'].copy()
            row[5]=milestone(d,z)
            row[9]=safe_url(u)
            row[8]=paper_note(dates)
            merge(e,row,fingerprint(str(index[key])),e['ref'])
        except Exception:
            e['error']=True
            errors.append(e['paper']+' paper call')

    return index

# Refill before deadlines. Never overwrite or re-order old entries (saved IDs).
from collections import Counter, defaultdict, deque
FLOOR = 200
TARGET = 220
REGIONS = ('India','Asia','Remote','Europe','North America','South America','Africa','Oceania')
PLACES = {
    'India':'india',
    'Asia':'japan|china|hong kong|singapore|taiwan|korea|uae|united arab emirates|indonesia|thailand|vietnam|malaysia|philippines|saudi arabia|israel|qatar|pakistan|bangladesh',
    'North America':'usa|u.s.a.|united states|united states of america|canada|mexico|california',
    'South America':'brazil|argentina|chile|colombia|uruguay|peru|ecuador',
    'Africa':'south africa|kenya|morocco|egypt|nigeria|ghana|ethiopia|tunisia|rwanda|uganda|senegal',
    'Oceania':'australia|new zealand|fiji',
    'Europe':'netherlands|germany|france|uk|u.k.|italy|austria|switzerland|united kingdom|poland|spain|belgium|sweden|norway|finland|denmark|greece|ireland|czech republic|estonia|cyprus|lithuania|portugal|hungary|romania|iceland|slovenia|luxembourg|croatia',
    'Remote':'remote|online|virtual'
}

def country_area(place):
    country=place.lower().split(',')[-1].split(' / ')[0].strip().removeprefix('the ')
    return next((k for k,v in PLACES.items() if country in v.split('|')),None)

def area_of(e):
    city=e['row'][3]
    return e.get('area') or country_area(city) or {
        'Geneva':'Europe','Amsterdam':'Europe','Tucson':'North America','Los Angeles':'North America',
        'Easton, MA':'North America','Holderness, NH':'North America'}.get(city,'Other')

def expiry(row):
    # Conservatively exclude date-only calls from the reserve on their last day.
    d=dt.datetime.fromisoformat(row[5])
    return d if d.tzinfo else d.replace(tzinfo=dt.timezone.utc)

def identity(row):
    return tuple(re.sub(r'\W+','',row[j].casefold()) for j in (0,1))

def reserve(entries,cutoff):
    counts=Counter()
    links=set()
    for e in entries:
        row=e['row']
        if e.get('error') or expiry(row)<=cutoff or row[9] in links:continue
        links.add(row[9])
        counts[area_of(e)]+=1
    return counts

def candidate(x,cat,cutoff):
    req=x.get('regnRequirements') or {}
    if not (x.get('regn_open') and x.get('status')=='LIVE' and req.get('reg_status')=='STARTED'):return
    if x.get('isPaid') or x.get('payment_services') or dt.datetime.fromisoformat(req['end_regn_dt'])<=cutoff:return
    slug=x['public_url']
    if not re.fullmatch(r'[\w-]+/[\w-]+-'+str(int(x['id'])),slug):return
    title=plain(x['title'])
    details=plain(x.get('details') or '')
    if re.search(r'campus (brand|ambassador)|win a (phone|google pixel)|paid course',title,re.I):return
    if re.search(r'(?i)(participation fee|registration fees?|payment instructions|convenience fees?|\bfee\b.{0,12}(?:₹|INR|Rs\.?\s*\d))',details):return
    kind=0 if cat=='internships' else 2 if cat=='conferences' else 1
    mode=(x.get('jobDetail') or {}).get('type') if not kind else x.get('region')
    if mode in ('wfh','online'):
        place=area='Remote'
    elif mode in ('offline','hybrid','on_field','in_office'):
        places=x.get('locations') if not kind else [x.get('address_with_country_logo') or {}]
        cities=[]
        for p in places or []:
            country=p.get('country')
            if isinstance(country,dict):country=country.get('name')
            if country!='India':return
            if p.get('city'):cities.append(plain(p['city']))
        place=', '.join(dict.fromkeys(cities))
        area='India'
        if not place:return
    else:return
    topics=[]
    rules=[(r'\bai\b|machine learning|agentic','AI'),('data|analytics','Data Science'),('design|ux|ui ','Design'),
        ('research','Research'),('market|content|social media|seo','Marketing'),('business|sales|startup','Business'),
        ('recruit|human resource|\bhr\b','HR'),('developer|software|coding|hackathon','Coding'),('financ|account','Finance'),
        ('medical|health','Health'),('engineering','Engineering'),('security','Cybersecurity')]
    for rx,tag in rules:
        if re.search(rx,title,re.I):topics.append(tag)
    topics.extend(s['skill_name'] for s in x.get('required_skills') or [] if re.fullmatch(r'[\w .+#-]{2,26}',s.get('skill_name') or ''))
    topics.append({'hackathons':'Technology','internships':'Internship','workshops':'Workshop','competitions':'Competition','conferences':'Conference'}[cat])
    row=[title,plain(x['organisation']['name']),kind,place,None,None,','.join(list(dict.fromkeys(topics))[:4]),
         ('Apply for ' if not kind else 'Prepare for ')+title,'','',UNSTOP+slug+'/amp']
    return dict(row=row,ref=str(x['id']),mode=mode,area=area)

def paper_candidate(t,year,cutoff):
    key,place,z,d,u,sub,name,dates=t
    area=country_area(place)
    if not area or not name or not dates or not re.fullmatch(r'[\w .+-]{2,40}',key):return
    when=milestone(d,z)
    if dt.datetime.fromisoformat(when)<=cutoff:return
    if urlsplit(safe_url(u)).hostname in ('l1nq.com','bit.ly','tinyurl.com'):return
    tag={'AI':'AI','CG':'Graphics','CT':'Algorithms','DB':'Data Science','DS':'Computing','HI':'Design','NW':'Networking','SC':'Cybersecurity','SE':'Software Engineering'}.get(sub,'Technology')
    ref=key+'-'+year
    row=[key+' '+year,name,2,place,None,when,'Research,'+tag,'Submit original research to '+key,
         paper_note(dates),u,'https://ccfddl.com/#'+ref.replace(' ','%20')]
    return dict(row=row,paper=key,area=area,ref=ref,paperData=t)

def verify_candidate(e):
    row=e['row']
    if e.get('paper'):
        page=plain(re.sub(r'<(script|style)\b.*?</\1>','',contacts.read_public(row[9]),flags=re.S|re.I))
        date=expiry(row)
        if str(date.year) not in page and e['ref'][-4:] not in page:return
        month=date.strftime('%b')
        day=date.day
        if not re.search(rf'(?i)(?:{month}\w*\.?\s+0?{day}(?!\d)|(?<!\d)0?{day}(?:st|nd|rd|th)?\s+{month}|{row[5][:10]})',page):return
        merge(e,row,fingerprint(str(e.pop('paperData'))),e['ref'])
    else:
        a,digest,ref=parse(row)
        if ref!=e['ref'] or a[4]!=0:return
        merge(e,a,digest,ref)
    return e

def refill(entries,errors,paper_index):
    cutoff=NOW+dt.timedelta(hours=48)
    counts=reserve(entries,cutoff)
    before=len(entries)
    urls={e['row'][10] for e in entries}
    apps={e['row'][9] for e in entries}
    ids={e.get('ref') for e in entries}
    names={identity(e['row']) for e in entries}
    queues=defaultdict(deque)
    seen=set()
    def accept(e):
        if not e:return False
        a=e['row']
        if expiry(a)<=cutoff or a[9] in apps or a[10] in urls or identity(a) in names:return False
        entries.append(e)
        apps.add(a[9]);urls.add(a[10]);names.add(identity(a))
        counts[e['area']]+=1
        return True

    def queue(e):
        if not e or e['ref'] in seen or e['ref'] in ids or e['row'][10] in urls or identity(e['row']) in names:return
        seen.add(e['ref'])
        queues[(e['area'],e['row'][2])].append(e)
    for (key,year),t in paper_index.items():
        try:queue(paper_candidate(t,year,cutoff))
        except (ValueError,TypeError,KeyError):continue
    failed=0
    with futures.ThreadPoolExecutor(5) as pool:
        for page in range(1,11):
            need=sum(counts.values())<TARGET
            if not need and page>1:
                if not any(q and counts[k[0]]<5 for k,q in queues.items()):break
            if need or page==1 or min(counts['India'],counts['Remote'])<5:
                jobs={cat:pool.submit(get,UNSTOP+'api/public/opportunity/search-result?opportunity='+cat+'&per_page=50&page='+str(page))
                      for cat in ('internships','hackathons','competitions','conferences','workshops')}
                for cat,job in jobs.items():
                    try:rows=json.loads(job.result())['data']['data']
                    except Exception:
                        errors.append(cat+' page '+str(page))
                        continue
                    for x in rows:
                        try:queue(candidate(x,cat,cutoff))
                        except (ValueError,KeyError,TypeError,AttributeError):continue
            # Keep discovering recent hackathons even when coverage is healthy.
            fresh=0
            if page==1 and not need:
                q=queues[('Remote',1)]
                for _ in range(min(6,len(q))):
                    e=q.popleft()
                    if '/hackathons/' not in e['row'][10]:
                        q.append(e)
                        continue
                    try:e=verify_candidate(e)
                    except Exception:
                        failed+=1
                        continue
                    if accept(e):fresh+=1
                    if fresh>=2:break
            while True:
                batch=[]
                projected=counts.copy()
                while len(batch)<10:
                    choices=[k for k,q in queues.items() if q and (sum(projected.values())<TARGET or projected[k[0]]<5)]
                    if not choices:break
                    k=min(choices,key=lambda k:(projected[k[0]],sum(e['area']==k[0] and e['row'][2]==k[1] for e in batch)))
                    batch.append(queues[k].popleft())
                    projected[k[0]]+=1
                if not batch:break
                for job in [pool.submit(verify_candidate,e) for e in batch]:
                    try:e=job.result()
                    except Exception:
                        failed+=1
                        continue
                    accept(e)
            if sum(counts.values())>=TARGET and min(counts['India'],counts['Remote'])>=5:break
    return dict(floor=FLOOR,target=TARGET,added=len(entries)-before,buffered=sum(counts.values()),
                regions={k:counts[k] for k in REGIONS},failed=failed)

def main():
    if (ROOT/'feed.js').is_symlink():
        raise SystemExit('Use the installed LaunchAgent to refresh this linked copy.')
    feed=json.loads((ROOT/'index.html').read_text().split('/*feed-start*/')[1].split('/*feed-end*/')[0])
    entries=feed['entries']
    initial=len(entries)
    known={e['row'][10]:e for e in entries}
    errors=[]
    requests=[]
    today=NOW.date()
    for e in entries:
        if known.get(e['row'][10]) is e and source(e['row'])!='Confs.tech' and dt.date.fromisoformat(e['row'][5][:10])>=today-dt.timedelta(days=30):
            requests.append(e['row'])
    years=[str(YEAR),str(YEAR+1)]
    with futures.ThreadPoolExecutor(5) as pool:
        jobs={pool.submit(discover,n):n for n in ['CERN']+years}
        for job,name in jobs.items():
            try: rows=job.result()
            except Exception:
                errors.append(name+' index')
                continue
            if name in years:
                for row in rows:
                    key=row[10]+'#'+name
                    e=next((v for v in entries if v.get('ref')==key),None)
                    if not e:
                        if expiry(row)<=NOW or any(v['row'][9]==row[9] and expiry(v['row'])>NOW for v in entries):continue
                        e={'row':row}
                        entries.append(e)
                    merge(e,row,'',key)
                continue
            candidates=[r for r in rows if r[10] not in known]
            requests.extend(candidates[:6])
        jobs={pool.submit(parse,r):r for r in requests}
        for job,r in jobs.items():
            e=known.get(r[10])
            try:
                a,digest,ref=job.result()
                if e and e.get('ref') and e['ref']!=ref:
                    if any(x.get('ref')==ref and x['row'][10]==r[10] for x in entries): continue
                    e['error']=True
                    e=None
                if not e:
                    if expiry(a)<=NOW or any(v['row'][9]==a[9] for v in entries):continue
                    e={'row':a}
                    merge(e,a,digest,ref)
                    entries.append(e)
                else: merge(e,a,digest,ref)
            except Exception as ex:
                if e: e['error']=True
                errors.append(source(r)+' '+r[10].split('/')[-2])
                print(r[10],ex)
    for e in entries:
        if source(e['row'])=='Confs.tech' and e['checked']!=STAMP and e['row'][5][:10]>=today.isoformat(): e['error']=True
    index=refresh_papers(entries,errors)
    universities(entries,errors)
    feed['coverage']=refill(entries,errors,index)
    feed['coverage']['added']=len(entries)-initial
    contacts.enrich(entries,STAMP)
    feed.update(at=STAMP,issues=errors)
    publish(feed,ROOT)
    for dest in sys.argv[1:]:
        publish(feed,Path(dest))
    print(STAMP,len(entries),'listings,',len(errors),'incomplete checks')
if __name__=='__main__': main()
