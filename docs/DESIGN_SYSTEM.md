# Design

Warm stone background, white surfaces, one terracotta accent. The accent means "press this" or "you are here", so use it sparingly. Depth comes from soft shadows and very light gradients, never from strong colour.

## Colours

All colours are set once at the top of `src/index.css`, for light and dark. Screens use names, never hex values.

| Name | Use | Class |
|---|---|---|
| canvas | page background | `bg-canvas` |
| surface | cards, dialogs | `bg-surface` |
| sunken | quiet areas inside a card, tracks | `bg-sunken` |
| line, line-strong | borders (the default), and dashed or stronger outlines | `border`, `border-line-strong` |
| ink, soft | main text, secondary text | `text-ink`, `text-soft` |
| brand, brand-strong, brand-tint, on-brand | main button, its hover, pale background, text on it | `bg-brand` … |
| brand-glow | the warm light in gradients and glows, never for text | `from-brand-glow/40` |
| good, warn, bad, each with a `-tint` | success, attention, problem | `text-good`, `bg-good-tint` … |

To change the brand colour, change the four `--brand` values in both blocks. Check that white text on `--brand` is easy to read (contrast 4.5 or more).

Green, amber and red always carry a meaning, and always come with words. Never rely on colour alone.

On the QR menu, each restaurant's own colour replaces `--brand` (`useBrandColor` in `lib/theme.ts`). It is darkened or lightened when needed so text stays readable.

## Type

| Font | For |
|---|---|
| Plus Jakarta Sans | headings, big numbers and names (`font-display`, and every `h1` to `h3`) |
| Inter | everything else |
| Instrument Serif, italic | one or two accent words in a headline on the public website (`font-serif`, or `Accent` in `features/public/parts.tsx`). Loaded only there |
| Noto Sans Devanagari | Hindi, chosen automatically |

The fonts are part of the app, so nothing is loaded from Google. Headings are tight (`tracking-tight`) and balanced over lines. Add `tabular-nums` to money and counts that line up in a column.

## Shapes and space

Cards `rounded-2xl` with a border and `shadow-xs`. Controls `rounded-lg` or `rounded-xl`. Bigger shadows (`shadow-md` to `shadow-xl`, set as `--elev-1` to `--elev-4`) only on things that float: menus, dialogs, toasts. Space in steps of 4 px. Anything tapped during service is at least 40 px high.

## Motion

Short and calm: 150 to 350 ms, easing `--ease-fluid` (or `--ease-spring` for sheets). Ready-made: `animate-in`, `animate-up` (fade and rise), `animate-pop`, `animate-sheet`, their `-out` versions for closing, `stagger` with `style={seq(i)}` for lists, `lift` for cards that can be clicked, `animate-ring` for something that needs attention now (a calling table). Charts draw in once. Nothing moves forever except a live signal, and browsers set to reduce motion get none.

## Pieces

Everything is in `src/components/ui.tsx`. Use these before making something new.

| Need | Use |
|---|---|
| Buttons | `Button` (`primary`, `secondary`, `ghost`, `danger`), `IconButton` (needs a `label`), `buttonClass` for links |
| Forms | `Input`, `Textarea`, `Select`, `Switch`, `Toggle`, `Stepper` |
| Choose one of a few | `Segmented` |
| Page | `PageHeader`, `Section`, `Card` |
| Status | `Badge` (with `dot`), `Notice`, `Meter` for usage against a limit |
| Loading, empty, failed | `Loaded` with a `skeleton`, and `Empty` with an `Illustration` (`components/Illustration.tsx`) |
| Over the page | `Dialog` (slides up from the bottom on phones), `Confirm` before anything that cannot be undone, `Menu`, `Popover` |
| Messages | `toast` from `sonner`: `toast.success`, `toast.error`, with an `action` button when there is one obvious next step |
| Charts | `charts.tsx`: `TimeChart`, `SplitBar`, `RankedBars`, `Stat` (with an icon and a `trend` line), `Delta` |
| Plans | `components/Plans.tsx`: `PlanCard`, `PlanGrid`, `PlanCompare`, `CycleSwitch`; `Upgrade` and `PlanLock` for features a plan does not include |
| Photos | `ImagePicker`, which opens the crop window |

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
- [ ] With the plan feature off, if the screen depends on one
