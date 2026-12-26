# 輕記帳：給寫程式 AI 的說明

這是離線、無廣告的記帳 PWA（純 HTML/CSS/JS 模組，無 build）。

## Design system
- Follow DESIGN.md at the repository root for color, type, spacing, shapes and components. Use its tokens through the exported theme (Tailwind classes or CSS variables); never hard-code hex, px or font values. If a font is not available, pick one substitute and write it into DESIGN.md, so every page uses the same one.
- If the project already has finished pages, read one before building another and reuse its logo, fonts, header, footer, buttons, drawings of the product and facts (names, prices, opening hours) exactly. Where a finished page and DESIGN.md differ, the finished page wins.
- What a page shows, and in which order, comes from this product and the request: DESIGN.md was made from another company's site, so do not reuse its page story, pictures or copy. On a marketing page, show the product itself on the first screen (the app's screen, the goods, the place, the work) with the main action beside it, and put what people come for (buying, booking, signing up) high on the page. Add one visual idea from the product's name or what it does; it supports the product and never takes its place. Where DESIGN.md gets in the way of the request or the audience, keep its colors and type, and change the sizes and the layout.
- Before finishing UI work, check the result against DESIGN.md, the finished pages and the request.
- 例外：2026-12-26 已決定外觀改用 DESIGN.md。現有 `style.css` 的配色與字型要換掉，不算上面說的「finished page」；畫面結構、功能、文字和操作流程維持不變。
- 顏色、字型等數值的 CSS 變數在 `design-tokens.css`（字型已換成 Inter + Noto Sans TC）。目前 `style.css` 尚未套用這套設計；改版時在 `index.html` 載入 `design-tokens.css`，並把 `sw.js` 的快取清單與版本一起更新。
