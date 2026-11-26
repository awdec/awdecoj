#include <iostream>
#include <string>

int main() {
    std::string chunk(1024 * 1024, 'x');
    for (int i = 0; i < 20; ++i) {
        std::cout.write(chunk.data(), chunk.size());
    }
    return 0;
}
