# Design

Warm stone background, white surfaces, one terracotta accent. The accent means "press this" or "you are here", so use it sparingly.

## Colours

All colours are set once at the top of `src/index.css`, for light and dark. Screens use names, never hex values.

| Name | Use | Class |
|---|---|---|
| canvas | page background | `bg-canvas` |
| surface | cards, dialogs | `bg-surface` |
| sunken | quiet areas inside a card, tracks | `bg-sunken` |
| line | borders (the default) | `border` |
| ink, soft | main text, secondary text | `text-ink`, `text-soft` |
| brand, brand-strong, brand-tint, on-brand | main button, its hover, pale background, text on it | `bg-brand` … |
| good, warn, bad, each with a `-tint` | success, attention, problem | `text-good`, `bg-good-tint` … |

To change the brand colour, change the four `--brand` values in both blocks. Check that white text on `--brand` is easy to read (contrast 4.5 or more).

Green, amber and red always carry a meaning, and always come with words. Never rely on colour alone.

On the QR menu, each restaurant's own colour replaces `--brand` (`useBrandColor` in `lib/theme.ts`). It is darkened or lightened when needed so text stays readable.

## Type

| Font | For |
|---|---|
| Bricolage Grotesque | `h1`, `h2`, and large names (`font-display`) |
| Geist | everything else |
| Noto Sans Devanagari | Hindi, chosen automatically |

The fonts are part of the app, so nothing is loaded from Google. Add `tabular-nums` to money and counts that line up in a column.

## Shapes and space

Cards `rounded-xl` with a border and no shadow. Controls `rounded-lg`. Shadows only on things that float. Space in steps of 4 px. Anything tapped during service is at least 40 px high.

## Pieces

Everything is in `src/components/ui.tsx`. Use these before making something new.

| Need | Use |
|---|---|
| Buttons | `Button` (`primary`, `secondary`, `ghost`, `danger`), `IconButton` (needs a `label`), `buttonClass` for links |
| Forms | `Input`, `Textarea`, `Select`, `Switch`, `Toggle`, `Stepper` |
| Choose one of a few | `Segmented` |
| Page | `PageHeader`, `Section`, `Card` |
| Status | `Badge`, `Notice` |
| Loading, empty, failed | `Loaded` with a `skeleton`, and `Empty` |
| Over the page | `Dialog` (slides up from the bottom on phones), `Confirm` before anything that cannot be undone, `Menu` |
| Charts | `charts.tsx`: `TimeChart`, `SplitBar`, `RankedBars`, `Stat` |

One main button per screen. Every screen has a loading, an empty and a failed state, and the empty one says what to do next.

Chart colours are `--chart-1` to `--chart-3`, in that order. They were checked for colour-blind readers in both themes. If you need a fourth, use a list or a second chart.

## Words

- Plain and short. "Send to kitchen", not "Submit order request".
- A button says what it does, and the message after it uses the same word.
- Errors say what happened and what to do. No codes, no blame.
- Sentence case everywhere.

## Before you finish a screen

- [ ] Works at 375 px wide without sideways scrolling
- [ ] Light and dark
- [ ] Can be used with the keyboard, and the focus ring shows
- [ ] Long names, empty lists and a lost connection
