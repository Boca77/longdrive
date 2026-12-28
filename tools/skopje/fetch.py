# reads only the row groups that touch the city, over https range requests
import requests,sys,time,io,re,pyarrow.parquet as pq,pyarrow as pa,pyarrow.compute as pc
from concurrent.futures import ThreadPoolExecutor
from where import box
kind,theme=sys.argv[1:3]
B='https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/'
W,E,S,N=box('fetch')
s=requests.Session();s.mount('https://',requests.adapters.HTTPAdapter(pool_maxsize=32,max_retries=4))
keys=[];tok=''
while True:
    r=s.get(B,params={'list-type':'2','prefix':f'release/2026-12-16.0/theme={theme}/type={kind}/',**({'continuation-token':tok} if tok else {})}).text
    keys+=[(k,int(n)) for k,n in re.findall(r'<Key>(.*?)</Key>.*?<Size>(\d+)</Size>',r)]
    m=re.search(r'<NextContinuationToken>(.*?)<',r)
    if not m: break
    tok=m[1]
class H(io.RawIOBase):
    def __init__(o,k,n): o.k,o.n,o.p,o.tail=k,n,0,None
    def seekable(o): return True
    def readable(o): return True
    def tell(o): return o.p
    def seek(o,a,w=0): o.p=a if w==0 else o.p+a if w==1 else o.n+a; return o.p
    def read(o,c=-1):
        if c<0:c=o.n-o.p
        if c==0:return b''
        a=o.p;o.p+=c
        if o.tail is None: o.t0=max(0,o.n-(1<<20)); o.tail=s.get(B+o.k,headers={'Range':f'bytes={o.t0}-{o.n-1}'}).content
        if a>=o.t0:return o.tail[a-o.t0:a-o.t0+c]
        r=s.get(B+o.k,headers={'Range':f'bytes={a}-{a+c-1}'});r.raise_for_status();return r.content
def one(kn):
    f=pq.ParquetFile(pa.PythonFile(H(*kn),'r'),pre_buffer=False);md=f.metadata
    ix={md.schema.column(i).path:i for i in range(md.num_columns)}
    st=lambda g,c:md.row_group(g).column(ix['bbox.'+c]).statistics
    gs=[g for g in range(md.num_row_groups) if st(g,'xmin').min<E and st(g,'xmax').max>W and st(g,'ymin').min<N and st(g,'ymax').max>S]
    out=[]
    for g in gs:
        t=f.read_row_group(g);b=t['bbox'].combine_chunks()
        x=lambda n:pc.struct_field(b,n)
        out.append(t.filter(pc.and_(pc.and_(pc.less(x('xmin'),E),pc.greater(x('xmax'),W)),pc.and_(pc.less(x('ymin'),N),pc.greater(x('ymax'),S)))))
    return out
t0=time.time()
with ThreadPoolExecutor(16) as ex: parts=[t for l in ex.map(one,keys) for t in l if t.num_rows]
t=pa.concat_tables(parts,promote_options='default');pq.write_table(t,kind+'.parquet')
print(kind,len(keys),'files',t.num_rows,'rows',round(time.time()-t0),'s')
