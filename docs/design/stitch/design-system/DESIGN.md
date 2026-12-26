---
name: "Review Desk"
description: "Editorial cybersecurity design system for AI Security Review Desk, pairing warm bone paper, near-black neo-grotesque & italic serif typography, and a sculptural signal-red scanning ribbon."
---

# Review Desk — Design System

## Overview

**AI Security Review Desk** is an editorial, technically precise cybersecurity platform for analyzing AI-generated responses, detecting sensitive data, reviewing findings, redacting confidential content, and managing encrypted scan history.

The visual identity pairs **Minimalism** and **Editorial Contrast**: generous warm off-white paper surfaces (`#F5F3EE`), crisp near-black ink (`#181816`), hairline structural dividers, and expressive oversized typography that mixes tight neo-grotesque sans-serif with italic editorial serif. A vibrant signal-red (`#EF3824`) multi-strand 3D ribbon and luminous scanning line serve as the sole chromatic focal point—representing live data inspection without dark-mode hacker clichés, purple-blue AI gradients, or generic SaaS cards.

## Colors

The palette is anchored in a warm bone-paper light canvas (`#F5F3EE`) and crisp white workspace surfaces (`#FFFFFF`), with near-black (`#181816`) for primary typography and primary dark actions. Signal red (`#EF3824`) is reserved for the generative 3D ribbon, scanning sweep, active focus states, and critical inspection cues, while `#C82315` provides WCAG AA contrast for filled red buttons with white text.

```yaml
colors:
  ribbon-red: "#EF3824"
  accent-crimson: "#920500"
  accent-soft: "#FCECE8"
  on-accent-soft: "#680300"
  token-highlight: "#FAD3C6"
  light:
    primary: "#181816"
    on-primary: "#FFFFFF"
    accent: "#C82315"
    on-accent: "#FFFFFF"
    surface: "#F5F3EE"
    on-surface: "#181816"
    surface-container-lowest: "#FFFFFF"
    surface-container-low: "#EDEAE2"
    surface-container: "#E5E1D8"
    on-surface-variant: "#5E5C56"
    outline: "#7A776F"
    outline-variant: "#D6D2C9"
    error: "#BA1A1A"
    on-error: "#FFFFFF"
    success: "#1B5E20"
    on-success: "#FFFFFF"
```

## Typography

A three-voice editorial hierarchy:
- **Inter Tight** (`headline` and `body`): Clean neo-grotesque for primary titles, UI controls, form labels, and readable prose.
- **Playfair Display** (`editorial`): High-contrast italic serif paired with Inter Tight in signature hero headlines (e.g., *AI Security* **Review Desk**, *Under your control.*).
- **Spline Sans Mono** (`mono`): Crisp monospace for technical index numbers (`01 / ACCESS`), scan identifiers (`SCAN-024`), timestamps, status badges, and privacy/encryption metadata.

```yaml
typography:
  display-lg:
    fontFamily: "Inter Tight"
    fontSize: 56px
    fontWeight: 700
    lineHeight: 60px
    letterSpacing: -1.5px
  display-lg-mobile:
    fontFamily: "Inter Tight"
    fontSize: 32px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.75px
  editorial-lg:
    fontFamily: "Playfair Display"
    fontSize: 56px
    fontWeight: 500
    lineHeight: 60px
    letterSpacing: -0.5px
  editorial-lg-mobile:
    fontFamily: "Playfair Display"
    fontSize: 32px
    fontWeight: 500
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Inter Tight"
    fontSize: 36px
    fontWeight: 600
    lineHeight: 42px
    letterSpacing: -0.75px
  headline-lg-mobile:
    fontFamily: "Inter Tight"
    fontSize: 28px
    fontWeight: 600
    lineHeight: 34px
    letterSpacing: -0.5px
  headline-md:
    fontFamily: "Inter Tight"
    fontSize: 24px
    fontWeight: 600
    lineHeight: 30px
    letterSpacing: -0.35px
  title-lg:
    fontFamily: "Inter Tight"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.2px
  title-md:
    fontFamily: "Inter Tight"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Inter Tight"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter Tight"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 21px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter Tight"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 19px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter Tight"
    fontSize: 14px
    fontWeight: 500
    lineHeight: 20px
    letterSpacing: 0px
  label-md:
    fontFamily: "Inter Tight"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.2px
  mono-md:
    fontFamily: "Spline Sans Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0.2px
  mono-sm:
    fontFamily: "Spline Sans Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.6px
  metric-xl:
    fontFamily: "Inter Tight"
    fontSize: 48px
    fontWeight: 600
    lineHeight: 52px
    letterSpacing: -1.5px
  metric-xl-mobile:
    fontFamily: "Inter Tight"
    fontSize: 32px
    fontWeight: 600
    lineHeight: 36px
    letterSpacing: -0.75px
```

