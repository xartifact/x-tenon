#include "scale.hpp"
#include "stream.hpp"
static uint64_t inspect(bool empty, bool failed) {
    auto r = decode("xy", "frame", empty, failed);
    if (!r) return 91;
    if (!*r) return 37;
    return encode(static_cast<unsigned char>((*r)->body.at(1)));
}
int main() { return static_cast<int>(inspect(false, false)); }
