// Opt-in, private local cache. Each file contains key, digest, then payload.
// Readers copy from one verified snapshot, never link a cache inode into a project.
#include <sys/utsname.h>
static const char *cache_root;
static unsigned char *snapshot(const char *path,size_t *n) {
    struct stat st;
    if(lstat(path,&st) || !S_ISREG(st.st_mode) || st.st_size<=0 ||
       st.st_size>160*1024*1024) return NULL;
    FILE *f=fopen(path,"rb");
    if(!f) return NULL;
    *n=st.st_size;
    unsigned char *data=malloc(*n);
    if(data && (fread(data,1,*n,f)!=*n || fgetc(f)!=EOF || ferror(f))) {
        free(data); data=NULL;
    }
    fclose(f);
    return data;
}
static int private_cache(void) {
    struct stat st;
    if(!cache_root || cache_root[0]!='/' || lstat(cache_root,&st) ||
       !S_ISDIR(st.st_mode) || st.st_uid!=geteuid() || (st.st_mode&077)) return 0;
    return 1;
}
static int artifact_key(char path[PATH_MAX],const char *in,const char *entry) {
    const char *context=entry ? entry : getenv("TENON_TOOLCHAIN");
    if(!context || !*context) return 0;
    struct utsname sys;
    if(uname(&sys)) return 0;
    char ctx[65],key[65],parts[1024];
    digest(context,strlen(context),ctx);
    int len=snprintf(parts,sizeof parts,"%s:%s:%s:%s:%s:%s:%s",
        entry?"emit1":"clang-c11-O1-v1",TENON_ID,sys.sysname,sys.machine,sys.release,in,ctx);
    if(len<0 || (size_t)len>=sizeof parts) return 0;
    digest(parts,len,key);
    return snprintf(path,PATH_MAX,"%s/%s-%s",cache_root,entry?"emit":"link",key)<PATH_MAX;
}
static int cache_key(char path[PATH_MAX],const char *input,const char *entry) {
    if(!private_cache()) return 0;
    char in[65];
    size_t n;
    unsigned char *bytes=snapshot(input,&n);
    if(!bytes) return 0;
    digest(bytes,n,in);
    free(bytes);
    return artifact_key(path,in,entry);
}
static int cache_read(const char *path,const char *output,int executable) {
    size_t n;
    unsigned char *data=snapshot(path,&n);
    if(!data) return 0;
    int ok=0;
    if(n>128 && !memcmp(data,path+strlen(path)-64,64)) {
        char hash[65];
        digest(data+128,n-128,hash);
        if(!memcmp(hash,data+64,64)) {
            int fd=open(output,O_CREAT|O_EXCL|O_WRONLY,executable?0755:0644);
            if(fd>=0) {
                ok=write(fd,data+128,n-128)==(ssize_t)(n-128);
                if(close(fd)) ok=0;
                if(!ok) unlink(output);
            }
        }
    }
    free(data);
    return ok;
}
static void cache_write(const char *path,const char *output) {
    char tmp[PATH_MAX],hash[65];
    if(snprintf(tmp,sizeof tmp,"%s/tmp-XXXXXX",cache_root)>=PATH_MAX) return;
    size_t n;
    unsigned char *data=snapshot(output,&n);
    if(!data) return;
    digest(data,n,hash);
    int fd=mkstemp(tmp);
    if(fd>=0) {
        int ok=write(fd,path+strlen(path)-64,64)==64 && write(fd,hash,64)==64 &&
               write(fd,data,n)==(ssize_t)n;
        if(close(fd) || !ok || rename(tmp,path)) unlink(tmp);
    }
    free(data);
}
static int reuse(char *path,const char *input,const char *output,const char *entry) {
    if(!cache_key(path,input,entry)) { path[0]=0; return 0; }
    int hit=cache_read(path,output,!entry);
    if(getenv("TENON_TRACE")) fprintf(stderr,"tenon: %s %s\n",entry?"emit":"link",hit?"hit":"miss");
    return hit;
}

// The last successful function journal is a hint. The Tenon compiler
// validates individual entries against the freshly bound program.
static int units_key(char *path,const char *entry) {
    const char *enabled=getenv("TENON_INCREMENTAL");
    if(!enabled || strcmp(enabled,"1")) return 0;
    char hash[65],identity[160],id[65];
    digest(entry,strlen(entry),hash);
    int n=snprintf(identity,sizeof identity,"units1:%s:%s",TENON_ID,hash);
    digest(identity,n,id);
    return snprintf(path,PATH_MAX,"%s/units-%s",cache_root,id)<PATH_MAX;
}
static uint32_t little(const unsigned char *p) {
    return p[0]+256u*p[1]+65536u*p[2]+16777216u*p[3];
}
static void publish_units(const char *key,const char *next) {
    FILE *f=fopen(next,"rb");
    if(!f) return;
    unsigned char tail[8];
    int ok=!fseek(f,-8,SEEK_END) && fread(tail,1,8,f)==8;
    fclose(f);
    if(!ok) return;
    if(getenv("TENON_TRACE")) fprintf(stderr,"tenon: functions %u/%u reused\n",little(tail),little(tail+4));
    cache_write(key,next);
}
