#include "scale.h"
#include "stream.h"
#include <stdlib.h>
static uint64_t inspect(bool empty, bool failed) {
    const uint8_t data[] = "frame", prefix[] = "xy";
    Result r = decode((View){prefix, 2}, (View){data, 5}, empty, failed);
    if (r.tag == ABSENT) return 37;
    if (r.tag != PRESENT) return 91;
    if (r.frame.body.len < 2) abort();
    return encode(r.frame.body.data[1]);
}
int main(void) { return (int)inspect(false, false); }
