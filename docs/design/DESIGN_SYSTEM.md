# Review Desk design system

The [original design markdown](stitch/design-system/DESIGN.md) contains all color, typography, spacing, radius and motion scales. The [source manifest](stitch/design-system/manifest.json) also holds structured tokens and HTML variants for Button, Dropdown Menu, Input Field, Table and Typography. The markdown inside that manifest matches the standalone export. Separate sticker sheet files were not supplied.

## Palette

| Role | Exact value |
| --- | --- |
| Surface, lowest, low, container | `#F5F3EE`, `#FFFFFF`, `#EDEAE2`, `#E5E1D8` |
| Primary and on-surface, secondary text | `#181816`, `#5E5C56` |
| On-primary, on-accent, on-error and on-success | `#FFFFFF` |
| Ribbon, accent, crimson | `#EF3824`, `#C82315`, `#920500` |
| Soft accent, on-soft, token highlight | `#FCECE8`, `#680300`, `#FAD3C6` |
| Outline, outline variant | `#7A776F`, `#D6D2C9` |
| Error and success | `#BA1A1A`, `#1B5E20` |

There is no separate named secondary palette in the light color table.

## Type

All 15 documents reference Google Fonts and Material Symbols Outlined. Inter Tight uses weights 400, 500, 600 and 700. Playfair Display requests upright and italic 500. Spline Sans Mono requests 400 and 500. Sizes, line heights and tracking below are in pixels.

| Token | Family | Weight | Size / line | Tracking |
| --- | --- | --- | --- | --- |
| display-lg | Inter Tight | 700 | 56 / 60 | -1.5 |
| display-lg-mobile | Inter Tight | 700 | 32 / 36 | -0.75 |
| editorial-lg | Playfair Display | 500 | 56 / 60 | -0.5 |
| editorial-lg-mobile | Playfair Display | 500 | 32 / 36 | -0.25 |
| headline-lg | Inter Tight | 600 | 36 / 42 | -0.75 |
| headline-lg-mobile | Inter Tight | 600 | 28 / 34 | -0.5 |
| headline-md | Inter Tight | 600 | 24 / 30 | -0.35 |
| title-lg | Inter Tight | 600 | 18 / 24 | -0.2 |
| title-md | Inter Tight | 600 | 15 / 22 | 0 |
| body-lg | Inter Tight | 400 | 16 / 24 | 0 |
| body-md | Inter Tight | 400 | 14 / 21 | 0 |
| body-sm | Inter Tight | 400 | 13 / 19 | 0 |
| label-lg | Inter Tight | 500 | 14 / 20 | 0 |
| label-md | Inter Tight | 500 | 12 / 16 | 0.2 |
| mono-md | Spline Sans Mono | 500 | 13 / 18 | 0.2 |
| mono-sm | Spline Sans Mono | 500 | 12 / 16 | 0.6 |
| metric-xl | Inter Tight | 600 | 48 / 52 | -1.5 |
| metric-xl-mobile | Inter Tight | 600 | 32 / 36 | -0.75 |

## Layout and components

- Desktop dashboard uses a centered 1360px maximum width with 40px margins. Desktop authentication uses a 7/5 column split (approximately 58% and 42%). Mobile uses 20px page padding, a single column and two metric columns. Gutters are 4, 8, 16, 24 and 32px. Section spacing is 48px.
- Canvas widths are 1280 and 390px. Responsive utilities such as `md:flex` remain in the markup. No custom numeric breakpoint table was supplied. Do not treat canvas widths as switch points.
- Desktop Login uses a full-width primary button with 24px horizontal and 16px vertical padding, an 8px gap and 8px radius. Hover uses light accent. Keyboard focus uses a two-unit ribbon ring and offset. The email input uses 16px horizontal padding, `py-2.5`, white fill, outline-variant border, 8px radius and a red focus border and ring. Heights follow the content and padding.
- Dashboard navigation uses a sticky header, bottom border and `h-16` inner row. Mobile has a drawer. Material Symbols include 16px expand and 18px add glyphs. Recent review cells use `py-4 px-5`, mono-md and tabular figures for IDs.
- Primary panels use 1px ink frames and 12px corners. Internal rules use 1px outline variant. Floating menus use a thin border and subtle shadow. Radius tokens are 0, 4, 6, 8, 12 and 9999px. Preserve individual class lists for exceptions.
