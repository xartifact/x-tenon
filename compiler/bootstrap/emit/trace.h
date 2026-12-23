// Test-only, injected after the fixed-point comparison. Never linked into tenon.
#include <stdio.h>
#include <stdlib.h>
static long outstanding;
static void *note(void *p, size_t n, char op) {
    if (p) {
        ++outstanding;
        fprintf(stderr, "%c %zu %ld\n", op, n, outstanding);
    }
    return p;
}
static void *trace_malloc(size_t n) { return note(malloc(n), n, 'm'); }
static void *trace_calloc(size_t n, size_t size) { return note(calloc(n, size), n * size, 'c'); }
static void *trace_realloc(void *p, size_t size) {
    if (!p || !size) abort();
    void *q = realloc(p, size);
    if (q) fprintf(stderr, "r %zu %ld\n", size, outstanding);
    return q;
}
static void trace_free(void *p) {
    if (p) fprintf(stderr, "f %ld\n", --outstanding);
    free(p);
}
__attribute__((destructor)) static void check_count(void) {
    if (outstanding) abort();
}
#define malloc trace_malloc
#define calloc trace_calloc
#define realloc trace_realloc
#define free trace_free
