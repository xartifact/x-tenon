// Test-only wall time inside the generated program, including evidence writes.
#define main contract_entry
#include "policy.c"
#undef main
#include <time.h>
static long long nanos(void) {
    struct timespec t;
    if (clock_gettime(CLOCK_MONOTONIC,&t)) abort();
    return 1000000000LL*t.tv_sec+t.tv_nsec;
}
int main(int argc,char **argv) {
    long long start=nanos();
    int rc=contract_entry(argc,argv);
    long long elapsed=nanos()-start;
    fprintf(stderr,"%lld\n",elapsed);
    return rc;
}
