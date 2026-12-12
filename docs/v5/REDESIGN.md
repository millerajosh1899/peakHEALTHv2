# peakHEALTH v5 redesign

Branch: `v5-redesign`, cut from `v4-planner` at `dfd32bf`.
Method: [unslop](https://github.com/heydamir/unslop) by Damir Sokolovsky (CC BY 4.0) — audit, direction, then nine passes in order.

This branch changes the look and the words. It does not change what the app does: the same screens, in the same order, with the same data.

---

## 1. The design we have now

`docs/design-reference.png` is the screen the current system was built from: navy surfaces, blue gradient buttons, blue glows, a blue gradient timer, "Good morning, Alex / Small steps. Big progress", uppercase tracked labels, a sparkline in every stat card, and a six-colour rainbow in the charts. `src/styles/tokens.css` and §11 copy that reference almost line for line.

## 2. Audit

Every line below is a sign of slop from `references/signs.md`, with where it lives.

### Surfaces and colour

1. The surfaces read blue, not neutral. `--bg #070d1a`, `--surface-1 #0e1626`, `--surface-2 #131d31`, `--border #1e2a44` are all a blue navy. When a lifter looks at this for an hour, the blue is the loudest thing on the screen. — `src/styles/tokens.css`
2. Hue gradient on every primary button. `--accent-gradient: linear-gradient(135deg, indigo, cyan)` fills the primary action. — `src/components/ui/Button.tsx:17`
3. Gradient text on the hero number. The live workout timer is clipped to the accent gradient. — `src/styles/globals.css` (`.text-accent-gradient`), `src/features/workout/components/LiveWorkoutHeader.tsx:91`
4. Coloured glows in eight places: the active nav item, the active workout pill, the featured card, an open settings row, a selected list row, a PR badge, a PR toast and the summary PR block. Each one is `shadow-[0_0_..px_var(--accent-glow)]`. — `SideNav.tsx:61`, `ActiveWorkoutPill.tsx:33`, `FeaturedCard.tsx:12`, `SettingsSection.tsx:46`, `ListRow.tsx:45`, `PrBadge.tsx:39`, `Toast.tsx:68`, `workout/summary/page.tsx:252`
5. Coloured borders above hairline strength: `border-accent/40` on the featured card, the open settings row and the selected row, plus a gold border on the PR toast. — same files
6. Every element highlighted. The nav item, the featured card, the selected row and the PR badge all glow in the accent, so nothing stands out. — same files
7. Tinted icon tile on every page header, on every settings row and in every empty state, all in the same accent wash, so the tint means nothing. — `src/components/ui/IconTile.tsx`
8. Rainbow palettes: eight fixed muscle hues and six chart hues, plus accent-gradient mini bars in all four analytics KPI cards. Nothing leads. — `src/styles/tokens.css`, `src/features/analytics/components/AnalyticsKpis.tsx:31`

### Type

9. Three families at once (Inter, JetBrains Mono, Space Grotesk) and headings at weight 700 through `font-bold` on page titles, metric values, cards and the timer. — `src/app/layout.tsx`, `src/components/ui/Card.tsx`, `src/app/page.tsx`
10. Uppercase labels with wide tracking everywhere: `MetricLabel`, `StatTile`, the "Your next workout" eyebrow, card titles at `tracking-wide`. — `Card.tsx`, `StatTile.tsx`, `app/page.tsx:158`

### Spacing and layout

11. The app is a narrow column. Content is capped at `max-w-5xl` (1024) inside a 240 rail, so at 1440 the screen is mostly margin. — `src/app/page.tsx`, `analytics/page.tsx`, `AppShell.tsx`
12. Tiles that fix their own top padding with `pt-4` on `CardContent`, which says the card's base padding is wrong. — `MetricTiles.tsx`, `AnalyticsKpis.tsx`
13. One radius for everything (14px cards, 14px buttons, 14px nav rows) and full pills for chips, with no nested radius rule. — `tokens.css` (`--radius-card`), `Chip.tsx`

### Copy

14. A greeting as the page title, with a vague line under it: "Good morning, Alex / Ready for your next session?" — `src/app/page.tsx:129`
15. Title case verbs: "Start New Workout", "Start your first", "View All →". — `src/app/page.tsx`
16. Trailing periods on short lines, and label fragments: "No split is active.", "Every dashboard keeps its own filters, saved on this device.", "tap to log". — `src/app/page.tsx`, `analytics/page.tsx`, `MetricTiles.tsx`

### Motion and depth

17. `hover:brightness-110` animates a filter on every button, which is not a colour or surface change. — `Button.tsx`
18. A 50% black shadow on dark cards, and a translucent blurred bottom bar. Depth on a dark surface comes from the surface step and a hairline. — `tokens.css` (`--shadow`), `BottomBar.tsx`
19. `animate-ping` on the active workout dot and `animate-pulse` on skeletons. Both are honest states, so they stay, but the ping drops to a still dot with a hairline ring.

### What is already right

- Line icons from lucide at one size, no emoji anywhere in the interface.
- Tabular figures on every number, and one weight format.
- Real data everywhere; no invented claims, no fake testimonials.
- Tap targets at 48px, safe-area insets, a focus ring, reduced-motion support.
- The information architecture is sound. Nothing gets renamed or reordered.

---

## 3. Direction

- **Product.** A local-first strength log for one lifter: plan the session, log each set on a phone in the gym, then see what got stronger.
- **Character.** Steady, exact, a little industrial.
- **World.** Iron plates, chalk dust and a rubber floor in an empty gym at six in the morning.
- **Moments.**
  1. The live set screen. The largest figures in the app, chalk white on steel, and the one row in front of you is the only coloured thing on the screen.
  2. The plate calculator. Real bumper plate colours, plates stacked at their true widths.
  3. The body-weight and training-load trend. One steel line, one accent point for the latest reading, a quiet grid.
- **Signature.** A 2px tick in the left gutter of every logged set: muted for a set already done, accent for the set in front of you. The same tick appears in the live screen, history, the plan preview and the workout summary.

### Palette

- One neutral ramp, graphite with a cold tint toward steel: `#0f0f10`, `#141415`, `#19191b`, `#232325` on dark, and `#fafafa`, `#ffffff`, `#f4f4f5` on light. Blue leaves the surfaces.
- Three text roles only: primary, secondary, muted.
- **One accent: plate red.** A 25 kg bumper plate at oxide strength, `#c6402f` on light and `#e2604f` on dark. It marks the current set, the PR and the one figure that matters. It stays under a few percent of the screen.
- The primary button on dark is chalk off-white from the ramp with dark text; on light it is near-black with white text. No gradient, no glow.
- Destructive actions keep the same red, but only as text inside a confirm sheet, never as a filled button in a list.
- Muscle groups and chart series drop the rainbow. A chart uses neutral steps with the accent on the leading series. The plate calculator keeps true plate colours, because there the colour is the information.
- The eight accent presets in Settings stay, so a user who wants another colour keeps that choice. Only the indigo-to-cyan gradient is removed.

### Type

- One interface family: **Inter**, kept because it is already there and the character is exact. Partner: **JetBrains Mono** for figures and meta only. Space Grotesk and every display-bold heading go.
- Weights 400 and 500, with 600 for the page title. Sizes from the scale: 12 meta, 14 body and nav, 28 to 32 page title, 32 card figure, 44 to 56 live timer.
- Sentence case everywhere. Letter spacing zero below 16px.

### Layout

- Content widens to 1440 with 24 to 32 page padding. The rail stays 240 to 280.
- Nav rows 36 tall with a 2px gap. Cards 20 to 24 padding. One radius rule: controls 10, cards 14, panels 18, inner radius = outer minus padding.
- No uppercase eyebrows. Section labels are 12px, muted, sentence case.

### The unslop order

1. Spacing, 2. colour, 3. icons, 4. copy, 5. type, 6. layout, 7. details, 8. visuals, 9. motion.
Work lands on this branch pass by pass, and each pass gets one commit and a push.

---

## 4. What landed

Josh agreed to the direction and asked to keep a choice of accents, so the eight presets stay and every one is now a single solid tone. The whole app was reworked, pass by pass.

- **Spacing.** One 4px rhythm: cards 20 to 24, rows 36 to 44, one row height and one gap per list. One-off paddings are gone.
- **Colour.** Graphite surfaces (no hue), three text roles, one accent beside the chalk primary action. No gradient, no glow, no coloured border, no coloured shadow anywhere.
- **Icons.** lucide at 16 or 18px with a 1.5 stroke in the muted role; decorative icons dropped.
- **Copy.** Sentence case, no greeting, no trailing periods on labels, no exclamation marks. Section descriptions fit one line. The summary says what the athlete did, not "Great work"
- **Type.** Inter plus JetBrains Mono. Space Grotesk and every 700 heading are gone; the live timer is a plain 48px figure.
- **Layout.** One `.page` container at 1440 with 32px gutters. The dashboard is a session panel with three figures beside a recent list. Settings sits in a 720px measure.
- **Details.** Radius by size, nested radii add up, numbers tabular and right-aligned in one column. Signature tick: a 2px gutter mark, muted on a logged set and accent on the set in front of you.
- **Visuals.** The plate calculator is the moment: real bumper colours, plates at true diameters, collars and the total in mono. Charts lead with the accent and fall back to grey steps.
- **Motion.** `transition-colors` at 120ms on one easing curve. No `animate-ping`, no `transition-all`, no `hover:scale`.

### Checked in a browser

The static export on a phone-width tab: dashboard, settings, analytics with and without data, start workout, and the live workout. Light and dark. Fixed after looking: the date title wrapped, the empty weight dash read as a rule, the live header squeezed its title to nothing, the analytics tabs and date presets broke into ragged lines, and the KPI row stacked one card per row.

### Not checked

- A desktop-width pixel review and the planner and coach screens in a browser; those are verified through code and tests only.
- Charts drawn from a full history; only a single weigh-in was on the device.
- `e2e/` was updated for the renamed settings sections but not run, because it needs a browser install in this VM.

### Still to decide

- Josh writes `server/` and tests on his phone on `v4-planner`. This branch is app side only.
- The six planner endpoints and columns on `server/` are still open from `docs/v3/PLANNER_PROGRESS.md`.
