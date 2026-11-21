import type { StorybookConfig } from '@storybook/vue3-vite'

/**
 * W1 / L10 · B2 组件库 Storybook（补齐分批计划 §5 B2 交付物）。
 * 独立构建，不进入 Vite 三入口产物，不接管任何线上页面。
 */
const config: StorybookConfig = {
  stories: ['../src/**/*.stories.@(ts|tsx)'],
  addons: ['@storybook/addon-essentials', '@storybook/addon-a11y'],
  framework: {
    name: '@storybook/vue3-vite',
    options: {},
  },
  docs: {
    autodocs: 'tag',
  },
  core: {
    disableTelemetry: true,
  },
}

export default config
