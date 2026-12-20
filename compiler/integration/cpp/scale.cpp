#include "scale.hpp"
struct Score {
    uint64_t points;
    void advance(uint64_t delta) { points += delta; }
    uint64_t rank() const { return points; }
};
template<class T> uint64_t read_rank(const T& s) { return s.rank(); }
uint64_t encode(uint64_t raw) {
    Score s{raw};
    s.advance(5);
    return read_rank(s);
}
