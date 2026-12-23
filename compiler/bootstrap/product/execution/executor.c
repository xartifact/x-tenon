// Reuse this executable, never the process that ran an earlier policy.
// The private driver builds the module from checked source in a fresh directory.
#define _POSIX_C_SOURCE 200809L
#include <dlfcn.h>
#include <stdio.h>
#include <string.h>

typedef int (*Entry)(int, char **);
int main(int argc, char **argv) {
    if (argc != 4 || !strchr(argv[1], '/') || strlen(argv[2]) != 64 ||
        strspn(argv[2], "0123456789abcdef") != 64 ||
        !argv[3][0] || strlen(argv[3]) > 30 ||
        strspn(argv[3], "01") != strlen(argv[3])) return 2;
    char symbol[80];
    snprintf(symbol,sizeof symbol,"tenon_%s",argv[2]);
    void *module=dlopen(argv[1],RTLD_NOW|RTLD_LOCAL);
    if (!module) { fputs("cannot load checked policy\n",stderr); return 3; }
    Entry run=(Entry)dlsym(module,symbol);
    if (!run) { fputs("policy snapshot mismatch\n",stderr); return 4; }
    char *args[]={argv[1],argv[3],NULL};
    return run(2,args);
}
