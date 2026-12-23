// The host frames immutable source, actual edits and independently linked rows.
// A nonzero target requests an edit audit. Supplying after requests graph review.
static int copy_rows(FILE *src,FILE *out) {
    unsigned char buf[8192];
    if(fseek(src,0,SEEK_SET)) return 0;
    size_t n;
    while((n=fread(buf,1,sizeof buf,src))) if(fwrite(buf,1,n,out)!=n) return 0;
    return !ferror(src);
}
static int review_edits(FILE *after,uint32_t target,const char *name,unsigned left,unsigned right) {
    int ok=0;
    FILE *input=tmpfile();
    unsigned char h[24];
    size_t bytes=0;
    for(size_t i=0;i<change_count;i++) bytes+=12+changes[i].size;
    if(!input || !relations || fseek(relations,0,SEEK_END)) goto done;
    long n=ftell(relations);
    if(n<=0 || n%17) goto done;
    store32(h,frame_size-4); store32(h+4,bytes); store32(h+8,n);
    store32(h+12,target); store32(h+16,left); store32(h+20,right);
    if(fwrite(h,1,24,input)!=24 || fwrite(frames+4,1,frame_size-4,input)!=frame_size-4) goto done;
    for(size_t i=0;i<change_count;i++) {
        const struct edit_range *x=changes+i;
        store32(h,x->start); store32(h+4,x->end); store32(h+8,x->size);
        if(fwrite(h,1,12,input)!=12 || fwrite(x->text,1,x->size,input)!=x->size) goto done;
    }
    if(!copy_rows(relations,input) || (after && (!copy_rows(after,input) || ftell(input)<=24L+(long)frame_size-4+(long)bytes+n)) ||
       fflush(input) || fseek(input,0,SEEK_SET)) goto done;
    pid_t child=fork();
    if(!child) {
        if(dup2(fileno(input),0)<0) _exit(125);
        char *args[]={"query","/dev/stdin","review",(char *)(name?name:""),NULL};
        _exit(tenon_query(4,args));
    }
    ok=child>0 && !wait_child(child);
done:
    if(input) fclose(input);
    return ok;
}
static int review_graph(uint32_t target,const char *name,unsigned a,unsigned b) {
    FILE *input=tmpfile(),*after=tmpfile();
    int ok=0;
    if(!input || !after || fwrite(revised+4,1,revised_size-4,input)!=revised_size-4 ||
       fflush(input) || fseek(input,0,SEEK_SET)) goto done;
    pid_t child=fork();
    if(!child) {
        if(dup2(fileno(input),0)<0 || dup2(fileno(after),1)<0) _exit(125);
        char *args[]={"query","/dev/stdin","lookup",NULL};
        _exit(tenon_query(3,args));
    }
    if(child>0 && !wait_child(child)) ok=review_edits(after,target,name,a,b);
done:
    if(input) fclose(input);
    if(after) fclose(after);
    return ok;
}

static int prove_plan(const char *name,const char *left,const char *right) {
    uint32_t a=0,b=0;
    if(!name && (!index_arg(left,&a)||!index_arg(right,&b)||a>=b)) return 0;
    return review_graph(owner+declaration,name,a,b);
}

// Serialize only host-accepted ranges and immutable input. No planner
// diagnostics, proof bits or proposed graph are consumed by the checker.
static int certify_edit(const char *op,const char *value,const char *num) {
    FILE *input=tmpfile(),*out=tmpfile();
    int ok=0;
    unsigned char h[12],buf[8192];
    size_t bytes=0,n;
    for(size_t i=0;i<change_count;i++) bytes+=12+changes[i].size;
    store32(h,owner+declaration);
    store32(h+4,frame_size-4);
    store32(h+8,bytes);
    // Only previews can reuse a checked premise. All publication paths
    // pass zeros and independently recompute the full semantic closure.
    unsigned char premise[8];
    store32(premise,reused_stop);
    store32(premise+4,reused_stop?reachable:0);
    if(!input || !out || fwrite(h,1,12,input)!=12 || fwrite(premise,1,8,input)!=8 ||
       fwrite(frames+4,1,frame_size-4,input)!=frame_size-4) goto done;
    for(size_t i=0;i<change_count;i++) {
        const struct edit_range *x=changes+i;
        store32(h,x->start); store32(h+4,x->end); store32(h+8,x->size);
        if(fwrite(h,1,12,input)!=12 || fwrite(x->text,1,x->size,input)!=x->size) goto done;
    }
    if(fseek(relations,0,SEEK_SET)) goto done;
    while((n=fread(buf,1,sizeof buf,relations)))
        if(fwrite(buf,1,n,input)!=n) goto done;
    if(ferror(relations) || fflush(input) || fseek(input,0,SEEK_SET)) goto done;
    pid_t child=fork();
    if(!child) {
        if(dup2(fileno(input),0)<0 || dup2(fileno(out),1)<0) _exit(125);
        char *args[]={"query","/dev/stdin","certify",(char *)op,(char *)value,(char *)(num?num:""),NULL};
        _exit(tenon_query(6,args));
    }
    if(child>0 && !wait_child(child) && !fseek(out,0,SEEK_SET) &&
       fread(certificate,1,17,out)==17 && certificate[0]==64 &&
       fgetc(out)==EOF && !ferror(out)) ok=1;
done:
    if(input) fclose(input);
    if(out) fclose(out);
    return ok;
}
