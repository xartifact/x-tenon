// Only produce an edit after a clean, whole-program emission from the
// candidate frames. Never run candidate code or replace any user file.
static int suggest;
static unsigned char *trusted;
static size_t trusted_size;
static int restored;
static struct {
    int file;
    uint32_t start,end;
    const char *expected,*replacement;
    char generated[65];
} fix;

// The proof path starts with an empty journal. Cached entries may never
// supply facts to a publication check. Both outputs remain private until
// the candidate and its proof have been accepted and published.
static char seed_key[PATH_MAX];
static int seed_units;
static void prepare_seed(char *entry) {
    cache_root=getenv("TENON_CACHE");
    if(!private_cache() || !units_key(seed_key,entry)) return;
    snprintf(prior,sizeof prior,"%s/old",work);
    snprintf(next,sizeof next,"%s/new",work);
    FILE *empty=fopen(prior,"wb");
    if(empty && !fclose(empty)) seed_units=1;
}
static int verify_frames(unsigned char *data,size_t size,char *entry) {
    FILE *candidate=tmpfile();
    if(!candidate) return -1;
    int ready=fwrite(data,1,size,candidate)==size && !fflush(candidate) &&
              !fseek(candidate,0,SEEK_SET);
    if(!ready) { fclose(candidate); return -1; }
    pid_t pid=fork();
    if(!pid) {
        if(dup2(fileno(candidate),0)<0 || !freopen(source,"wb",stdout) ||
           !freopen("/dev/null","w",stderr)) _exit(125);
        char target[PATH_MAX];
        if(seed_units && (snprintf(target,sizeof target,"@%s",entry)>=PATH_MAX ||
                          !freopen(next,"wb",stderr))) _exit(125);
        char *args[]={"verify","/dev/stdin",seed_units?target:entry,seed_units?prior:NULL,NULL};
        _exit(tenon_emit(seed_units?4:3,args));
    }
    if(pid<0) { fclose(candidate); return -1; }
    int code=wait_child(pid);
    fclose(candidate);
    if(code) return code>21 || code==3 ? -1 : 0;
    size_t n;
    unsigned char *bytes=snapshot(source,&n);
    if(!bytes) return -1;
    digest(bytes,n,fix.generated);
    // Compare here, before another failed spelling trial can overwrite source.
    restored=trusted && trusted_size==n && !memcmp(bytes,trusted,n);
    free(bytes);
    return 1;
}
static int word_byte(unsigned char c) {
    return (c>='a' && c<='z') || (c>='A' && c<='Z') ||
           (c>='0' && c<='9') || c=='_';
}
static int space_byte(unsigned char c) {
    return c==' ' || (c>=9 && c<=13);
}
// A small spelling neighborhood. Binding and visibility decisions always
// come from recompiling the candidate, never from this lexical scan.
enum { max_name=64, max_trials=12 };
static char spelling[max_name+1],chosen[max_name+1];

static int near(const unsigned char *a,size_t n,const unsigned char *b,size_t m) {
    if(n>m) return near(b,m,a,n);
    if(m>n+1) return 0;
    size_t i=0;
    while(i<n && a[i]==b[i]) i++;
    if(n!=m) return !memcmp(a+i,b+i+1,n-i);
    if(i==n) return 0;
    if(!memcmp(a+i+1,b+i+1,n-i-1)) return 1;
    return i+1<n && a[i]==b[i+1] && a[i+1]==b[i] &&
           !memcmp(a+i+2,b+i+2,n-i-2);
}
static int verify_edit(int n,char *entry,size_t total) {
    uint32_t len=little(frames+offsets[n]);
    size_t start=offsets[n]+4+fix.start,end=offsets[n]+4+fix.end;
    size_t insert=strlen(fix.replacement);
    size_t updated=total-(end-start)+insert;
    if(updated>1048580) return -1;
    unsigned char *data=malloc(updated);
    if(!data) return -1;
    memcpy(data,frames,start);
    memcpy(data+start,fix.replacement,insert);
    memcpy(data+start+insert,frames+end,total-end);
    uint32_t length=len-(end-start)+insert;
    for(int i=0;i<4;i++) data[offsets[n]+i]=(length>>(8*i))&255;
    int result=verify_frames(data,updated,entry);
    free(data);
    return result;
}
// Evidence describes this bounded search, never authorization or intent.
static int evidence, attempted, passed;
static const char *search_state="unavailable";
static struct {
    char text[max_name+1];
    int result;
} attempts[max_trials];

