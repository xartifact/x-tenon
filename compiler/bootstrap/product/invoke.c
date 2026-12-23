// Appended to the generated C in a private build directory.
#undef main
static int tn_bind(const char *path,const char *snapshot,const char *mask) {
    FILE *file=fopen(path,"rb");
    if (!file) return 0;
    char header[180],expected[180];
    int n=snprintf(expected,sizeof expected,"%s %s %s\n",TN_KEY,snapshot,mask);
    int valid=n>0 && (size_t)n<sizeof expected && fgets(header,sizeof header,file)
        && strcmp(header,expected)==0;
    for (size_t i=0;valid && i<TN_COUNT;i++) {
        char line[22],*end;
        if (!fgets(line,sizeof line,file) || !strchr(line,'\n') ||
            line[0]<'0' || line[0]>'9') { valid=0; break; }
        errno=0;
        tn_values[i]=strtoull(line,&end,10);
        valid=!errno && *end=='\n';
    }
    valid=valid && fgetc(file)==EOF && !ferror(file);
    return fclose(file)==0 && valid;
}
int main(int argc,char **argv) {
    if (argc!=4 || strlen(argv[2])!=64 || strspn(argv[2],"0123456789abcdef")!=64 ||
        !argv[1][0] || strlen(argv[1])>30 || strspn(argv[1],"01")!=strlen(argv[1]) ||
        !tn_bind(argv[3],argv[2],argv[1])) return 76;
    // Preserve the original argc, mask and NULL terminator seen by the program.
    char *args[]={argv[0],argv[1],NULL};
    return tn_program(2,args);
}
