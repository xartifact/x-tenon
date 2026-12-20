#include "stream.hpp"
#include <cstdlib>
Result decode(std::string_view x, std::string_view y, bool empty, bool failed) {
    if (failed) return std::unexpected(Fault::Malformed);
    if (empty) return std::nullopt;
    if (x.size() < 2 || y.size() < 4) std::abort();
    return Frame{x.substr(0, 2), y.substr(1, 3)};
}
