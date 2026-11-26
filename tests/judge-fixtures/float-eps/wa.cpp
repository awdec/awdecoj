#include <iomanip>
#include <iostream>

// Outside the 1e-6 tolerance: the answer is only rounded to four decimals.
int main() {
  double a = 0.0, b = 0.0;
  std::cin >> a >> b;
  std::cout << std::fixed << std::setprecision(4) << (a / b) << '\n';
  return 0;
}
