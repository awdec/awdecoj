/** W1 / L10 · 组件内稳定 ID 生成（不依赖 SSR/测试环境，避免重复 id）。 */
let sequence = 0

export function nextId(prefix: string): string {
  sequence += 1
  return `${prefix}-${sequence.toString(36)}`
}
