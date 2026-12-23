// The Tenon linker selects sites. This host validates and materializes byte
// ranges against one immutable frame set, never against intermediate text.
struct edit_range {
    uint32_t start,end;
    int file;
    const unsigned char *text;
    size_t size;
};
static struct edit_range *changes;
static size_t change_count, revised_size;
static unsigned char *revised;
static char candidate_id[65];
static int order_range(const void *a,const void *b) {
    const struct edit_range *x=a,*y=b;
    return (x->start>y->start)-(x->start<y->start);
}
static int index_arg(const char *s,uint32_t *value) {
    if(!s || !*s || strspn(s,"0123456789")!=strlen(s)) return 0;
    unsigned long n=strtoul(s,NULL,10);
    if(!n || n>1048576) return 0;
    *value=n;
    return 1;
}
static void store32(unsigned char *s,uint32_t v) {
    for(int i=0;i<4;i++) s[i]=v>>(8*i);
}
static int materialize_changes(void) {
    qsort(changes,change_count,sizeof *changes,order_range);
    revised=malloc(1048580);
    if(!revised) return 3;
    memcpy(revised,"TNP1",4);
    size_t k=0,p=4;
    for(int file=1;file<=files;file++) {
        size_t cursor=offsets[file],end=cursor+little(frames+cursor);
        size_t header=p;
        if(p+4>1048576) return 25;
        p+=4;
        while(k<change_count && changes[k].start<=end) {
            struct edit_range *x=changes+k++;
            if(x->start<cursor || x->end>end || p+x->start-cursor+x->size>1048576) return 25;
            x->file=file;
            memcpy(revised+p,frames+4+cursor,x->start-cursor);
            p+=x->start-cursor;
            memcpy(revised+p,x->text,x->size);
            p+=x->size;
            cursor=x->end;
        }
        if(p+end-cursor>1048576) return 25;
        memcpy(revised+p,frames+4+cursor,end-cursor);
        p+=end-cursor;
        store32(revised+header,p-header-4);
    }
    if(k!=change_count || (p==frame_size && !memcmp(frames,revised,p))) return 25;
    revised_size=p;
    digest(revised,p,candidate_id);
    return 0;
}
// The host only decodes framed edits. Tenon owns spelling and selection.
static unsigned char *payload;
static int collect_payloads(FILE *log) {
    if(fseek(log,0,SEEK_END)) return 3;
    long bytes=ftell(log);
    if(bytes<17 || (size_t)bytes>17L*frame_size+1048576L) return 25;
    rewind(log);
    payload=malloc(1048576);
    if(!payload) return 3;
    size_t used=0,capacity=0;
    while(bytes>0) {
        if(bytes<17 || fread(row,1,17,log)!=17 || row[0]!=3 || word(13)) return 25;
        uint32_t n=word(9);
        if(word(1)>word(5) || word(5)>frame_size-4 || n>1048576-used || n>bytes-17) return 25;
        if(change_count==capacity) {
            capacity=capacity?capacity*2:8;
            struct edit_range *more=realloc(changes,capacity*sizeof *changes);
            if(!more) return 3;
            changes=more;
        }
        if(fread(payload+used,1,n,log)!=n) return 25;
        changes[change_count++]=(struct edit_range){word(1),word(5),0,payload+used,n};
        used+=n;
        bytes-=17+n;
    }
    return materialize_changes();
}
static int plan_edit(char *entry,const char *name,const char *left,const char *right,
                     const char *extra,const char *value,const char *number) {
    phase="refactor";
    uint32_t a=0,b=0;
    if(!name && !extra && (!index_arg(left,&a)||!index_arg(right,&b)||a>=b||b>word(9))) return 25;
    unsigned char header[12];
    store32(header,owner+declaration); store32(header+4,extra?reused_stop:a); store32(header+8,b);
    FILE *raw=tmpfile(),*log=tmpfile();
    int result=3;
    if(!raw||!log || fwrite(header,1,12,raw)!=12 ||
       fwrite(frames+4,1,frame_size-4,raw)!=frame_size-4 ||
       fflush(raw)||fseek(raw,0,SEEK_SET)) goto done;
    pid_t child=fork();
    if(!child) {
        if(dup2(fileno(raw),0)<0 || dup2(fileno(log),1)<0) _exit(125);
        if(extra) {
            char *args[]={"query","/dev/stdin","transform",(char *)extra,(char *)value,
                          (char *)(number?number:""),NULL};
            _exit(tenon_query(6,args));
        }
        char *args[]={"query","/dev/stdin","plan",(char *)(name?name:""),NULL};
        _exit(tenon_query(4,args));
    }
    if(child<0) goto done;
    result=wait_child(child);
    if(!result) result=collect_payloads(log);
    if(!result && entry && verify_frames(revised,revised_size,entry)!=1) result=25;
done:
    if(raw) fclose(raw);
    if(log) fclose(log);
    return result;
}
static void quote_range(const unsigned char *src,size_t n) {
    putchar('"');
    for(size_t i=0;i<n;i++) {
        unsigned char c=src[i];
        if(c<32) printf("\\u%04x",c);
        else { if(c=='"'||c=='\\') putchar('\\'); putchar(c); }
    }
    putchar('"');
}
static int preserved;
static unsigned char certificate[17];
static const char *rule="closed-scalar-v1";
static void print_plan(void) {
    printf(",\"plan\":{\"candidate\":\"%s\",\"verified\":\"emit\",\"edits\":[",candidate_id);
    for(size_t i=0;i<change_count;i++) {
        const struct edit_range *x=changes+i;
        if(i) putchar(',');
        printf("{\"file\":"); quote(paths[x->file]);
        printf(",\"start\":%ld,\"end\":%ld,\"expected\":",x->start-offsets[x->file],x->end-offsets[x->file]);
        quote_range(frames+4+x->start,x->end-x->start);
        printf(",\"replacement\":"); quote_range(x->text,x->size);
        putchar('}');
    }
    printf("],\"preservation\":{\"rule\":\"%s\",\"verified\":%s",rule,preserved?"true":"false");
    if(preserved && certificate[0]==64)
        printf(",\"facts\":{\"functions\":%u,\"input\":\"%s\",\"effects\":\"read-only\",\"migratedCalls\":%u}",
               little(certificate+1),little(certificate+5)==2?"read Bytes":"U64",little(certificate+9));
    if(inventory) printf(",\"reuse\":{\"functions\":%u,\"reachable\":%u,\"proof\":\"rechecked\"}",reused_stop?reachable:0,reachable);
    printf("}}");
}

