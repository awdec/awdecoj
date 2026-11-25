int main() {
    volatile int value = 0;
    while (true) {
        value = value + 1;
    }
}
