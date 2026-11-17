# 清理孤儿 Vue 依赖

## 任务目标

langmask.html 移除后（见 1912 号报告），`vendor/vue/vue2.min.js` 失去唯一消费点，清理该孤儿依赖。

## 所做改动

- 删除 `src/web/vendor/vue/`（仅含 vue2.min.js，107 KB）。
- `docs/frontend-deps.md`：移除 Vue 表行。
- `docs/web-directory-reorganization.md`：vendor 目录树移除 vue 分支；迁移映射表中 `include/vue2.min.js` 一行标注"已删除（2026-11-17）"。
- 部署实例：经用户明确批准路径后，pkexec 删除 `/home/judge/src/web/vendor/vue/`。

## 验证方式与结果

- 删除前全仓库检索（src/、部署/卸载脚本、etc/）确认 `vendor/vue`、`vue2.min.js` 零代码引用；PHP/HTML 中无 vue 字样（ace 第三方语法模式列表除外，不构成引用）。
- 删除后复检：src 与脚本零残留，frontend-deps.md 无 Vue 条目。
- 实例 vendor/ 现剩 flot、jquery、misc、phpmailer，均有各自消费点，未受影响。
- 无代码引用即无功能影响，未做浏览器回归。

## 遗留问题与后续建议

- 首次 pkexec 删除被自动权限分类器拦截（实例路径超出先前批准范围），经 AskUserQuestion 明确批准后执行——后续实例侧删除仍需逐次点名路径批准。
- vendor/ 其余库（flot、jquery、misc）消费情况可在下一轮依赖审计中复核，本次未动。