static int trial(int n,char *entry,size_t total) {
    int ok=verify_edit(n,entry,total);
    if(evidence) {
        strcpy(attempts[attempted].text,fix.replacement);
        attempts[attempted++].result=ok;
        if(ok==1) passed++;
        search_state=ok<0?"incomplete":ok?"unique":"none";
    }
    return ok;
}

static void decision_evidence(void) {
    const char *risk=row[0]==14?"mutable-binding":row[0]==18?"write-access":
                     row[0]==7?"callee-selection":row[0]==4?"name-selection":"unknown";
    printf(",\"evidence\":{\"scope\":\"bounded-whole-program-emit\",\"risk\":");
    quote(risk);
    printf(",\"intentVerified\":false,\"search\":");
    quote(search_state);
    printf(",\"passed\":%d,\"trials\":[",passed);
    for(int i=0;i<attempted;i++) {
        if(i) putchar(',');
        printf("{\"replacement\":");
        quote(attempts[i].text);
        printf(",\"emit\":%s}",attempts[i].result<0?"null":attempts[i].result?"true":"false");
    }
    printf("],\"change\":");
    if(!fix.file) printf("null");
    else {
        printf("{\"file\":");
        quote(paths[fix.file]);
        context(fix.file,fix.start);
        printf(",\"after\":");
        const unsigned char *src=frames+offsets[fix.file]+4;
        size_t size=little(src-4),start=fix.start,end=fix.end;
        while(start && src[start-1]!='\n') start--;
        while(end<size && src[end]!='\r' && src[end]!='\n') end++;
        if(end-start>512 || memchr(src+start,0,end-start)) printf("null");
        else {
            char line[513+max_name];
            size_t prefix=fix.start-start,add=strlen(fix.replacement);
            memcpy(line,src+start,prefix);
            memcpy(line+prefix,fix.replacement,add);
            memcpy(line+prefix+add,src+fix.end,end-fix.end);
            line[prefix+add+end-fix.end]=0;
            quote(line);
        }
        putchar('}');
    }
    putchar('}');
}
static void spelling_fix(int n,uint32_t at,char *entry,size_t total) {
    const unsigned char *s=frames+offsets[n]+4;
    size_t end=at,len=little(s-4);
    if(at>=len || (at && word_byte(s[at-1]))) return;
    while(end<len && word_byte(s[end])) end++;
    if(end-at<3 || end-at>max_name) return;
    memcpy(spelling,s+at,end-at);
    spelling[end-at]=0;
    fix.start=at;
    fix.end=end;
    fix.expected=spelling;
    char trials[max_trials][max_name+1];
    int count=0;
    for(int file=1;file<=files;file++) {
        const unsigned char *src=frames+offsets[file]+4;
        size_t size=little(src-4),i=0;
        while(i<size) {
            if(!word_byte(src[i])) {i++; continue;}
            size_t start=i++;
            while(i<size && word_byte(src[i])) i++;
            size_t width=i-start;
            const unsigned char *word=src+start;
            // Do not silently turn a missing binding into a boolean literal.
            if((width==4 && !memcmp(word,"true",4)) ||
               (width==5 && !memcmp(word,"false",5))) continue;
            if(*word<'a' || *word>'z' || width>max_name ||
               !near(s+at,end-at,word,width)) continue;
            int j=0;
            while(j<count && (strlen(trials[j])!=width || memcmp(trials[j],word,width))) j++;
            if(j<count) continue;
            if(count==max_trials) { search_state="truncated"; return; } // never decide from a truncated set
            memcpy(trials[count],word,width);
            trials[count++][width]=0;
        }
    }
    int found=0;
    for(int i=0;i<count;i++) {
        fix.replacement=trials[i];
        int valid=trial(n,entry,total);
        if(valid<0) return;
        if(!valid) continue;
        if(found) { search_state="ambiguous"; return; }
        found=1;
        strcpy(chosen,trials[i]);
    }
    search_state=found?"unique":"none";
    if(found) {
        fix.replacement=chosen;
        fix.file=n;
    }
}
static void propose(char *entry,size_t total) {
    if(row[0]!=4 && row[0]!=7 && row[0]!=14 && row[0]!=18) return;
    int field=row[0]==14?9:1;
    int n=1;
    while(n<=files && offsets[n]!=word(field)) n++;
    if(n>files) return;
    uint32_t at=word(field+4),len=little(frames+offsets[n]);
    const unsigned char *s=frames+offsets[n]+4;
    if(at>=len) return;
    if(row[0]==4 || row[0]==7) { spelling_fix(n,at,entry,total); return; }
    if(row[0]==14) {
        // Related location is the binding name, not the assignment site.
        while(at && space_byte(s[at-1])) at--;
        if(at<3 || memcmp(s+at-3,"val",3) || (at>3 && word_byte(s[at-4]))) return;
        fix.start=at-3;
        fix.end=at;
        fix.expected="val";
        fix.replacement="var";
    } else {
        // Only a bare first argument at the diagnosed callee is considered.
        if(!word_byte(s[at])) return;
        while(at<len && word_byte(s[at])) at++;
        while(at<len && space_byte(s[at])) at++;
        if(at==len || s[at++]!='(') return;
        while(at<len && space_byte(s[at])) at++;
        if(at==len || s[at]<'a' || s[at]>'z') return;
        fix.start=fix.end=at;
        while(at<len && word_byte(s[at])) at++;
        while(at<len && space_byte(s[at])) at++;
        if(at==len || (s[at]!=',' && s[at]!=')')) return;
        fix.expected="";
        fix.replacement="edit ";
    }
    if(trial(n,entry,total)==1) fix.file=n;
}
// Content identifier, not an authorization credential. The caller retains
// the reviewed ID and snapshot, never accepting replacement bytes from a model.
static int review;
static char edit_id[65];
static void identify_edit(void) {
    if(!fix.file) return;
    char key[384];
    int n=snprintf(key,sizeof key,"edit1:%s:%d:%u:%u:%s:%s:%s",revision,fix.file,
                   fix.start,fix.end,fix.expected,fix.replacement,fix.generated);
    if(n>0 && (size_t)n<sizeof key) digest(key,n,edit_id);
}
static int stage_edit(const char *approved,const char *out) {
    phase="approval";
    if(!fix.file || !*edit_id || (trusted ? !restored : strcmp(approved,edit_id))) return 23;
    const unsigned char *data=frames+offsets[fix.file]+4;
    size_t len=little(data-4),added=strlen(fix.replacement);
    if(fix.end>len || fix.start>fix.end || fix.end-fix.start!=strlen(fix.expected) ||
       memcmp(data+fix.start,fix.expected,fix.end-fix.start)) return 23;
    phase="stage";
    int fd=open(binary,O_WRONLY|O_CREAT|O_EXCL,0600);
    if(fd<0) return problem(binary);
    int ok=write(fd,data,fix.start)==(ssize_t)fix.start &&
           write(fd,fix.replacement,added)==(ssize_t)added &&
           write(fd,data+fix.end,len-fix.end)==(ssize_t)(len-fix.end);
    if(close(fd) || !ok) return 3;
    // Same-filesystem publish with atomic no-replace semantics.
    if(link(binary,out)) return problem(out);
    return 0;
}
static void suggestions(void) {
    printf(",\"suggestions\":[");
    if(fix.file) {
        printf("{\"file\":"); quote(paths[fix.file]);
        if(review) { printf(",\"id\":"); quote(edit_id); }
        printf(",\"start\":%u,\"end\":%u,\"expected\":",fix.start,fix.end);
        quote(fix.expected);
        printf(",\"replacement\":"); quote(fix.replacement);
        printf(",\"requiresReview\":true,\"verified\":{\"phase\":\"emit\",\"cSha256\":\"%s\"}}",fix.generated);
    }
    putchar(']');
}
