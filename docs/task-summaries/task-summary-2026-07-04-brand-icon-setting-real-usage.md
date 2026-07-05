# 品牌图标设置真实可用化记录

## 用户要求

- 用户要求确认此前补的 image 声明/图片兼容不是“写了但没用”，而是真正在应用里可见、可验证、有实际用途。

## 本次改动

- 在设置页“外观”分组新增“品牌图标”预览项。
- 该预览直接使用 `src/lib/image-assets.ts` 中导入的 `assets/app-icon.png`，与侧边栏品牌图标共用同一套真实图片资产链路。
- 预览组件使用 `SafeImage`，图片加载失败时会显示备用字标，避免设置项空白或不可诊断。
- 补齐中英文文案：
  - `settings.brandIcon`
  - `settings.brandIconDesc`
  - `settings.brandIconReady`
  - `settings.brandIconFallback`

## 涉及文件

- `src/components/settings/settings-page.tsx`
- `src/locales/zh.json`
- `src/locales/en.json`

## 关键决策

- 不新增复杂配置开关，因为当前需求是确认图片兼容链路真实可用，而不是让用户编辑品牌资产。
- 把图标预览放在“外观”里，用户打开设置即可确认小哆CC当前使用的真实品牌图标。
- 使用同一个 `imageAssets.appIcon`，确保 TypeScript 图片声明、Vite 打包、React 渲染和失败兜底都被真实路径覆盖。

## 验证结果

- `pnpm build` 通过。
- `pnpm release:check` 通过。
- 发布检查中 Rust 单测 39 项全部通过。
- 构建产物中确认生成了 `dist/assets/app-icon-9_ZElJ_p.png`，说明图片资产被真实打包。

## 已知提示

- `release:check` 仍提示 updater endpoints/pubkey 为空，这是发布基建配置项，不是本次设置页或图片兼容改动导致。

## 后续可选

- 如果未来需要让用户自定义品牌图标，可在此设置项上继续扩展“选择图片/恢复默认”，但当前自用版本保持轻量更合适。
