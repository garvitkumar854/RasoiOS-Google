# Design System — RasoiOS

## 1. Visual Direction
Crisp Warm Stone & Terracotta hospitality SaaS — structured hairline borders, generous whitespace, single-elevation surfaces, and zero-pill typographic metadata.

## 2. Dual-Theme Tokens (Light & Dark)
- **Light Theme**:
  - Canvas: `#FAF9F7` | Surface: `#FFFFFF` | Surface Muted: `#F3F0EB`
  - Border: `#E5E0D8` | Foreground: `#1A1816` | Muted Foreground: `#635D56`
  - Primary Accent: `#C2410C` (hover `#9A3412`)
- **Dark Theme** (`.dark` class via `@custom-variant dark (&:where(.dark, .dark *));`):
  - Canvas: `#121110` | Surface: `#1B1917` | Surface Muted: `#24211E`
  - Border: `#2E2A26` | Foreground: `#F5F2ED` | Muted Foreground: `#A8A096`
  - Primary Accent: `#EA580C` (hover `#F97316`)
- **Semantic Statuses** (always paired with explicit text labels):
  - Nominal / Ready / Paid: `#15803D` (Light) / `#22C55E` (Dark)
  - Preparing / Trialing / Warning: `#B45309` (Light) / `#F59E0B` (Dark)
  - Alert / Cancelled / Non-Veg: `#B91C1C` (Light) / `#EF4444` (Dark)

## 3. Typography (2+1 Rule)
- **Display**: `Plus Jakarta Sans` (`600`–`700`, `text-wrap: balance`)
- **Body**: `DM Sans` (`400`–`500`, `14px`–`16px`)
- **Data / INR / Timers**: `JetBrains Mono` (`tabular-nums`)

## 4. Layout & Ergonomic Rules
- Public header strictly 3 zones (`Brand Wordmark` — `4–5 nav links` — `1 CTA`).
- Workspace uses `256px` sidebar + contextual breadcrumb top bar + single-elevation hairline panels.
- Mobile QR Menu adheres to thumb-zone ergonomics (`44px+` touch targets, sticky bottom cart bar $\le 15\%$ viewport height).
