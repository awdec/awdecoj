#include <cstdlib>

int main() {
    const unsigned long long size = 300ull * 1024 * 1024;
    volatile char *memory = static_cast<volatile char *>(std::malloc(size));
    if (memory == nullptr) {
        return 1;
    }
    for (unsigned long long i = 0; i < size; i += 4096) {
        memory[i] = 1;
    }
    return memory[size - 1] == 42 ? 1 : 0;
}
