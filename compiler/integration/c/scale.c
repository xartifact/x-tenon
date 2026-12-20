#include "scale.h"
typedef struct { uint64_t points; } Score;
static void advance(Score *s, uint64_t delta) { s->points += delta; }
static uint64_t read_rank(const Score *s) { return s->points; }
uint64_t encode(uint64_t raw) {
    Score s = {raw};
    advance(&s, 5);
    return read_rank(&s);
}
