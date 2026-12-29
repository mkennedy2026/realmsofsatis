
import json,os,re,urllib.request,urllib.parse,time
from concurrent.futures import ThreadPoolExecutor
UA={'User-Agent':'satis-sound-research/1.0 (AI assistant, for one user)'}
def get(u,t=250):
    for k in range(4):
        try: return urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=t).read()
        except Exception as e: err=e; time.sleep(3+4*k)
    raise err
man={}
def one(item,n,dst,author,lic):
    p='src/'+dst
    try:
        u=f'https://archive.org/download/{item}/'+urllib.parse.quote(n)
        if not (os.path.exists(p) and os.path.getsize(p)): b=get(u); open(p,'wb').write(b)
        man[p]=dict(page='https://archive.org/details/'+item,file=u,licence=lic,title=n.split('/')[-1],author=author); print('ok',p,flush=True)
    except Exception as e: print('ERR',n,e,flush=True)
slug=lambda s: re.sub(r'[^A-Za-z0-9.]+','_',s)
def dcname(n): 
    s=re.sub(r"_The Designer's Choice|_Nicholas Judy_TDC|_Nicholas Judy|_TDC|Blue Snowball Microphone|Samsung Galaxy Smartphone|Zoom H2essential Recorder",'',n.split('/')[-1]); return 'dc/'+slug(s)
os.makedirs('src/dc',exist_ok=True); jobs=[]
lic=lambda i: json.loads(get('https://archive.org/metadata/'+i,90))
l=lic('designers-choice-complete')['metadata']['licenseurl']; assert 'publicdomain/zero' in l
for n in json.load(open('dc_list.json')): jobs.append(('designers-choice-complete',n,dcname(n),"Nicholas A. Judy (The Designer's Choice)",'CC0 1.0'))
U={'GOLD_TAPE_19_20_Bells_Buzzers':['G19-13','G19-15','G20-07','G20-09'],'Red_Library_Bells_Horns_Whistles':['R04-42','R04-59'],'GOLD_TAPE_43_Seismic_Effects':['G43-02','G43-05','G43-06'],'GOLD_TAPE_31_Doors':['G31-03','G31-45','G31-23'],'Red_Library_Doors':['R26-04','R18-08','R27-47'],'GOLD_TAPE_27_Creaks':['G27-01','G27-05'],'Red_Library_Impacts':['R27-18'],'SSE_Library_GLASS':['GLAS']}
have=set(os.listdir('src/usc'))
for i in set(list(U)+json.load(open('usc_items.json'))):
    m=lic(i); assert 'publicdomain/zero' in m['metadata']['licenseurl'],i
    for f in m['files']:
        n=f['name']; d=re.sub(r'[^A-Za-z0-9._-]+','_',n.split('/')[-1])
        if n.lower().endswith('.wav') and (d in have or any(p in n for p in U.get(i,[]))): jobs.append((i,n,'usc/'+d,'USC Optical / Sunset Editorial archive (preserved by Craig Smith)','CC0 1.0'))
with ThreadPoolExecutor(5) as ex: list(ex.map(lambda a:one(*a),jobs))
json.dump(man,open('manifest.json','w'),indent=1); print('DONE',len(man),'of',len(jobs))
