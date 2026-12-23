#include <sys/file.h>
// Optional bounded aggregate. Readers take a single immutable snapshot.
// Writers serialize the read/merge/rename step, never semantic analysis.
enum { slot_bytes=128, max_slots=1024 };
static int packed_facts;
static char aggregate[PATH_MAX];

static unsigned char *load_aggregate(size_t *size) {
    struct stat st;
    *size=0;
    if(lstat(aggregate,&st) || !S_ISREG(st.st_mode) || st.st_size<=64 ||
       st.st_size>64+slot_bytes*max_slots || (st.st_size-64)%slot_bytes) return NULL;
    size_t n;
    unsigned char *data=snapshot(aggregate,&n);
    if(!data) return NULL;
    if(n>64 && n<=64+slot_bytes*max_slots && (n-64)%slot_bytes==0) {
        char hash[65];
        digest(data+64,n-64,hash);
        if(!memcmp(hash,data,64)) { *size=n; return data; }
    }
    free(data);
    return NULL;
}
static void merge_summary(const char *key,const char *value) {
    char lock[PATH_MAX],tmp[PATH_MAX];
    if(snprintf(lock,sizeof lock,"%s.lock",aggregate)>=PATH_MAX ||
       snprintf(tmp,sizeof tmp,"%s/tmp-XXXXXX",cache_root)>=PATH_MAX) return;
    int guard=open(lock,O_RDWR|O_CREAT|O_NOFOLLOW,0600);
    if(guard<0) return;
    struct stat st;
    if(fstat(guard,&st) || !S_ISREG(st.st_mode) || flock(guard,LOCK_EX)) {
        close(guard);
        return;
    }
    size_t n;
    unsigned char *old=load_aggregate(&n);
    unsigned char *next_file=malloc(64+slot_bytes*max_slots);
    if(next_file) {
        size_t end=64+slot_bytes;
        memcpy(next_file+64,key,64);
        memcpy(next_file+128,value,64);
        for(size_t i=64;i<n && end<64+slot_bytes*max_slots;i+=slot_bytes) {
            if(!memcmp(old+i,key,64)) continue;
            memcpy(next_file+end,old+i,slot_bytes);
            end+=slot_bytes;
        }
        char hash[65];
        digest(next_file+64,end-64,hash);
        memcpy(next_file,hash,64);
        int fd=mkstemp(tmp);
        if(fd>=0) {
            int ok=write(fd,next_file,end)==(ssize_t)end;
            if(close(fd) || !ok || rename(tmp,aggregate)) unlink(tmp);
        }
        free(next_file);
    }
    free(old);
    close(guard);
}
// Preview-only positive closure summaries. Canonical traversal starts at
// the selected declaration and numbers callees in lexical discovery order.
// A slot holds one version per compiler, module, function and effect policy.
static uint32_t reused_stop,reachable,current_stop;
static char summary_path[PATH_MAX],summary_hash[65];
struct fact_node {
    uint32_t id,file,site,ordinal;
    unsigned char *calls,*end;
};
static void match_summary(const char *op) {
    if(fseek(relations,0,SEEK_END)) return;
    long size=ftell(relations);
    if(size<=0 || size%17 || size>17L*(long)frame_size) return;
    rewind(relations);
    unsigned char *log=malloc(size);
    size_t count=size/17;
    struct fact_node *nodes=calloc(count+1,sizeof *nodes);
    uint32_t *index=calloc(frame_size,sizeof *index),*queue=calloc(count,sizeof *queue);
    unsigned char *canonical=malloc(count*144+128);
    if(!log || !nodes || !index || !queue || !canonical ||
       fread(log,1,size,relations)!=(size_t)size) goto done;
    uint32_t n=0;
    for(unsigned char *r=log;r<log+size;r+=17) {
        if(*r==255) {
            struct fact_node *f=nodes+(++n);
            f->file=little(r+1); f->site=little(r+5);
            f->id=f->file+f->site;
            if(f->id>=frame_size-4 || index[f->id]) goto done;
            index[f->id]=n;
            f->calls=r+17;
        } else if(*r==254 && n) nodes[n].end=r;
        else if(*r || !n) goto done;
    }
    queue[0]=index[owner+declaration];
    if(!queue[0]) goto done;
    nodes[queue[0]].ordinal=1;
    uint32_t used=1;
    unsigned char *p=canonical;
    char path[PATH_MAX]={0};
    for(uint32_t k=0;k<used;k++) {
        struct fact_node *f=nodes+queue[k];
        unsigned char *r=f->end;
        if(!r || little(r+1)!=f->file) goto done;
        uint32_t a=little(r+5),b=little(r+9),stop=little(r+13);
        if(a>=b || b>=f->site || stop<=f->site || stop>little(frames+f->file)) goto done;
        const unsigned char *src=frames+4+f->file;
        char module[65],body[65];
        digest(src+a,b-a,module);
        digest(src+f->site,stop-f->site,body);
        memcpy(p,module,64); p+=64;
        memcpy(p,body,64); p+=64;
        *p++=(f->calls-17)[13]; // visibility
        if(!k) {
            uint32_t last=f->site;
            while(last<stop && word_byte(src[last])) last++;
            char name[65],key[65],slot[256];
            digest(src+f->site,last-f->site,name);
            int len=snprintf(slot,sizeof slot,"facts1:%s:%s:%s:%d",TENON_ID,module,name,!strcmp(op,"--move"));
            if(len<0 || (size_t)len>=sizeof slot) goto done;
            digest(slot,len,key);
            if(snprintf(path,sizeof path,"%s/facts-%s",cache_root,key)>=PATH_MAX) goto done;
            current_stop=stop;
        }
        for(unsigned char *e=f->calls;e<r;e+=17) {
            if(*e || little(e+1)!=f->file) goto done;
            uint32_t target=little(e+9)+little(e+13);
            if(target>=frame_size-4 || !index[target]) goto done;
            struct fact_node *child=nodes+index[target];
            if(!child->ordinal) {
                queue[used++]=index[target];
                child->ordinal=used;
            }
            *p++=1;
            uint32_t edge[2]={little(e+5)-f->site,child->ordinal};
            memcpy(p,edge,sizeof edge); p+=sizeof edge;
        }
        *p++=0;
    }
    digest(canonical,p-canonical,summary_hash);
    reachable=used;
    strcpy(summary_path,path);
    size_t bytes;
    const char *key=path+strlen(path)-64;
    unsigned char *previous=NULL;
    if(packed_facts) {
        if(snprintf(aggregate,sizeof aggregate,"%s/facts-v1.pack",cache_root)>=PATH_MAX) {
            reachable=0;
            goto done;
        }
        previous=load_aggregate(&bytes);
        for(size_t i=64;i<bytes;i+=slot_bytes) {
            if(!memcmp(previous+i,key,64) && !memcmp(previous+i+64,summary_hash,64))
                reused_stop=current_stop;
        }
    } else {
        previous=snapshot(path,&bytes);
        if(previous && bytes==128 && !memcmp(previous,key,64) &&
           !memcmp(previous+64,summary_hash,64)) reused_stop=current_stop;
    }
    free(previous);
done:
    free(canonical); free(queue); free(index); free(nodes); free(log);
}
static void save_summary(uint32_t checked,uint32_t stop) {
    if(!reachable || reused_stop || checked!=reachable || stop!=current_stop) return;
    if(packed_facts) {
        merge_summary(summary_path+strlen(summary_path)-64,summary_hash);
        return;
    }
    char temp[PATH_MAX];
    if(snprintf(temp,sizeof temp,"%s/tmp-XXXXXX",cache_root)>=PATH_MAX) return;
    int fd=mkstemp(temp);
    if(fd<0) return;
    int ok=write(fd,summary_path+strlen(summary_path)-64,64)==64 &&
           write(fd,summary_hash,64)==64;
    if(close(fd) || !ok || rename(temp,summary_path)) unlink(temp);
}
