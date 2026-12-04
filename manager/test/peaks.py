import json, sys, glob, collections
def load(files):
    rows=[]
    for f in files:
        for l in open(f):
            if l.startswith('{'): rows.append(json.loads(l))
    return rows
def report(name, rows):
    by=collections.defaultdict(lambda: collections.defaultdict(list)); ph=collections.defaultdict(list)
    for r in rows:
        m=r['m']; by[m]['You'].append(r['pos'])
        for i,t in enumerate(r['rk']):
            if t=='P': continue
            tag=r['tiers'][t]; tier=tag.rstrip('*v'); by[m][tier].append(i+1)
            ph['peak' if tag.endswith('*') else 'trough' if tag.endswith('v') else 'other'].append(i+1)
    cities=['London','Rotterdam','Bremen','Berlin','Copenh.','Ghent']
    print('\n'+name, '(%d meetings)'%len(rows))
    print('%-8s'%'', ' '.join('%9s'%c for c in cities))
    for k in ['big','mid','small','x','You']:
        if any(by[m][k] for m in by): print('%-8s'%k, ' '.join('%9.1f'%(sum(by[m][k])/len(by[m][k])) if by[m][k] else '        -' for m in range(1,7)))
    tp=collections.defaultdict(list)
    for r in rows:
        for i,t in enumerate(r['rk']):
            if t=='P': continue
            tag=r['tiers'][t]; tier=tag.rstrip('*v'); k='peak' if tag.endswith('*') else 'trough' if tag.endswith('v') else 'build'
            tp[(tier,k)].append(i+1)
    print('  by phase: ' + '; '.join('%s %s'%(tier, ', '.join('%s %.1f'%(k, sum(tp[(tier,k)])/len(tp[(tier,k)])) for k in ['peak','build','trough'] if tp[(tier,k)])) for tier in ['big','mid','small']))
    if ph['peak']: print('rival avg place at a peak %.1f, in a trough %.1f, otherwise %.1f'%tuple(sum(ph[k])/len(ph[k]) for k in ['peak','trough','other']))
for spec in sys.argv[1:]:
    name, pat = spec.split('=')
    report(name, load(sorted(glob.glob(pat))))
