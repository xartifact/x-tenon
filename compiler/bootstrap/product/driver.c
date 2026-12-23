#ifdef __linux__
#define _GNU_SOURCE
#endif
// POSIX host boundary. The Tenon compiler resolves symbols. The host validates framed edits.
#define _XOPEN_SOURCE 700
#define _DARWIN_C_SOURCE
#define _POSIX_C_SOURCE 200809L
#include <errno.h>
#include <fcntl.h>
#include <limits.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/mman.h>
#include <sys/wait.h>
#include <unistd.h>

extern int tenon_emit(int argc, char **argv);

static char work[PATH_MAX], pack[PATH_MAX], source[PATH_MAX], binary[PATH_MAX];
static char prior[PATH_MAX], next[PATH_MAX];
static void cleanup(void) {
    unlink(prior);
    unlink(next);
    unlink(binary);
    unlink(source);
    unlink(pack);
    rmdir(work);
}
static int problem(const char *path) {
    fprintf(stderr, "tenon: %s: %s\n", path, strerror(errno));
    return 3;
}
static int usage(void) {
    fputs("usage: tenon lock | tenon build --locked -o OUT\n"
          "       tenon check FILE... --entry MODULE.start [--format json|agent] [--suggest] [--expect-snapshot SHA256]\n"
          "       tenon refactor FILE... --entry MODULE.start --at FILE BYTE (--rename NAME | --swap I J | --extract NAME | --move MODULE | --add-param NAME U64_LITERAL) [--expect-snapshot SHA256 --candidate SHA256 --publish DIR [--require-proof]]\n"
          "       tenon serve FILE... --entry MODULE.start [--incremental] | tenon serve --locked [--incremental]\n"
          "       tenon query FILE... --entry MODULE.start --at FILE BYTE [--at FILE BYTE ...] [--expect-snapshot SHA256]\n"
          "       tenon review [--evidence] FILE... --entry MODULE.start\n"
          "       tenon stage FILE... --entry MODULE.start --expect-snapshot SHA256 (--approve ID | --restore-c TRUSTED.c) -o NEW\n"
          "       tenon build FILE... --entry MODULE.start -o OUT\n"
          "       tenon emit FILE... --entry MODULE.start -o OUT.c\n"
          "       tenon FILE | tenon PACK MODULE\n", stderr);
    return 2;
}
static const char *diagnosis(int code) {
    switch (code) {
    case 1: return "invalid syntax";
    case 2: return "unsupported construct, recursive call or missing public start() -> U64";
    case 3: return "input limit exceeded";
    case 4: return "unknown binding";
    case 5: return "duplicate declaration";
    case 6: return "invalid or missing import";
    case 7: return "unknown function";
    case 8: return "invalid UTF-8";
    case 9: return "private declaration";
    case 10: return "wrong argument count";
    case 11: return "ambiguous receiver";
    case 12: return "duplicate module";
    case 13: return "type mismatch";
    case 14: return "immutable binding";
    case 15: return "missing return";
    case 16: return "integer out of range";
    case 17: return "unreachable statement";
    case 18: return "argument mode mismatch";
    case 21: return "overlapping access";
    default: return "generation failed";
    }
}
static int wait_child(pid_t pid) {
    if (pid < 0) return problem("fork");
    int status;
    while (waitpid(pid, &status, 0) < 0) {
        if (errno != EINTR) return problem("waitpid");
    }
    return WIFEXITED(status) ? WEXITSTATUS(status) : 128 + WTERMSIG(status);
}
static int append(FILE *fp, const char *path, const struct stat *dst) {
    struct stat st;
    if (stat(path, &st)) return problem(path);
    if (!S_ISREG(st.st_mode) || (dst && st.st_dev == dst->st_dev && st.st_ino == dst->st_ino)) {
        fprintf(stderr, "tenon: expected a regular source distinct from output: %s\n", path);
        return 3;
    }
    long pos = ftell(fp);
    if (pos < 0 || st.st_size < 0 || st.st_size > 1048576 - pos) {
        fputs("tenon: source frames exceed 1 MiB\n", stderr);
        return 3;
    }
    FILE *in = fopen(path, "rb");
    if (!in) return problem(path);
    uint32_t len = (uint32_t)st.st_size;
    for (unsigned i=0; i<4; ++i) fputc((len >> (8*i)) & 255, fp);
    unsigned char buf[16384];
    while (len) {
        size_t n = len < sizeof buf ? len : sizeof buf;
        if (fread(buf, 1, n, in) != n || fwrite(buf, 1, n, fp) != n) break;
        len -= n;
    }
    int bad = len || fgetc(in) != EOF || ferror(in) || ferror(fp);
    if (fclose(in) || bad) {
        fprintf(stderr, "tenon: incomplete or changed input: %s\n", path);
        return 3;
    }
    return 0;
}
extern int tenon_check(int, char **);
static int json;
static const char *phase = "input";
static unsigned char row[17];
static int files;
static char **paths;
static long *offsets;

static void quote(const char *s) {
    putchar('"');
    for (;*s;s++) {
        unsigned char c=*s;
        if (c<32) printf("\\u%04x",c);
        else { if(c=='"' || c=='\\') putchar('\\'); putchar(c); }
    }
    putchar('"');
}
static uint32_t word(int i) {
    uint32_t v=0;
    for(int j=3;j>=0;j--) v=v*256+row[i+j];
    return v;
}
// Only on rejection. Match the checker's last record against the emitter status.
static void explain(int code) {
    FILE *src=fopen(pack,"rb"), *raw=tmpfile(), *log=tmpfile();
    if(!src || !raw || !log) goto done;
    if(fseek(src,4,SEEK_SET)) goto done;
    int c;
    while((c=fgetc(src))!=EOF) if(fputc(c,raw)==EOF) goto done;
    if(ferror(src) || fflush(raw) || fseek(raw,0,SEEK_SET)) goto done;
    pid_t child=fork();
    if(!child) {
        if(dup2(fileno(raw),0)<0 || dup2(fileno(log),1)<0) _exit(125);
        char *args[]={"checker","/dev/stdin",NULL};
        _exit(tenon_check(2,args));
    }
    if(wait_child(child)!=code || fseek(log,-17,SEEK_END) ||
       fread(row,1,17,log)!=17 || row[0]!=code) memset(row,0,sizeof row);
done:
    if(src) fclose(src);
    if(raw) fclose(raw);
    if(log) fclose(log);
}

