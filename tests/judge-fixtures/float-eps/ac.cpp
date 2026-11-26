#include <iomanip>
#include <iostream>

int main() {
  double a = 0.0, b = 0.0;
  if (!(std::cin >> a >> b)) {
    return 1;
  }
  std::cout << std::fixed << std::setprecision(9) << (a / b) << '\n';
  return 0;
}
