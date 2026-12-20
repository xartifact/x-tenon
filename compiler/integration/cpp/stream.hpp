#pragma once
#include <expected>
#include <optional>
#include <string_view>
enum class Fault { Malformed, Offline };
struct Frame { std::string_view meta, body; };
using Result = std::expected<std::optional<Frame>, Fault>;
Result decode(std::string_view x, std::string_view y, bool empty, bool failed);
