#include <array>
#include <cstddef>
#include <iostream>
#include <utility>

template <int N>
__attribute__((noinline)) int instantiate() {
  asm volatile("nop"); asm volatile("nop"); asm volatile("nop");
  asm volatile("nop"); asm volatile("nop"); asm volatile("nop");
  asm volatile("nop"); asm volatile("nop"); asm volatile("nop");
  asm volatile("nop"); asm volatile("nop"); asm volatile("nop");
  return N;
}

using Function = int (*)();

template <std::size_t... I>
consteval auto makeFunctions(std::index_sequence<I...>) {
  return std::array<Function, sizeof...(I)>{&instantiate<static_cast<int>(I)>...};
}

constexpr auto functions = makeFunctions(std::make_index_sequence<2000>{});

int main() {
  long long a, b;
  std::cin >> a >> b;
  const auto index = static_cast<unsigned long long>(a + b) % functions.size();
  volatile int value = functions[index]();
  std::cout << a + b + value - value << '\n';
}
