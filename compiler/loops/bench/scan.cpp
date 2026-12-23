#include <cstdint>
#include <string_view>
int main(int argc,char **argv) {
    if (argc < 2) return 255;
    std::string_view data(argv[1]);
    if (data.size() < 16384) return 255;
    std::uint64_t count=0;
    for (int r=0; r<512; ++r)
        for (int i=0; i<16384; ++i)
            if (data[i]=='b' && ++count==251) count=0;
    return static_cast<int>(count);
}
