# src/script.json (Hershey script glyphs as strokes) and src/worlds.json (ambient light per place).
import json
L=open('raw/scripts.jhf').read().split('\n'); recs=[]; i=0
while i<len(L):
    l=L[i]; i+=1
    if len(l)<8: continue
    n=int(l[5:8]); b=l[8:]
    while len(b)<2*n and i<len(L): b+=L[i]; i+=1
    recs.append((n,b))
G={}
for k,(n,b) in enumerate(recs):
    st=[]; c=[]
    for j in range(1,n):
        p=b[2*j:2*j+2]
        if p==' R':
            if c: st.append(c); c=[]
        else: c.append([ord(p[0])-82,ord(p[1])-82])
    if c: st.append(c)
    G[chr(32+k)]=[ord(b[0])-82,ord(b[1])-82,st]
json.dump(G,open('src/script.json','w'),separators=(',',':'))
w=json.load(open('tmp/worlds.json')); json.dump({k.split('_')[0]:{'sh':[[round(x,4) for x in q] for q in v['sh']]} for k,v in w.items() if k.split('_')[0] in('kiara','spruit','stierberg','umhlanga')},open('src/worlds.json','w'))
