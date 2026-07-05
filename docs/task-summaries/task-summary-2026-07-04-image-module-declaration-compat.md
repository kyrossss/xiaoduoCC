# 小哆 CC 开发总结：image 模块声明兼容

日期：2026-07-04

## 本轮请求

用户要求补充 image 声明兼容，避免图片资源导入时出现 TypeScript/Vite 兼容问题。

## 本轮完成内容

在 `src/vite-env.d.ts` 中补充显式图片模块声明，覆盖常见图片资源类型：

- `*.png`
- `*.jpg`
- `*.jpeg`
- `*.webp`
- `*.gif`
- `*.avif`
- `*.ico`
- `*.bmp`
- `*.svg`
- `*.svg?react`

普通图片导入统一声明为 `string`，用于：

```ts
import logoUrl from "@/assets/logo.png";
```

SVG React 组件导入声明为 `FunctionComponent<SVGProps<SVGSVGElement>>`，用于：

```ts
import Logo from "@/assets/logo.svg?react";
```

## 涉及文件

- `src/vite-env.d.ts`

## 验证结果

已执行并通过：

- `pnpm build`

结果：

- TypeScript 检查通过；
- Vite 生产构建通过；
- 新增声明没有与 Vite 默认声明冲突。

## 备注

项目此前只有 `/// <reference types="vite/client" />`，一般情况下 Vite 能处理基础图片导入。本轮补充显式声明是为了提高兼容性，尤其方便后续在 React 组件中直接导入本地图片、图标或 SVG 组件。

