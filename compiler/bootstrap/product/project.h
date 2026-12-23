// Local, ordered source package. Hash the actual frames consumed by the compiler.
#ifdef __APPLE__
#include <CommonCrypto/CommonDigest.h>
#define hash256 CC_SHA256
#else
extern unsigned char *SHA256(const unsigned char *,size_t,unsigned char *);
#define hash256 SHA256
#endif
static void digest(const void *bytes,size_t size,char hex[65]) {
    unsigned char hash[32];
    hash256(bytes,size,hash);
    for(int i=0;i<32;i++) sprintf(hex+i*2,"%02x",hash[i]);
}

static char manifest[65537], *members[1025];
static size_t manifest_size;
static int regular(const char *path,const struct stat *out) {
    struct stat st;
    return !lstat(path,&st) && S_ISREG(st.st_mode) &&
        (!out || st.st_dev!=out->st_dev || st.st_ino!=out->st_ino);
}
static int project(char **entry,int *count) {
    if(!regular("Tenon.pkg",NULL)) return 0;
    FILE *f=fopen("Tenon.pkg","rb");
    if(!f) return 0;
    manifest_size=fread(manifest,1,sizeof manifest,f);
    int bad=ferror(f);
    fclose(f);
    if(bad || manifest_size==sizeof manifest || memchr(manifest,0,manifest_size)) return 0;
    static char copy[sizeof manifest];
    memcpy(copy,manifest,manifest_size);
    char *save=NULL;
    *entry=strtok_r(copy,"\n",&save);
    if(!*entry) return 0;
    for(char *p;(p=strtok_r(NULL,"\n",&save));) {
        if(*count>=1024 || *p=='/' || strstr(p,"..") || !regular(p,NULL)) return 0;
        char path[PATH_MAX],root[PATH_MAX];
        if(!realpath(p,path) || !getcwd(root,sizeof root) ||
            strncmp(path,root,strlen(root)) || path[strlen(root)]!='/') return 0;
        for(int i=1;i<=*count;i++) if(!strcmp(members[i],p)) return 0;
        members[++*count]=p;
    }
    return *count>0;
}
static int lock_project(int update,const struct stat *dst) {
    if(!regular("Tenon.pkg",dst)) return 3;
    static unsigned char buf[1048581];
    FILE *f=fopen(pack,"rb");
    if(!f) return problem(pack);
    size_t n=fread(buf,1,sizeof buf,f);
    int bad=ferror(f);
    fclose(f);
    if(bad || n==sizeof buf) return 3;
    char a[65],b[65],record[160],old[160];
    digest(manifest,manifest_size,a);
    digest(buf,n,b);
    size_t len=snprintf(record,sizeof record,"tenon-local-v1\n%s\n%s\n",a,b);
    struct stat st;
    if(!lstat("Tenon.lock",&st)) {
        if(!regular("Tenon.lock",dst)) return 3;
        f=fopen("Tenon.lock","rb");
        if(!f) return problem("Tenon.lock");
        n=fread(old,1,sizeof old,f);
        bad=ferror(f);
        fclose(f);
        if(bad || n!=len || memcmp(old,record,15)) return 3;
        if(!memcmp(old,record,len)) return 0;
    } else if(errno!=ENOENT) return problem("Tenon.lock");
    if(!update) return 3;
    f=fopen(source,"wb");
    if(!f) return problem(source);
    bad=fwrite(record,1,len,f)!=len;
    if(fclose(f) || bad || rename(source,"Tenon.lock")) return problem("Tenon.lock");
    return 0;
}