// Publish a complete, separate package. A single exclusive directory rename
// is the visibility boundary. Never emulate it with a check then rename.
static char *destination,*approved_candidate;
static const char *leaf(int i) {
    const char *p=strrchr(paths[i],'/');
    return p?p+1:paths[i];
}
static int write_member(int dir,const char *name,const void *data,size_t size) {
    int fd=openat(dir,name,O_CREAT|O_EXCL|O_WRONLY,0600);
    if(fd<0) return 0;
    int ok=write(fd,data,size)==(ssize_t)size;
    if(close(fd)) ok=0;
    return ok;
}
static int unchanged(int locked) {
    for(int i=1;i<=files;i++) {
        size_t n;
        unsigned char *bytes=snapshot(paths[i],&n);
        int same=bytes && n==little(frames+offsets[i]) && !memcmp(bytes,frames+offsets[i]+4,n);
        free(bytes);
        if(!same) return 0;
    }
    if(locked) {
        size_t n;
        unsigned char *bytes=snapshot("Tenon.pkg",&n);
        int same=bytes && n==manifest_size && !memcmp(bytes,manifest,n);
        free(bytes);
        if(!same || lock_project(0,NULL)) return 0;
    }
    return 1;
}
static int publish_package(char *entry,int locked) {
    phase="publish";
    if(strcmp(candidate_id,approved_candidate)) return 23;
    if(files>1024) return 3;
    char temp[PATH_MAX],list[65537],record[160],a[65];
    if(snprintf(temp,sizeof temp,"%s/export",work)>=(int)sizeof temp || mkdir(temp,0700)) return 3;
    int dir=open(temp,O_RDONLY|O_DIRECTORY);
    if(dir<0) { rmdir(temp); return 3; }
    int status=3,written=0;
    size_t at=4;
    int size=snprintf(list,sizeof list,"%s.start\n",entry);
    if(size<0 || size>=(int)sizeof list) goto done;
    for(int i=1;i<=files;i++) {
        const char *name=leaf(i);
        if(!*name || strstr(name,"..") || strpbrk(name,"\n\r") ||
           !strcmp(name,"Tenon.pkg") || !strcmp(name,"Tenon.lock")) goto done;
        int n=snprintf(list+size,sizeof list-size,"%s\n",name);
        if(n<0 || n>=(int)sizeof list-size) goto done;
        size+=n;
        if(at+4>revised_size) goto done;
        size_t count=little(revised+at);
        at+=4;
        if(at+count>revised_size || !write_member(dir,name,revised+at,count)) goto done;
        written=i;
        at+=count;
    }
    if(at!=revised_size) goto done;
    digest(list,size,a);
    int length=snprintf(record,sizeof record,"tenon-local-v1\n%s\n%s\n",a,candidate_id);
    if(!write_member(dir,"Tenon.pkg",list,size) || !write_member(dir,"Tenon.lock",record,length)) goto done;
    if(!unchanged(locked)) { status=22; goto done; }
#ifdef __APPLE__
    if(renamex_np(temp,destination,RENAME_EXCL)) goto done;
#elif defined(__linux__)
    if(renameat2(AT_FDCWD,temp,AT_FDCWD,destination,RENAME_NOREPLACE)) goto done;
#else
    goto done;
#endif
    status=0;
done:
    if(status) {
        for(int i=1;i<=written;i++) unlinkat(dir,leaf(i),0);
        unlinkat(dir,"Tenon.pkg",0);
        unlinkat(dir,"Tenon.lock",0);
    }
    close(dir);
    if(status) rmdir(temp);
    return status;
}