#include "project.h"
#include "cache.h"
static int agent;
static unsigned char *frames;
static char revision[65];
static unsigned offered_count;
static unsigned *probe_order; // non-null only in a migration child
static size_t frame_size;
static int identify_frames(const char *entry) {
    // Fixed-width component hashes keep paths and the selected entry unambiguous.
    char *parts=calloc((size_t)files+4,65);
    if(!parts) return 3;
    digest(TENON_ID,strlen(TENON_ID),parts);
    digest(entry,strlen(entry),parts+64);
    digest(frames,frame_size,parts+128);
    for(int i=1;i<=files;i++) digest(paths[i],strlen(paths[i]),parts+64*(i+2));
    digest(parts,64*(files+3),revision);
    free(parts);
    return 0;
}
static int identify(const char *entry) {
    size_t n;
    frames=snapshot(pack,&n);
    if(!frames) return 3;
    frame_size=n;
    return identify_frames(entry);
}
static void context(int n,uint32_t at) {
    unsigned char *data=frames+offsets[n]+4;
    uint32_t size=little(data-4);
    if(at>size) return;
    unsigned line=1,start=0,end=at;
    for(unsigned i=0;i<at;i++) if(data[i]=='\n') {line++;start=i+1;}
    while(end<size && data[end]!='\n' && data[end]!='\r') end++;
    printf(",\"line\":%u,\"byteColumn\":%u,\"excerpt\":",line,at-start+1);
    if(end-start>512 || memchr(data+start,0,end-start) || row[0]==8) printf("null");
    else {
        char excerpt[513];
        memcpy(excerpt,data+start,end-start);
        excerpt[end-start]=0;
        quote(excerpt);
    }
}
static void location(int i) {
    for(int n=1;n<=files;n++) {
        if(offsets[n]!=word(i)) continue;
        printf("{\"file\":"); quote(paths[n]);
        printf(",\"byte\":%u",word(i+4));
        if(agent && frames) context(n,word(i+4));
        putchar('}');
        return;
    }
    printf("null");
}
#include "repair.h"
extern int tenon_query(int,char **);
static FILE *relations;
static int inventory;
static uint32_t owner, declaration;
static int load_relations(void) {
    FILE *raw=tmpfile();
    relations=tmpfile();
    if(!raw || !relations || fwrite(frames+4,1,frame_size-4,raw)!=frame_size-4 ||
       fflush(raw) || fseek(raw,0,SEEK_SET)) {
        if(raw) fclose(raw);
        return 3;
    }
    pid_t child=fork();
    if(!child) {
        if(dup2(fileno(raw),0)<0 || dup2(fileno(relations),1)<0) _exit(125);
        char *args[]={"query","/dev/stdin",inventory?"inventory":"lookup",NULL};
        _exit(tenon_query(3,args));
    }
    fclose(raw);
    if(child<0 || wait_child(child) || fseek(relations,0,SEEK_SET)) return 3;
    return 0;
}
#define QUERY_LIMIT 256
static struct request { const char *file,*position; uint32_t symbol; } requests[QUERY_LIMIT];
static size_t request_count;
static int locate_request(const struct request *request,uint32_t *base,uint32_t *offset) {
    const char *position=request->position;
    if(!*position || strspn(position,"0123456789")!=strlen(position)) return 24;
    unsigned long at=strtoul(position,NULL,10);
    int file=1;
    while(file<=files && strcmp(request->file,paths[file])) file++;
    if(file>files || at>=little(frames+offsets[file])) return 24;
    *base=offsets[file]; *offset=at;
    return 0;
}
static int resolve_position(void) {
    phase="query";
    uint32_t file,at;
    int status=locate_request(requests,&file,&at);
    if(status) return status;
    if(load_relations()) return 3;
    // Resolve the selected token, then locate its declaration even for forward calls.
    size_t n;
    while((n=fread(row,1,17,relations))==17) {
        if(row[0]==254 || word(1)!=file || word(5)!=at) continue;
        owner=row[0]==255?word(1):word(9);
        declaration=row[0]==255?word(5):word(13);
    }
    if(n || ferror(relations)) return 3;
    if(!owner) return 24;
    rewind(relations);
    while(fread(row,1,17,relations)==17)
        if(row[0]==255 && word(1)==owner && word(5)==declaration) return 0;
    return 3;
}
// Batch queries use raw byte identities only within this snapshot.
// Reverse traversal builds each declaration's caller list in source order.
static unsigned char *batch_rows;
static size_t row_count;
static uint32_t *definitions,*heads,*following;
static int lookup_batch(void);
static int index_rows(void);
static int resolve_batch(void) {
    phase="query";
    if(load_relations() || fseek(relations,0,SEEK_END)) return 3;
    long bytes=ftell(relations);
    if(bytes<=0 || bytes%17 || bytes/17>(long)frame_size) return 3;
    rewind(relations);
    row_count=bytes/17;
    batch_rows=malloc(bytes);
    if(!batch_rows || fread(batch_rows,1,bytes,relations)!=(size_t)bytes) return 3;
    return index_rows();
}
static int index_rows(void) {
    definitions=calloc(frame_size,sizeof *definitions);
    heads=calloc(frame_size,sizeof *heads);
    following=calloc(row_count+1,sizeof *following);
    if(!definitions || !heads || !following) return 3;
    for(uint32_t i=row_count;i;i--) {
        const unsigned char *r=batch_rows+(i-1)*17;
        uint32_t at=little(r+1)+little(r+5);
        if(at>=frame_size) return 3;
        definitions[at]=i;
        if(*r==255) continue;
        uint32_t target=little(r+9)+little(r+13);
        if(*r || target>=frame_size) return 3;
        following[i]=heads[target];
        heads[target]=i;
    }
    return lookup_batch();
}
static int lookup_batch(void) {
    for(size_t i=0;i<request_count;i++) {
        uint32_t file,at;
        int status=locate_request(&requests[i],&file,&at);
        if(status) return status;
        uint32_t id=file+at,slot=definitions[id];
        if(!slot) return 24;
        const unsigned char *r=batch_rows+(slot-1)*17;
        if(!*r) id=little(r+9)+little(r+13);
        if(!id || !definitions[id] || batch_rows[(definitions[id]-1)*17]!=255) return 24;
        requests[i].symbol=id;
    }
    return 0;
}
static void symbol_header(void) {
    printf("{\"arity\":%u,\"public\":%s,\"declaration\":",word(9),word(13)?"true":"false");
    location(1);
    printf(",\"calls\":[");
}
static void print_relations(void) {
    if(batch_rows) {
        printf(",\"symbols\":[");
        for(size_t i=0;i<request_count;i++) {
            if(i) putchar(',');
            uint32_t id=requests[i].symbol;
            memcpy(row,batch_rows+(definitions[id]-1)*17,17);
            symbol_header();
            for(uint32_t j=heads[id];j;j=following[j]) {
                if(j!=heads[id]) putchar(',');
                memcpy(row,batch_rows+(j-1)*17,17);
                location(1);
            }
            printf("]}");
        }
        putchar(']');
        return;
    }
    printf(",\"symbol\":");
    symbol_header();
    rewind(relations);
    int comma=0;
    while(fread(row,1,17,relations)==17) {
        if(row[0] || word(9)!=owner || word(13)!=declaration) continue;
        if(comma++) putchar(',');
        location(1);
    }
    printf("]}");
}
// One process, one immutable snapshot. No edits or path arguments on the wire.
static int matches_bytes(const char *path,const void *expected_bytes,size_t size) {
    int fd=open(path,O_RDONLY|O_NONBLOCK);
    if(fd<0) return 0;
    struct stat st;
    int ok=!fstat(fd,&st) && S_ISREG(st.st_mode) && st.st_size==(off_t)size;
    const unsigned char *p=expected_bytes;
    unsigned char buf[16384];
    while(ok && size) {
        size_t n=size<sizeof buf?size:sizeof buf;
        if(read(fd,buf,n)!=(ssize_t)n || memcmp(buf,p,n)) ok=0;
        size-=n;
        p+=n;
    }
    if(ok && read(fd,buf,1)!=0) ok=0;
    close(fd);
    return ok;
}
static int current_inputs(int locked) {
    if(locked) {
        char a[65],b[65],record[160];
        digest(manifest,manifest_size,a);
        digest(frames,frame_size,b);
        int len=snprintf(record,sizeof record,"tenon-local-v1\n%s\n%s\n",a,b);
        if(!regular("Tenon.pkg",NULL) || !regular("Tenon.lock",NULL) ||
           !matches_bytes("Tenon.pkg",manifest,manifest_size) ||
           !matches_bytes("Tenon.lock",record,len)) return 0;
    }
    for(int i=1;i<=files;i++) {
        unsigned char *p=frames+offsets[i];
        if((locked && !regular(paths[i],NULL)) || !matches_bytes(paths[i],p+4,little(p))) return 0;
    }
    return 1;
}
static int parse_sites(char *s) {
    request_count=0;
    while(*s) {
        if(request_count==QUERY_LIMIT || !strchr("123456789",*s)) return 24;
        char *end;
        unsigned long file=strtoul(s,&end,10);
        if(file>(unsigned long)files || *end!=':') return 24;
        char *position=end+1;
        s=position+strspn(position,"0123456789");
        if(s==position || (*s && (*s!=' ' || !s[1]))) return 24;
        if(*s) *s++=0;
        requests[request_count++]=(struct request){paths[file],position,0};
    }
    return request_count?lookup_batch():24;
}
// Session overlays never replace the baseline used to detect external changes.
struct view {
    unsigned char *data,*rows;
    long *bases;
    size_t size;
    uint32_t *defs,*first,*links;
    size_t count;
};
static struct view disk;
static struct view capture(void) {
    return (struct view){frames,batch_rows,offsets,frame_size,definitions,heads,following,row_count};
}
static void activate(struct view v) {
    frames=v.data; batch_rows=v.rows; offsets=v.bases; frame_size=v.size;
    definitions=v.defs; heads=v.first; following=v.links; row_count=v.count;
}
static void discard(struct view v) {
    if(v.data!=disk.data) { free(v.data); free(v.bases); }
    free(v.rows); free(v.defs); free(v.first); free(v.links);
}
static int baseline_current(int locked) {
    struct view live=capture();
    activate(disk);
    int ok=current_inputs(locked);
    activate(live);
    return ok;
}
static void store_word(unsigned char *dst,uint32_t value) {
    for(int i=0;i<4;i++) dst[i]=(unsigned char)(value>>(8*i));
}
static int field(char **s,unsigned long *v) {
    if(**s<'0' || **s>'9') return 0;
    *v=strtoul(*s,s,10);
    if(**s!=' ' || *v>1048576) return 0;
    (*s)++;
    return 1;
}
// Only reuse name resolution. Numeric changes can affect bounds and ownership,
// so the emitter must still validate every candidate before this step.
static int relation_stable(const unsigned char *src,size_t len,size_t a,size_t b,
                           const unsigned char *replacement,size_t n) {
    if(a==b && (!a || src[a-1]=='\n') && n>=3 &&
       replacement[0]=='/' && replacement[1]=='/' && replacement[n-1]=='\n') {
        for(size_t i=2;i<n-1;i++) if(replacement[i]<32 || replacement[i]>126) return 0;
        return 1;
    }
    if(!a || b==len || a==b || !n || src[a-1]!=' ' ||
       !strchr(" ,)}\n",src[b])) return 0;
    for(size_t i=a;i<b;i++) if(src[i]<'0' || src[i]>'9') return 0;
    for(size_t i=0;i<n;i++) if(replacement[i]<'0' || replacement[i]>'9') return 0;
    return 1;
}
static int rebase(struct view old,uint32_t file,uint32_t end,long delta) {
    // Keep row IDs and caller chains. Only the suffix's byte keys move.
    row_count=old.count;
    batch_rows=malloc(row_count*17);
    following=malloc((row_count+1)*sizeof *following);
    definitions=calloc(frame_size,sizeof *definitions);
    heads=calloc(frame_size,sizeof *heads);
    if(!batch_rows || !following || !definitions || !heads) return 3;
    memcpy(batch_rows,old.rows,row_count*17);
    memcpy(following,old.links,(row_count+1)*sizeof *following);
    for(size_t i=0;i<row_count;i++) {
        unsigned char *r=batch_rows+17*i;
        uint32_t key=little(r+1)+little(r+5);
        for(int j=1;j<=(*r==255?1:9);j+=8) {
            uint32_t base=little(r+j),pos=little(r+j+4);
            if(base>file) store_word(r+j,base+delta);
            else if(base==file && pos>=end) store_word(r+j+4,pos+delta);
        }
        uint32_t moved=little(r+1)+little(r+5);
        if(moved>=frame_size || definitions[moved]) return 3;
        definitions[moved]=old.defs[key];
        heads[moved]=old.first[key];
    }
    return 0;
}
// Only the previous successful emission of this process is eligible. No
// TENON_CACHE reads. The emitter owns dependency comparison and validation.
static int session_units;
extern void tenon_map(const unsigned char *,size_t,uint32_t,uint32_t,uint32_t,long,uint32_t *);
static uint32_t *skipped_bodies;
struct journal {
    unsigned char *data;
    size_t size;
    uint32_t hits,total;
};
static struct journal accepted_units;
static int stage_units(struct journal *staged) {
    size_t n=staged->size;
    if(!staged->data || n<frame_size+8 ||
       little(staged->data)!=frame_size-4 ||
       memcmp(staged->data+4,frames+4,frame_size-4)) return 3;
    // Reject truncated records before allowing a subsequent replay.
    size_t pos=frame_size;
    while(pos<n-8) {
        if(n-8-pos<20) return 3;
        size_t nodes=little(staged->data+pos+12);
        size_t generated=little(staged->data+pos+16);
        if(nodes%10 || nodes+generated>n-8-pos-20) return 3;
        pos+=20+nodes+generated;
        staged->total++;
    }
    staged->hits=little(staged->data+n-8);
    return !staged->total || staged->hits>staged->total ||
           staged->total!=little(staged->data+n-4)?3:0;
}
// Fork inherits both immutable inputs. Drain the new journal before waiting:
// a successful emission is usually much larger than a pipe buffer.
extern int tenon_generate(unsigned char *,size_t,unsigned char *,size_t,char *);
static int stream_units(char *entry,struct journal *staged) {
    int fd[2];
    if(pipe(fd)) return 3;
    pid_t pid=fork();
    if(!pid) {
        close(fd[0]);
        if(dup2(fd[1],2)<0 || !freopen(source,"wb",stdout)) _exit(125);
        close(fd[1]);
        _exit(tenon_generate(frames+4,frame_size-4,accepted_units.data,accepted_units.size,entry));
    }
    close(fd[1]);
    if(pid<0) { close(fd[0]); return 3; }
    size_t limit=160u*1024*1024,capacity=0;
    int bad=0;
    for(;;) {
        unsigned char chunk[32768];
        ssize_t n=read(fd[0],chunk,sizeof chunk);
        if(n<0 && errno==EINTR) continue;
        if(!n) break;
        if(n<0 || staged->size+(size_t)n>limit) { bad=1; break; }
        if(staged->size+n>capacity) {
            capacity=capacity?capacity*2:sizeof chunk;
            if(capacity>limit) capacity=limit;
            unsigned char *p=realloc(staged->data,capacity);
            if(!p) { bad=1; break; }
            staged->data=p;
        }
        memcpy(staged->data+staged->size,chunk,n);
        staged->size+=n;
    }
    close(fd[0]);
    int rc=wait_child(pid);
    if(bad) return 3;
    if(rc) return rc;
    return stage_units(staged);
}
static int verify_overlay(unsigned char *data,size_t size,char *entry,struct journal *staged) {
    if(!session_units) return verify_frames(data,size,entry)==1?0:25;
    if(stream_units(entry,staged)) return 25;
    size_t n;
    unsigned char *bytes=snapshot(source,&n);
    if(!bytes) return 3;
    digest(bytes,n,fix.generated);
    free(bytes);
    return 0;
}
extern int tenon_body(unsigned char *,size_t,unsigned char *,size_t,unsigned,unsigned,unsigned);
static int body_change(struct view old,size_t file,size_t a,size_t b,long delta) {
    unsigned char *journal=accepted_units.data;
    for(size_t i=old.size;i<accepted_units.size-8;) {
        unsigned char *r=journal+i;
        size_t name=little(r),stop=little(r+8);
        if(name>=file && name<file+a && file+b<stop && stop<=file+little(old.data+file))
            return tenon_body(old.data+file+4,little(old.data+file),frames+file+4,
                              little(frames+file),name-file,a,stop-file+delta);
        i+=20+little(r+12)+little(r+16);
    }
    return 0;
}
static uint32_t owner_base(uint32_t pos) {
    int lo=1,hi=files+1;
    while(lo+1<hi) {
        int mid=(lo+hi)/2;
        if(offsets[mid]<=pos) lo=mid;
        else hi=mid;
    }
    return offsets[lo];
}
static int site_order(const void *a,const void *b) {
    return (int)little((const unsigned char *)a+5)-(int)little((const unsigned char *)b+5);
}
// Only body edits preserve declaration order, visibility and arity. Rebuild
// lexical call order from the verified postfix nodes without another parse.
static int journal_rows(struct view old,struct journal staged) {
    batch_rows=malloc(frame_size*17);
    if(!batch_rows) return 3;
    size_t prior=0;
    for(size_t i=frame_size;i<staged.size-8;) {
        unsigned char *r=staged.data+i;
        size_t size=little(r+12);
        uint32_t name=little(r),file=owner_base(name);
        while(prior<old.count && old.rows[prior*17]!=255) prior++;
        if(prior==old.count || row_count>=frame_size) return 3;
        unsigned char *out=batch_rows+17*row_count++;
        memcpy(out,old.rows+17*prior++,17);
        store_word(out+1,file);
        store_word(out+5,name-file);
        size_t first=row_count;
        for(size_t j=0;j<size;j+=10) {
            unsigned char *node=r+20+j;
            uint32_t target=little(node+6);
            if(*node!=2 || !target) continue;
            if(row_count>=frame_size) return 3;
            uint32_t owner=owner_base(target);
            out=batch_rows+17*row_count++;
            *out=0;
            store_word(out+1,file);
            store_word(out+5,little(node+2));
            store_word(out+9,owner);
            store_word(out+13,target-owner);
        }
        qsort(batch_rows+first*17,row_count-first,17,site_order);
        i+=20+size+little(r+16);
    }
    return index_rows();
}
static int commit_overlay(unsigned char *data,size_t size,long *bases,char *entry,
                          size_t base,size_t a,size_t b,size_t n,long delta) {
    struct view old=capture();
    activate((struct view){.data=data,.bases=bases,.size=size});
    struct journal staged={0};
    int reuse_rows=base && relation_stable(old.data+base,little(old.data+base-4),a,b,data+base+a,n);
    int body=base && session_units && !reuse_rows && body_change(old,base-4,a,b,delta);
    if(session_units) {
        *skipped_bodies=0;
        if(reuse_rows || body) tenon_map(accepted_units.data,accepted_units.size,base-4,a,b,delta,skipped_bodies);
    }
    int status=verify_overlay(data,size,entry,&staged);
    tenon_map(NULL,0,0,0,0,0,NULL);
    unlink(source);
    request_count=0;
    if(!status) status=reuse_rows?rebase(old,base-4,b,delta):body?journal_rows(old,staged):resolve_batch();
    if(relations) { fclose(relations); relations=NULL; }
    if(!status) status=identify_frames(entry);
    if(status) {
        free(staged.data);
        discard(capture());
        activate(old);
        return status;
    }
    discard(old);
    if(probe_order) { free(staged.data); return 0; }
    offered_count=0;
    printf("{\"error\":null,\"snapshot\":\"%s\",\"mode\":\"%s\",\"reusedRows\":%zu",
           revision,reuse_rows?"rebase":"rebuild",reuse_rows?row_count:0);
    if(session_units) {
        free(accepted_units.data);
        accepted_units=staged;
        printf(",\"skippedBodies\":%u",*skipped_bodies);
        printf(",\"functions\":{\"reused\":%u,\"checked\":%u,\"journalBytes\":%zu},\"cSha256\":\"%s\"",
               staged.hits,staged.total-staged.hits,staged.size,fix.generated);
    }
    puts("}");
    return 0;
}
static int patch(char *s,char *entry,int guarded) {
    if(strlen(s)<65 || s[64]!=' ') return 24;
    if(memcmp(s,revision,64)) return 22;
    s+=65;
    unsigned long f,a,b;
    if(!field(&s,&f) || !f || f>(unsigned)files || !field(&s,&a) ||
       !field(&s,&b) || a>b || b>little(frames+offsets[f])) return 24;
    if(guarded) {
        char *space=strchr(s,' ');
        if(!space || b==a || (size_t)(space-s)!=2*(b-a)) return 24;
        *space=0;
        if(strspn(s,"0123456789abcdef")!=strlen(s)) return 24;
        for(size_t i=0;i<b-a;i++) {
            char pair[]={s[2*i],s[2*i+1],0};
            if(strtol(pair,NULL,16)!=frames[offsets[f]+4+a+i]) return 27;
        }
        s=space+1;
    }
    size_t n=strlen(s);
    if(n%2 || strspn(s,"0123456789abcdef")!=n) return 24;
    n/=2;
    long delta=(long)n-(long)(b-a);
    size_t size=frame_size+delta;
    if(size>1048580) return 24;
    unsigned char *data=malloc(size);
    long *bases=calloc(files+1,sizeof *bases);
    if(!data || !bases) { free(data); free(bases); return 3; }
    size_t base=offsets[f]+4;
    memcpy(data,frames,base+a);
    for(size_t i=0;i<n;i++) {
        char pair[]={s[2*i],s[2*i+1],0};
        data[base+a+i]=(unsigned char)strtol(pair,NULL,16);
    }
    memcpy(data+base+a+n,frames+base+b,frame_size-base-b);
    store_word(data+offsets[f],little(frames+offsets[f])+delta);
    for(int i=1;i<=files;i++) bases[i]=offsets[i]+(i>(int)f?delta:0);
    return commit_overlay(data,size,bases,entry,base,a,b,n,delta);
}
static int transaction(char *s,char *entry);
static int intent(char *s,char *entry,int multiple,int numbered);
enum { CHOICE_LIMIT=160 };
struct choice { uint32_t number,id,key,arity; unsigned kind; };
static struct choice offered[CHOICE_LIMIT];
static char offered_revision[65];
static const char *operations[]={"","swap","rename","extract","add-param","move"};

