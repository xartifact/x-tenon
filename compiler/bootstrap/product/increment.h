// Included only in the CLI's private emitter translation unit. The raw compiler
// stays standalone. The replay gate is inactive except for a single proven edit.
static struct {
    const unsigned char *bytes;
    size_t n,cursor;
    uint32_t file,begin,end,*skipped;
    long delta;
} edit_map;

static uint32_t get32(const unsigned char *p) {
    return p[0]+256u*p[1]+65536u*p[2]+16777216u*p[3];
}
static void set32(unsigned char *p,uint32_t v) {
    for(int i=0;i<4;i++) p[i]=(unsigned char)(v>>(8*i));
}
void tenon_map(const unsigned char *old,size_t n,uint32_t file,uint32_t a,uint32_t b,long delta,uint32_t *counter) {
    edit_map.bytes=old;
    edit_map.n=n;
    edit_map.cursor=old?4+get32(old):0;
    edit_map.file=file;
    edit_map.begin=file+a;
    edit_map.end=file+b;
    edit_map.delta=delta;
    edit_map.skipped=counter;
}


static int restore_body(B pack,B index,U slot,B nodes) {
    if(!edit_map.bytes || edit_map.cursor+20>edit_map.n-8) return 0;
    const unsigned char *rec=edit_map.bytes+edit_map.cursor;
    size_t size=get32(rec+12);
    edit_map.cursor+=20+size+get32(rec+16);
    if(edit_map.cursor>edit_map.n-8 || !size || size+13>nodes.n) return 0;
    uint32_t name=get32(rec),stop=get32(rec+8);
    if(name<=edit_map.begin && edit_map.begin<stop) return 0;
    long shift=name>=edit_map.end?edit_map.delta:0;
    uint32_t base=get32(index.p+slot),now=get32(index.p+slot+4);
    if(name+shift!=now || stop<=name || stop>get32(edit_map.bytes) ||
       now+(size_t)(stop-name)>pack.n ||
       memcmp(pack.p+now,edit_map.bytes+4+name,stop-name)) return 0;
    // Nodes store file-local spans and bindings, except tag 2's absolute
    // callee identity (zero denotes an intrinsic). A later file moves as a
    // whole, so its local coordinates remain unchanged.
    long local=base==edit_map.file?shift:0;
    unsigned char *dst=nodes.p+13;
    memcpy(dst,rec+20,size);
    for(size_t i=0;i<size;i+=10) {
        unsigned char *node=dst+i;
        if(local) set32(node+2,get32(node+2)+local);
        uint32_t target=get32(node+6);
        if(*node==2) {
            if(target>=edit_map.end) set32(node+6,target+edit_map.delta);
        } else if(local && target) set32(node+6,target+local);
    }
    set32(nodes.p+5,13+size);
    (*edit_map.skipped)++;
    return 1;
}
static U session_body(B pack,B index,U slot,B nodes,B table,B stack,B row,U annotate) {
    if(annotate && restore_body(pack,index,slot,nodes)) return 0;
    return ft0000005_links_checkBody(pack,index,slot,nodes,table,stack,row,annotate);
}
#define ft0000005_links_checkBody session_body
