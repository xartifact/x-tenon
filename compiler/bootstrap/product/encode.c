// The generated Tenon checker owns all validation and JSON formatting.
#define _POSIX_C_SOURCE 200809L
#include <unistd.h>
ssize_t collect_output(int, const void *, size_t);
#define write collect_output
#define main compact_main
#include "compact.c"
#undef main
#undef write

int encode_rows(unsigned char *p, size_t n) {
    return (int)ft0000007_compact_check((B){p,n},1);
}