static int choices(char *s) {
    if(strlen(s)<65 || s[64]!=' ') return 24;
    if(memcmp(s,revision,64)) return 22;
    s+=65;
    char *keys[32]={s};
    unsigned count=1;
    if(!*s) return 24;
    for(char *p=s;*p;p++) {
        if(*p==' ') {
            if(p==s || !p[1] || p[1]==' ' || count==32) return 24;
            keys[count++]=p+1;
        } else if(!word_byte(*p) && *p!='.') return 24;
    }
    FILE *input=tmpfile(),*out=tmpfile();
    int status=3;
    if(!input || !out || fwrite(frames+4,1,frame_size-4,input)!=frame_size-4 ||
       fflush(input) || fseek(input,0,SEEK_SET)) goto done;
    pid_t child=fork();
    if(!child) {
        if(dup2(fileno(input),0)<0 || dup2(fileno(out),1)<0) _exit(125);
        char *args[]={"query","/dev/stdin","options",s,NULL};
        _exit(tenon_query(4,args));
    }
    if(child<0) goto done;
    int rc=wait_child(child);
    if(rc) { status=(rc==24 || rc==25)?rc:3; goto done; }
    if(fseek(out,0,SEEK_SET)) goto done;
    struct choice next[CHOICE_LIMIT];
    unsigned n=0;
    size_t bytes;
    while((bytes=fread(row,1,17,out))) {
        if(bytes!=17 || n==CHOICE_LIMIT || !row[0] || row[0]>5 || word(13)>=count) goto done;
        uint32_t id=word(1)+word(5);
        if(id>=frame_size || !definitions[id]) goto done;
        const unsigned char *decl=batch_rows+17*(definitions[id]-1);
        if(*decl!=255) goto done;
        for(unsigned j=0;j<n;j++) if(next[j].number==word(9)) { status=24; goto done; }
        next[n++]=(struct choice){word(9),id,word(13),little(decl+9),row[0]};
    }
    if(!n || ferror(out)) goto done;
    for(unsigned j=1;j<count;j++) keys[j][-1]=0;
    memcpy(offered,next,n*sizeof *next);
    offered_count=n;
    memcpy(offered_revision,revision,65);
    if(probe_order) { status=0; goto done; }
    printf("{\"error\":null,\"snapshot\":\"%s\",\"choices\":[",revision);
    for(unsigned i=0;i<n;i++) {
        struct choice x=next[i];
        printf("%s{\"id\":%u,\"target\":",i?",":"",x.number);
        quote(keys[x.key]);
        printf(",\"op\":\"%s\",\"arity\":%u}",operations[x.kind],x.arity);
    }
    puts("]}");
    status=0;
done:
    if(input) fclose(input);
    if(out) fclose(out);
    return status;
}
// Run the complete numbered transaction in a disposable copy. Candidate IDs
// are meaningful only for this revision. No changes to the parent's menu.
static int migration(char *s,char *entry) {
    if(strlen(s)<65 || s[64]!=' ') return 24;
    if(memcmp(s,revision,64)) return 22;
    char *key=s+65,*module=strchr(key,' ');
    if(!module) return 24;
    *module++=0;
    char *name=strchr(module,' ');
    if(!name) return 24;
    *name++=0;
    char *dot=strchr(key,'.');
    if(!dot || dot==key || !dot[1] || strchr(dot+1,'.') ||
       !*module || !*name || strlen(name)>128 || strlen(module)>128 ||
       !strcmp(name,dot+1) || (strlen(module)==(size_t)(dot-key) && !memcmp(module,key,strlen(module)))) return 24;
    for(char *p=module;*p;p++) if(!word_byte(*p)) return 24;
    for(char *p=name;*p;p++) if(!word_byte(*p)) return 24;
    pid_t pid=fork();
    if(pid) return wait_child(pid);
    unsigned order[2]={0};
    probe_order=order;
    int status=choices(s);
    if(status) _exit(status);
    struct choice move={0},rename={0};
    for(unsigned i=0;i<offered_count;i++) {
        if(offered[i].kind==5) move=offered[i];
        if(offered[i].kind==2) rename=offered[i];
    }
    if(!move.id || move.id!=rename.id) _exit(25);
    char frame[512],original[65];
    memcpy(original,revision,sizeof original);
    int n=snprintf(frame,sizeof frame,"%s %u %s;%u %s",revision,move.number,module,rename.number,name);
    if(n<0 || (size_t)n>=sizeof frame) _exit(24);
    status=intent(frame,entry,1,1);
    if(status) _exit(status);
    printf("{\"error\":null,\"snapshot\":\"%s\",\"result\":\"%s\",\"declaration\":%u,\"target\":",original,revision,move.id);
    quote(key);
    printf(",\"steps\":[");
    for(unsigned i=0;i<2;i++) {
        int renaming=order[i]==1;
        printf("%s{\"op\":\"%s\",\"value\":",i?",":"",renaming?"rename":"move");
        quote(renaming?name:module);
        putchar('}');
    }
    puts("]}");
    _exit(fflush(stdout)?3:0);
}
static int serve(int locked,char *entry) {
    int status=resolve_batch();
    if(status) return status;
    fclose(relations);
    relations=NULL;
    unlink(pack);
    unlink(source);
    if(!current_inputs(locked)) return 22;
    disk=capture();
    json=0;
    printf("{\"schema\":\"tenon.session/0.2-draft1\",\"snapshot\":\"%s\",\"files\":[",revision);
    for(int i=1;i<=files;i++) {
        if(i>1) putchar(',');
        quote(paths[i]);
    }
    puts("]}");
    while(!fflush(stdout)) {
        char line[8192];
        size_t n=0;
        int c,bad=0;
        while((c=getchar())!=EOF && c!='\n') {
            if(!c || n>=sizeof line-1) bad=1;
            else line[n++]=(char)c;
        }
        if(c==EOF && !n && !bad) return ferror(stdin)?3:0;
        line[n]=0;
        if(!baseline_current(locked)) {
            puts("{\"error\":\"H22\"}");
            return 22;
        }
        agent=1;
        if(!bad && c!=EOF && !strncmp(line,"migration ",10)) {
            status=migration(line+10,entry);
            if(status) printf("{\"error\":\"H%d\"}\n",status);
            if(status==22) return status;
            continue;
        }
        // Export exactly the accepted overlay, never an arbitrary filesystem path.
        if(!bad && c!=EOF && !strncmp(line,"contents ",9)) {
            if(strcmp(line+9,revision)) {
                puts("{\"error\":\"H24\"}");
                continue;
            }
            printf("{\"error\":null,\"snapshot\":\"%s\",\"contents\":[",revision);
            static const char hex[]="0123456789abcdef";
            for(int i=1;i<=files;i++) {
                unsigned char *p=frames+offsets[i];
                uint32_t length=little(p);
                if(i>1) putchar(',');
                putchar('"');
                for(uint32_t j=0;j<length;j++) {
                    unsigned char b=p[j+4];
                    putchar(hex[b>>4]);
                    putchar(hex[b&15]);
                }
                putchar('"');
            }
            puts("]}");
            continue;
        }
        if(!bad && c!=EOF && !strncmp(line,"choices ",8)) {
            status=choices(line+8);
            if(status) printf("{\"error\":\"H%d\"}\n",status);
            if(status==22) return status;
            continue;
        }
        int guarded=!strncmp(line,"replace ",8);
        int multiple=!strncmp(line,"compose ",8);
        int numbered=!strncmp(line,"pick ",5);
        int semantic=numbered || multiple || !strncmp(line,"intent ",7);
        int txn=!strncmp(line,"txn ",4);
        if(!bad && c!=EOF && (semantic || txn || guarded || !strncmp(line,"patch ",6))) {
            status=semantic?intent(line+(numbered?5:7+multiple),entry,multiple || numbered,numbered):txn?transaction(line+4,entry):patch(line+(guarded?8:6),entry,guarded);
            if(status) printf("{\"error\":\"H%d\"}\n",status);
            if(status==22) return status;
            continue;
        }
        char *sites=line;
        if(!strncmp(line,"brief ",6)) { agent=0; sites+=6; }
        if(bad || c==EOF || parse_sites(sites)) puts("{\"error\":\"H24\"}");
        else {
            printf("{\"error\":null");
            print_relations();
            puts("}");
        }
        if(c==EOF) return 3;
    }
    return 3;
}
#include "reuse.h"
#include "semantic.h"
// Decode in place. A dash is the empty byte string.
static int unhex(char *s,size_t *size) {
    if(!strcmp(s,"-")) { *size=0; return 1; }
    size_t n=strlen(s);
    if(!n || n%2 || strspn(s,"0123456789abcdef")!=n) return 0;
    *size=n/2;
    for(size_t i=0;i<n/2;i++) {
        char pair[]={s[2*i],s[2*i+1],0};
        ((unsigned char *)s)[i]=strtol(pair,NULL,16);
    }
    return 1;
}
static void release_edits(void) {
    free(payload); payload=NULL;
    free(changes);
    changes=NULL;
    change_count=0;
}
static long *frame_bases(unsigned char *data) {
    long *bases=calloc(files+1,sizeof *bases);
    if(!bases) return NULL;
    size_t pos=4;
    for(int f=1;f<=files;f++) {
        bases[f]=pos;
        pos+=4+little(data+pos);
    }
    return bases;
}
static int commit_changes(int status,char *entry) {
    release_edits();
    unsigned char *data=revised;
    revised=NULL;
    if(status) { free(data); return status; }
    long *bases=frame_bases(data);
    if(!bases) { free(data); return 3; }
    return commit_overlay(data,revised_size,bases,entry,0,0,0,0,0);
}
static int decode_changes(char *s) {
    changes=calloc(256,sizeof *changes);
    if(!changes) return 3;
    for(;;) {
        unsigned long f,a;
        if(change_count==256 || !field(&s,&f) || !f || f>(unsigned)files || !field(&s,&a)) return 24;
        char *old=s,*text=strchr(s,' ');
        if(!text) return 24;
        *text++=0;
        s=strchr(text,' ');
        if(s) *s++=0;
        size_t before,after;
        if(!unhex(old,&before) || !unhex(text,&after) || (!before && !after) ||
           a+before>little(frames+offsets[f])) return 24;
        uint32_t start=offsets[f]+a;
        if(memcmp(frames+4+start,old,before)) return 27;
        changes[change_count++]=(struct edit_range){start,start+before,f,(unsigned char *)text,after};
        if(!s) break;
    }
    qsort(changes,change_count,sizeof *changes,order_range);
    for(size_t i=1;i<change_count;i++)
        if(changes[i].start==changes[i-1].start || changes[i].start<changes[i-1].end) return 28;
    return materialize_changes();
}
static int transaction(char *s,char *entry) {
    if(strlen(s)<65 || s[64]!=' ') return 24;
    if(memcmp(s,revision,64)) return 22;
    return commit_changes(decode_changes(s+65),entry);
}
#include "proof.h"
enum { INTENT_LIMIT=32 };
struct action {
    char *name,*left,*right,*op,*number;
    uint32_t id,file,a,b,kind;
};
static int resolve_action(char *s,struct action *x,char **pool,size_t *remaining) {
    char *op=strchr(s,' ');
    if(!op) return 24;
    *op++=0;
    if(pool) {
        if(!offered_count || strcmp(offered_revision,revision)) return 24;
        uint32_t id;
        if(*s=='0' || !index_arg(s,&id)) return 24;
        unsigned i=0;
        while(i<offered_count && offered[i].number!=id) i++;
        if(i==offered_count) return 24;
        const struct choice *item=offered+i;
        x->id=item->id;
        int used=snprintf(*pool,*remaining,"%s %s",operations[item->kind],op);
        if(used<0 || (size_t)used>=*remaining) return 24;
        op=*pool;
        *pool+=used+1;
        *remaining-=used+1;
    } else {
        if(parse_sites(s) || request_count!=1) return 24;
        x->id=requests[0].symbol;
    }
    const unsigned char *decl=batch_rows+17*(definitions[x->id]-1);
    x->file=little(decl+1);
    if(!strncmp(op,"rename ",7)) {
        x->kind=2; x->name=op+7;
        if(!*x->name || strlen(x->name)>255) return 25;
    } else if(!strncmp(op,"swap ",5)) {
        x->kind=1; x->left=op+5;
        x->right=strchr(x->left,' ');
        if(!x->right) return 24;
        *x->right++=0;
        if(!index_arg(x->left,&x->a) || !index_arg(x->right,&x->b) ||
           x->a>=x->b || x->b>little(decl+9)) return 25;
    } else {
        char *value=strchr(op,' ');
        if(!value) return 24;
        *value++=0;
        if(!strcmp(op,"extract")) { x->kind=3; x->op="--extract"; }
        else if(!strcmp(op,"add-param")) {
            x->kind=4; x->op="--add-param";
            x->number=strchr(value,' ');
            if(!x->number) return 24;
            *x->number++=0;
            if(!*x->number || strspn(x->number,"0123456789")!=strlen(x->number)) return 24;
        } else if(!strcmp(op,"move")) { x->kind=5; x->op="--move"; }
        else return 24;
        if(!*value || strlen(value)>128) return 24;
        for(char *p=value;*p;p++) if(!word_byte(*p)) return 24;
        x->name=value;
    }
    return 0;
}
// Only transport and permutation validation live here. Tenon chooses the order.
static int schedule(struct action *v,unsigned count,unsigned *order) {
    FILE *input=tmpfile(),*out=tmpfile();
    int status=3;
    unsigned char h[8];
    store32(h,count); store32(h+4,frame_size-4);
    if(!input || !out || fwrite(h,1,8,input)!=8) goto done;
    for(unsigned i=0;i<count;i++) {
        unsigned char rec[268]={0};
        rec[0]=v[i].kind;
        store32(rec+4,v[i].id);
        store32(rec+8,v[i].file);
        if(v[i].name) {
            rec[12]=strlen(v[i].name);
            memcpy(rec+13,v[i].name,rec[12]);
        }
        if(fwrite(rec,1,sizeof rec,input)!=sizeof rec) goto done;
    }
    if(fwrite(frames+4,1,frame_size-4,input)!=frame_size-4 ||
       fwrite(batch_rows,17,row_count,input)!=row_count || fflush(input) || fseek(input,0,SEEK_SET)) goto done;
    pid_t child=fork();
    if(!child) {
        if(dup2(fileno(input),0)<0 || dup2(fileno(out),1)<0) _exit(125);
        char *args[]={"query","/dev/stdin","schedule",NULL};
        _exit(tenon_query(3,args));
    }
    if(child<0) goto done;
    int rc=wait_child(child);
    if(rc) { status=rc==28?28:3; goto done; }
    if(fseek(out,0,SEEK_SET)) goto done;
    unsigned char seen[INTENT_LIMIT]={0};
    for(unsigned i=0;i<count;i++) {
        unsigned j=fgetc(out);
        if(j>=count || seen[j]) goto done;
        seen[j]=1;
        order[i]=j;
    }
    if(fgetc(out)==EOF && !ferror(out)) status=0;
done:
    if(input) fclose(input);
    if(out) fclose(out);
    return status;
}
static int combine(struct action *v,unsigned count,unsigned *order) {
    struct edit_range *all=NULL;
    unsigned char *bytes=malloc(1048576);
    if(!bytes) return 3;
    size_t used=0,total=0;
    int status=0;
    for(unsigned k=0;k<count;k++) {
        struct action *x=v+order[k];
        owner=x->file;
        declaration=x->id-owner;
        memcpy(row,batch_rows+17*(definitions[x->id]-1),17);
        status=plan_edit(NULL,x->name,x->left,x->right,NULL,NULL,NULL);
        if(status) break;
        if(!review_edits(NULL,x->id,x->name,x->a,x->b)) { status=26; break; }
        if(total+change_count>frame_size) { status=28; break; }
        struct edit_range *more=realloc(all,(total+change_count)*sizeof *all);
        if(!more) { status=3; break; }
        all=more;
        for(size_t i=0;i<change_count;i++) {
            struct edit_range e=changes[i];
            if(e.size>1048576-used) { status=25; break; }
            memcpy(bytes+used,e.text,e.size);
            e.text=bytes+used;
            used+=e.size;
            all[total++]=e;
        }
        free(payload); payload=NULL;
        free(changes); changes=NULL; change_count=0;
        free(revised); revised=NULL;
        if(status) break;
    }
    if(status) { free(all); free(bytes); return status; }
    changes=all; change_count=total; payload=bytes;
    qsort(all,total,sizeof *all,order_range);
    for(size_t i=1;i<total;i++) if(all[i].start<all[i-1].end) return 28;
    status=materialize_changes();
    if(!status && !review_graph(0,NULL,0,0)) status=26;
    return status;
}
// Translate outstanding original declaration sites through this stage. A
// pending declaration may be renamed at its first byte, never swallowed.
static int advance_actions(struct action *v,unsigned count,unsigned *order,unsigned first) {
    for(unsigned k=first;k<count;k++) {
        struct action *x=v+order[k];
        long delta=0;
        for(size_t i=0;i<change_count;i++) {
            struct edit_range e=changes[i];
            if(e.end<=x->id) delta+=(long)e.size-(long)(e.end-e.start);
            else if(e.start<x->id) return 28;
        }
        x->id+=delta;
    }
    return 0;
}
// Intermediate frames are private. Never replace the session revision,
// durable baseline or accepted function journal until the final commit.
static int plan_stages(struct action *v,unsigned count,unsigned *order,char *entry) {
    struct view original=capture();
    unsigned prefix=0;
    while(prefix<count && v[order[prefix]].kind<=2) prefix++;
    unsigned k=0;
    int status=0;
    request_count=0;
    while(k<count) {
        if(k<prefix) {
            status=combine(v,prefix,order);
            k=prefix;
        } else {
            struct action *x=v+order[k++];
            if(x->id>=frame_size || !definitions[x->id]) { status=28; break; }
            memcpy(row,batch_rows+17*(definitions[x->id]-1),17);
            if(row[0]!=255) { status=28; break; }
            owner=word(1);
            declaration=word(5);
            status=plan_edit(NULL,NULL,NULL,NULL,x->op,x->name,x->number);
            if(!status && !certify_edit(x->op,x->name,x->number)) status=26;
        }
        if(status || k==count) break;
        status=advance_actions(v,count,order,k);
        if(status) break;
        if(verify_frames(revised,revised_size,entry)!=1) { status=25; break; }
        long *bases=frame_bases(revised);
        if(!bases) { status=3; break; }
        if(frames!=original.data) discard(capture());
        activate((struct view){.data=revised,.bases=bases,.size=revised_size});
        revised=NULL;
        release_edits();
        fclose(relations);
        relations=NULL;
        status=resolve_batch();
        if(status) break;
    }
    if(frames!=original.data) {
        discard(capture());
        activate(original);
    }
    unlink(source);
    return status;
}
static int intent(char *s,char *entry,int multiple,int numbered) {
    if(strlen(s)<65 || s[64]!=' ') return 24;
    if(memcmp(s,revision,64)) return 22;
    s+=65;
    char storage[8192+INTENT_LIMIT*12],*pool=storage;
    size_t remaining=sizeof storage;
    struct action actions[INTENT_LIMIT]={0};
    unsigned order[INTENT_LIMIT],count=0;
    while(s) {
        if(count==INTENT_LIMIT) return 24;
        char *next=multiple?strchr(s,';'):NULL;
        if(next) *next++=0;
        int status=resolve_action(s,actions+count++,numbered?&pool:NULL,&remaining);
        if(status) return status;
        s=next;
    }
    int status=schedule(actions,count,order);
    if(status) return status;
    if(probe_order) {
        if(count!=2) return 24;
        memcpy(probe_order,order,2*sizeof *order);
    }
    relations=tmpfile();
    if(!relations || fwrite(batch_rows,17,row_count,relations)!=row_count) status=3;
    else status=plan_stages(actions,count,order,entry);
    if(relations) fclose(relations);
    relations=NULL;
    return commit_changes(status,entry);
}
static int run(int argc, char **argv) {
    if (argc < 2) return usage();
    if (!strcmp(argv[1], "--help")) { usage(); return 0; }
    int emit = !strcmp(argv[1], "emit");
    int require_proof=0;
    int refactor=!strcmp(argv[1],"refactor");
    const char *extra=NULL,*value=NULL,*number=NULL;
    const char *name=NULL,*left=NULL,*right=NULL;
    int session=!strcmp(argv[1],"serve");
    int query=session || refactor || !strcmp(argv[1],"query");
    review=!strcmp(argv[1],"review");
    int stage=!strcmp(argv[1],"stage");
    int check = query || review || !strcmp(argv[1],"check");
    if(query || review || stage) agent=json=1;
    if(review) suggest=1;
    const char *approved=NULL,*baseline=NULL;
    int update=!strcmp(argv[1],"lock"), locked=update;
    if (!update && !stage && !emit && !check && strcmp(argv[1], "build")) return tenon_emit(argc, argv);
    const char *expected=NULL;
    char *entry = NULL, *out = NULL;
    int count = 0, flags = 1;
    for (int i=2; i<argc; ++i) {
        if (flags && !strcmp(argv[i], "--")) { flags=0; continue; }
        if(flags && !strcmp(argv[i],"--format") && i+1<argc && !json) {
            agent=!strcmp(argv[++i],"agent");
            if(!agent && strcmp(argv[i],"json")) return usage();
            json=1;
            continue;
        }
        if(flags && !strcmp(argv[i],"--expect-snapshot") && i+1<argc && !expected) {
            expected=argv[++i];
            continue;
        }
        if(refactor && flags && !require_proof && !strcmp(argv[i],"--require-proof")) {require_proof=1; continue;}
        if(refactor && flags && !destination && !strcmp(argv[i],"--publish") && i+1<argc) {destination=argv[++i]; continue;}
        if(refactor && flags && !approved_candidate && !strcmp(argv[i],"--candidate") && i+1<argc) {approved_candidate=argv[++i]; continue;}
        if(refactor && flags && !name && !left && !extra) {
            if((!strcmp(argv[i],"--extract") || !strcmp(argv[i],"--move")) && i+1<argc) {
                extra=argv[i]; value=argv[++i]; continue;
            }
            if(!strcmp(argv[i],"--add-param") && i+2<argc) {
                extra=argv[i]; value=argv[++i]; number=argv[++i]; continue;
            }
            if(!strcmp(argv[i],"--rename") && i+1<argc) { name=argv[++i]; continue; }
            if(!strcmp(argv[i],"--swap") && i+2<argc) { left=argv[++i]; right=argv[++i]; continue; }
        }
        if(query && flags && !strcmp(argv[i],"--at") && i+2<argc) {
            if(request_count==QUERY_LIMIT || (refactor && request_count)) return usage();
            requests[request_count++]=(struct request){argv[i+1],argv[i+2],0};
            i+=2; continue;
        }
        if(review && flags && !strcmp(argv[i],"--evidence") && !evidence) { evidence=1; continue; }
        if(stage && flags && !strcmp(argv[i],"--restore-c") && !baseline && i+1<argc) {
            baseline=argv[++i];
            continue;
        }
        if(stage && flags && !strcmp(argv[i],"--approve") && !approved && i+1<argc) {
            approved=argv[++i];
            continue;
        }
        if(flags && !strcmp(argv[i],"--suggest") && !suggest) { suggest=1; continue; }
        if(session && flags && !session_units && !strcmp(argv[i],"--incremental")) {
            session_units=1;
            continue;
        }
        if(flags && !strcmp(argv[i],"--locked")) { locked=1; continue; }
        if (flags && !strcmp(argv[i], "--entry") && !entry && i+1<argc) entry=argv[++i];
        else if (flags && !strcmp(argv[i], "-o") && !out && i+1<argc) out=argv[++i];
        else if (flags && argv[i][0]=='-') return usage();
        else argv[1 + count++] = argv[i];
    }
    if(require_proof && !destination) return usage();
    if((destination && (!expected || !approved_candidate || !*destination)) || (approved_candidate && !destination)) return usage();
    if(refactor && !name && !left && !extra) return usage();
    if(query && (session ? request_count!=0 || suggest : !request_count || suggest)) return usage();
    if(stage && (!expected || (!!approved == !!baseline) || suggest)) return usage();
    if(suggest && (!agent || update)) return usage();
    paths=argv;
    if(locked) {
        phase="package";
        if(count || entry || (update && out) || !project(&entry,&count)) {
            fputs("tenon: expected Tenon.pkg with entry and local sources, one per line\n",stderr);
            return 3;
        }
        paths=members;
        if(update) out="Tenon.lock";
    }
    if(check) { if(out) return usage(); out=destination?destination:"/tmp/.tenon-unused"; }
    if (!count || !entry || !out || !*out) return usage();
    char *dot = strchr(entry, '.');
    if (*entry==64 || !dot || dot == entry || strcmp(dot, ".start")) return usage();
    *dot = 0;
    struct stat dst;
    int exists = !check && !lstat(out, &dst);
    if (!check && !exists && errno != ENOENT) return problem(out);
    if(stage && exists) { errno=EEXIST; return problem(out); }
    if (exists && !S_ISREG(dst.st_mode)) {
        fprintf(stderr, "tenon: refusing non-regular output: %s\n", out);
        return 3;
    }
    const char *slash = strrchr(out, '/');
    int prefix = slash ? (int)(slash - out + 1) : 0;
    if (snprintf(work,sizeof work,"%.*s.tenon-XXXXXX",prefix,out) >= PATH_MAX-20) return usage();
    if (!mkdtemp(work)) return problem(out);
    atexit(cleanup);
    snprintf(pack,sizeof pack,"%s/input",work);
    snprintf(source,sizeof source,"%s/compiler.c",work);
    snprintf(binary,sizeof binary,"%s/tenon",work);
    FILE *fp = fopen(pack, "wb");
    if (!fp) return problem(pack);
    fwrite("TNP1",1,4,fp);
    offsets=calloc(count+1,sizeof *offsets);
    if(!offsets) { fclose(fp); return problem(pack); }
    for (int i=1;i<=count;++i) {
        offsets[i]=ftell(fp);
        int rc = append(fp, paths[i], exists ? &dst : NULL);
        if (rc) { fclose(fp); return rc; }
    }
    if (fclose(fp)) return problem(pack);
    if(locked) {
        int failure=lock_project(update,exists && !update ? &dst : NULL);
        if(failure) fputs("tenon: invalid or stale Tenon.lock, review inputs before tenon lock\n",stderr);
        if(failure || update) return failure;
    }
    files=count;
    if((expected || agent) && identify(entry)) return 3;
    if(expected && strcmp(expected,revision)) {
        phase="snapshot";
        if(!json) fputs("tenon: stale snapshot\n",stderr);
        return 22;
    }
    if(baseline) {
        phase="baseline";
        trusted=snapshot(baseline,&trusted_size);
        if(!trusted) return 3;
    }
    phase="compiler";
    cache_root=query || stage || review ? NULL : getenv("TENON_CACHE");
    char key[PATH_MAX];
    if(session_units) {
        int rc=stream_units(entry,&accepted_units);
        if(rc) { free(accepted_units.data); explain(rc); return rc; }
    } else if(!reuse(key,pack,source,entry)) {
        char unit_key[PATH_MAX], target[PATH_MAX];
        int incremental=*key && units_key(unit_key,entry) &&
            snprintf(target,sizeof target,"@%s",entry)<PATH_MAX;
        if(incremental) {
            snprintf(prior,sizeof prior,"%s/old",work);
            snprintf(next,sizeof next,"%s/new",work);
            if(!cache_read(unit_key,prior,0)) {
                FILE *empty=fopen(prior,"wb");
                if(!empty || fclose(empty)) {
                    incremental=0;
                }
            }
        }
        pid_t child = fork();
        if (!child) {
            if(incremental && !freopen(next,"wb",stderr)) _exit(125);
            if (!freopen(source,"wb",stdout)) _exit(125);
            char *args[] = {argv[0],pack,incremental?target:entry,incremental?prior:NULL,NULL};
            int code = tenon_emit(incremental?4:3,args);
            _exit(code);
        }
        int rc = wait_child(child);
        if (rc) {
            if(json) {
                explain(rc);
                if(suggest || stage) propose(entry,frame_size);
                if(review || stage) identify_edit();
                if(stage) return stage_edit(approved,out);
                return rc;
            }
            fprintf(stderr,"tenon: %s.start: %s (E%d)\n",entry,diagnosis(rc),rc);
            return rc;
        }
        if(incremental) publish_units(unit_key,next);
        if(*key) cache_write(key,source);
    }
    if(stage) { phase="approval"; return 23; }
    if(session) {
        if(session_units) {
            skipped_bodies=mmap(NULL,sizeof *skipped_bodies,PROT_READ|PROT_WRITE,MAP_SHARED|MAP_ANON,-1,0);
            if(skipped_bodies==MAP_FAILED) { free(accepted_units.data); return 3; }
        }
        int result=serve(locked,entry);
        if(session_units) munmap(skipped_bodies,sizeof *skipped_bodies);
        free(accepted_units.data);
        if(disk.data && disk.data!=frames) { free(disk.data); free(disk.bases); }
        return result;
    }
    if(query) {
        const char *mode=getenv("TENON_FACTS");
        packed_facts=mode && !strcmp(mode,"packed");
        if(extra && !destination && mode && (packed_facts || !strcmp(mode,"1"))) {
            cache_root=getenv("TENON_CACHE");
            inventory=private_cache();
        }
        int status=request_count>1?resolve_batch():resolve_position();
        if(!status && inventory) match_summary(extra);
        if(!status && require_proof) prepare_seed(entry);
        if(!status && refactor) status=plan_edit(entry,name,left,right,extra,value,number);
        if(!status && refactor && !extra) preserved=prove_plan(name,left,right);
        if(!status && refactor && extra) { rule="closed-body-v1"; preserved=certify_edit(extra,value,number); }
        if(!status && inventory && preserved) save_summary(little(certificate+1),little(certificate+13));
        if(!status && require_proof && !preserved) { phase="proof"; return 26; }
        if(!status && destination) status=publish_package(entry,locked);
        if(!status && destination && preserved && seed_units && private_cache()) {
            char artifact[PATH_MAX];
            if(artifact_key(artifact,candidate_id,entry)) {
                cache_write(artifact,source);
                publish_units(seed_key,next);
            }
        }
        if(status) memset(row,0,sizeof row);
        return status;
    }
    if(check) return 0;
    phase="native";
    if (!emit && !reuse(key,source,binary,NULL)) {
        pid_t child = fork();
        if (!child) {
            if (chdir(work)) _exit(125);
            execl("/usr/bin/clang","clang","-std=c11","-O1","compiler.c","-o","tenon",(char*)NULL);
            perror("tenon: /usr/bin/clang");
            _exit(127);
        }
        if (wait_child(child)) {
            fputs("tenon: native build failed\n",stderr);
            return 4;
        }
        if(*key) cache_write(key,binary);
    }
    if (rename(emit ? source : binary,out)) return problem(out);
    return 0;
}
int main(int argc,char **argv) {
    if (argc==2 && (!strcmp(argv[1],"--version") || !strcmp(argv[1],"-V")))
        return puts("tenon 0.2.0")<0 ? 3 : 0;
    int rc=run(argc,argv);
    if(json) {
        if(agent) {
            printf("{\"schema\":\"tenon.agent/0.2-draft1\",\"snapshot\":");
            if(*revision) quote(revision); else printf("null");
            printf(",\"report\":");
        }
        if(!rc) printf("{\"status\":\"ok\",\"error\":null}");
        else {
            int compiler=!strcmp(phase,"compiler");
            printf("{\"status\":\"error\",\"error\":{\"phase\":\"%s\",\"code\":\"%s%d\",\"message\":",
                   phase,compiler?"E":"H",rc);
            quote(rc==26 && !compiler?"preservation not established":rc==25 && !compiler?"unsafe, unsupported or conflicting refactor":rc==24 && !compiler?"expected function name byte at declaration or call":rc==23 && !compiler?"no matching verified edit":rc==22 && !compiler?"stale snapshot, refresh diagnostics":compiler?diagnosis(rc):"host failure, see stderr");
            printf(",\"primary\":"); location(1);
            printf(",\"related\":"); location(9);
            printf("}}");
        }
        if(!rc && revised) print_plan();
        if(!rc && destination) { printf(",\"published\":"); quote(destination); }
        if(!rc && !revised && relations) print_relations();
        if(agent && suggest) suggestions();
        if(evidence && frames && !strcmp(phase,"compiler") && rc) decision_evidence();
        if(!rc && trusted) printf(",\"proof\":{\"kind\":\"identical-c\",\"bytes\":%zu,\"cSha256\":\"%s\",\"editId\":\"%s\"}",trusted_size,fix.generated,edit_id);
        if(agent) putchar(125);
        putchar(10);
    }
    if(relations) fclose(relations);
    free(batch_rows); free(definitions); free(heads); free(following);
    free(payload); payload=NULL;
    free(changes); free(revised);
    free(trusted);
    free(frames);
    free(offsets);
    return rc;
}
