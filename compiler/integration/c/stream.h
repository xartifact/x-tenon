#pragma once
#include <stdint.h>
#include <stdbool.h>
#include <stddef.h>
typedef struct { const uint8_t *data; size_t len; } View;
typedef struct { View meta, body; } Frame;
typedef enum { PRESENT, ABSENT, MALFORMED, OFFLINE } Tag;
typedef struct { Tag tag; Frame frame; } Result;
Result decode(View x, View y, bool empty, bool failed);
