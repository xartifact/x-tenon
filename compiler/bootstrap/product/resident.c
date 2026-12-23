// Transport for one audited policy. The generated policy and compact modules
// are separate translation units. Only their generated stdout is intercepted.
#define _POSIX_C_SOURCE 200809L
#include <unistd.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdint.h>

static unsigned char *data;
static size_t used, capacity;
static int serving;
ssize_t collect_output(int fd, const void *bytes, size_t size) {
    if (!serving || fd != STDOUT_FILENO) return write(fd, bytes, size);
    const size_t limit = 16u << 20;
    if (size > limit - used) return -1;
    if (capacity < used + size) {
        size_t next = capacity ? capacity : 4096;
        while (next < used + size) next *= 2;
        void *grown = realloc(data, next);
        if (!grown) return -1;
        data = grown;
        capacity = next;
    }
    memcpy(data + used, bytes, size);
    used += size;
    return (ssize_t)size;
}

#define write collect_output
#define main policy_main
#include "policy.c"
#undef main
#undef write

int encode_rows(unsigned char *, size_t);

static int session(const char *snapshot, char **argv) {
    unsigned long long runs = 0;
    unsigned char *rows = NULL;
    size_t room = 0;
    serving = 1;
    printf("{\"ready\":true,\"pid\":%ld,\"snapshot\":\"%s\"}\n",(long)getpid(), snapshot);
    if (fflush(stdout)) return 75;
    for (;;) {
        char cmd[16];
        size_t n = 0;
        int c;
        while ((c = getchar()) != '\n' && c != EOF) {
            if (n == sizeof cmd - 1 || c == 0) return 2;
            cmd[n++] = (char)c;
        }
        if (c == EOF) return n || ferror(stdin) ? 2 : 0;
        cmd[n] = 0;
        if (!strcmp(cmd,"quit")) { free(rows); return 0; }
        if (!strcmp(cmd,"stats")) {
            printf("{\"pid\":%ld,\"runs\":%llu}\n",(long)getpid(),runs);
        } else if (!strcmp(cmd,"run")) {
            used = 0;
            int code = policy_main(1, argv);
            if (code) return code;
            // Swap reusable buffers. A trap in either phase must not expose a prefix.
            unsigned char *swap = rows;
            rows = data;
            data = swap;
            size_t old = room;
            room = capacity;
            capacity = old;
            size_t length = used;
            used = 0;
            if (encode_rows(rows,length)) return 2;
            if (fwrite(data,1,used,stdout) != used) return 75;
            runs++;
        } else {
            puts("{\"error\":\"expected run, stats or quit\"}");
        }
        if (fflush(stdout)) return 75;
    }
}

int main(int argc,char **argv) {
    if (argc == 1) return policy_main(argc,argv);
    if (argc != 3 || strcmp(argv[1],"--session") || strlen(argv[2]) != 64 ||
        strspn(argv[2],"0123456789abcdef") != 64) return 2;
    int code = session(argv[2],argv);
    free(data);
    return code;
}
