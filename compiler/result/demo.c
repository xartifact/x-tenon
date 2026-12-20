#include <stdint.h>
#include <stdio.h>

enum status { HIT, ABSENT, BAD };
struct result {
    enum status tag;
    uint64_t value;
};

static struct result lookup(void) {
    const unsigned char input[] = "ABC";
    const unsigned char key = input[0];
    if (key < 65) return (struct result){BAD, 0};
    if (key == 90) return (struct result){ABSENT, 0};
    return (struct result){HIT, input[1]};
}

int main(void) {
    const unsigned char header[] = "xy", backup[] = "K";
    const struct result item = lookup();
    if (item.tag == BAD) {
        fputs("tenon: err packet.Issue.Bad\n", stderr);
        return 74;
    }
    (void)header;
    return (int)(item.tag == ABSENT ? backup[0] : item.value);
}
