import { describe, expect, it } from 'vitest'
import { sanitizeMessage, stripUrl } from '../telemetry'

describe('G2 遥测脱敏（不记录 token / 密码 / 源码）', () => {
  it('剥离 URL query 中的凭据参数', () => {
    expect(sanitizeMessage('fetch /api?token=abc123&page=home failed')).not.toContain('abc123')
    expect(sanitizeMessage('GET /submit?password=hunter2')).not.toContain('hunter2')
  })

  it('剥离 key=value 形式的敏感字段', () => {
    expect(sanitizeMessage('authorization: Bearer secret-value')).not.toContain('secret-value')
    expect(sanitizeMessage('password=plain')).not.toContain('plain')
  })

  it('长文本截断到 200 字符，空白归一', () => {
    expect(sanitizeMessage('a'.repeat(500))).toHaveLength(200)
    expect(sanitizeMessage('a  \n  b')).toBe('a b')
  })

  it('stripUrl 只保留 path，剥离 query / fragment', () => {
    expect(stripUrl('https://example.com/api/v1/home.php?token=abc#frag')).toBe('/api/v1/home.php')
    expect(stripUrl('/static/app/assets/home.js?v=1')).toBe('/static/app/assets/home.js')
  })

  it('stripUrl 对非法输入不抛异常且不携带 query', () => {
    expect(stripUrl('not a url?secret=1')).not.toContain('secret')
  })
})
