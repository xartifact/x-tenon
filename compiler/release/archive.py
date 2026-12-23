"""Package a verified release tree without local timestamps or uid/gid."""
import gzip,hashlib,sys,tarfile
from pathlib import Path

tree,archive=map(Path,sys.argv[1:])
manifest=tree/'SHA256SUMS'
files={}
for line in manifest.read_text().splitlines():
    digest,name=line.split('  ',1)
    if name in files or Path(name).is_absolute() or '..' in Path(name).parts:
        raise ValueError(name)
    files[name]=digest
files['SHA256SUMS']=hashlib.sha256(manifest.read_bytes()).hexdigest()
paths=sorted([tree,*tree.rglob('*')])
if {str(p.relative_to(tree)) for p in paths if not p.is_dir()}!=set(files):
    raise ValueError('inventory differs from manifest')
with archive.open('xb') as raw,gzip.GzipFile(filename='',fileobj=raw,mode='wb',mtime=0) as z,tarfile.open(fileobj=z,mode='w',format=tarfile.USTAR_FORMAT) as out:
    for p in paths:
        rel=str(p.relative_to(tree))
        if p.is_symlink() or p.suffix=='.tenon': raise ValueError(p)
        info=tarfile.TarInfo('tenon-cli' if p==tree else 'tenon-cli/'+rel)
        info.mode=0o755 if p.is_dir() or p.stat().st_mode&0o111 else 0o644
        if p.is_dir():
            info.type=tarfile.DIRTYPE
            out.addfile(info)
        else:
            if hashlib.sha256(p.read_bytes()).hexdigest()!=files[rel]: raise ValueError(p)
            info.size=p.stat().st_size
            with p.open('rb') as source: out.addfile(info,source)