## Layout & Spacing

The desktop layout uses a **Fixed-Max-Width Editorial Grid** (`max-w-[1360px]` centered, `px-10` / `40px` outer margin) for the dashboard, and an **Asymmetric Split-Screen** (`58%` creative ribbon installation / `42%` authentication column) for Login and Registration. On mobile (`390px`), layouts collapse cleanly to a single column with `20px` horizontal padding, compact ribbon headers, and a 2-column metric grid. A strict `4px` / `8px` spatial rhythm keeps all dividers, tables, and form fields aligned.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 48px
  page-margin: 40px
  page-margin-mobile: 20px
```

## Elevation & Depth

**Low-contrast hairline structure, zero heavy shadows.** Hierarchy is created through negative space, thin `1px` borders (`#D6D2C9` for internal dividers, `#181816` for primary workspace frames), and tonal shifts between `#F5F3EE` (canvas) and `#FFFFFF` (active workspace panels). Floating menus (such as the Account dropdown) use a crisp `1px` `#181816` or `#D6D2C9` border with a subtle, tight ambient shadow—never heavy blur or glassmorphism.

## Shapes

Sharp-edged editorial geometry with restrained corner softening: `6px`–`8px` on buttons and inputs, `12px` on primary workspace frames, and `9999px` only for small status dots and avatar circles.

```yaml
rounded:
  none: 0px
  sm: 4px
  DEFAULT: 6px
  md: 8px
  lg: 12px
  full: 9999px
```

## Motion & Micro-interaction

Motion is physically believable, restrained, and hardware-light (suitable for 8GB RAM laptops, animating only `transform`, `opacity`, and `stroke-dashoffset`). All animations honor `@media (prefers-reduced-motion: reduce)` by settling immediately into their resting state.

- **Signature 3D Red Ribbon**: Multi-strand parametric ribbon rendered on lightweight `<canvas>` / SVG paths with slow continuous phase drift (`0.008 rad/frame`) and subtle cursor-reactive wave distortion.
- **Scanning Sweep**: A crisp `1px` luminous red line (`#EF3824`) sweeping vertically or horizontally across the ribbon and active scan elements.
- **Table Row Tracking**: On hover, a `1px` red tracking line travels left-to-right across the row (`200ms`).

```yaml
motion:
  state-change:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  input-focus:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-enter:
    duration: 480ms
    delay: 0ms
    timingFunction: cubic-bezier(0.16, 1, 0.3, 1)
  dropdown-enter:
    duration: 200ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  counter-up:
    duration: 750ms
    delay: 100ms
    timingFunction: cubic-bezier(0.16, 1, 0.3, 1)
  chart-draw:
    duration: 1000ms
    delay: 150ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
  row-hover:
    duration: 200ms
    delay: 0ms
    timingFunction: ease-out
```

## Voice & Content Strategy

- **Tone**: Calm, technically precise, transparent, and understated. Never alarmist, never hype-driven.
- **Capitalisation**: Sentence case for all headings, labels, buttons, and table headers (`Security overview.`, `New scan`, `Review history`, `Scan reference`). Monospace technical indices use uppercase (`01 / ACCESS`, `WORKSPACE / OVERVIEW`, `SCAN ENGINE`).
- **Terminology**: Use *scan*, *findings*, *review*, *redacted*, *encrypted*, and *retention*. Never use *AI threat score*, *hacker*, *cyber-shield*, or *end-to-end encrypted* (state `AES-256-GCM encrypted` for saved scans and `Processed locally in your browser` for anonymous scans).
- **Formatting**: Tabular numbers (`tabular-nums`) for all counts, dates, and scan IDs (`SCAN-024`, `08`, `7 days`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Dropdown Menu** → `@components/dropdown-menu.html` — `dropdown-menu-standard`, `dropdown-menu-with-icon`, `dropdown-menu-with-submenu`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Typography** → `@components/typography.html` — `typography-display`, `typography-body`, `typography-label`
