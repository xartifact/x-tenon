#include "stream.h"
#include <stdlib.h>
Result decode(View x, View y, bool empty, bool failed) {
    if (failed) return (Result){.tag = MALFORMED};
    if (empty) return (Result){.tag = ABSENT};
    if (x.len < 2 || y.len < 4) abort();
    return (Result){PRESENT, {{x.data, 2}, {y.data + 1, 3}}};
}
