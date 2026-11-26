#include <iostream>
#include <string>

int main() {
  // Twelve MiB is below the collector limit, but JSON escaping expands every
  // NUL to six bytes and exercises the bounded HTTP response budget.
  std::string output(12 * 1024 * 1024, '\0');
  std::cout.write(output.data(), output.size());
}
