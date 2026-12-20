#include <cstdint>
#include <cstdio>
#include <expected>
#include <optional>

enum class Issue { Bad };

static std::expected<std::optional<std::uint64_t>, Issue> lookup() {
    const unsigned char input[] = "ABC";
    const auto key = input[0];
    if (key < 65) return std::unexpected(Issue::Bad);
    if (key == 90) return std::optional<std::uint64_t>{};
    return std::optional<std::uint64_t>{input[1]};
}

int main() {
    [[maybe_unused]] const unsigned char header[] = "xy";
    const unsigned char backup[] = "K";
    const auto item = lookup();
    if (!item) {
        std::fputs("tenon: err packet.Issue.Bad\n", stderr);
        return 74;
    }
    return static_cast<int>(*item ? **item : backup[0]);
}
