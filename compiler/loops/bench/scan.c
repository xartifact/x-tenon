#include <stdint.h>
#include <string.h>
int main(int argc,char **argv) {
    if (argc < 2 || strlen(argv[1]) < 16384) return 255;
    uint64_t count=0;
    for (int r=0; r<512; ++r)
        for (int i=0; i<16384; ++i)
            if (argv[1][i]=='b' && ++count==251) count=0;
    return (int)count;
}
