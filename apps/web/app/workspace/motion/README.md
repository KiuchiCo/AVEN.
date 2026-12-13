# Workspace motion

Styles: `../motion.css` (workspace only; the client portal has its own frame and does not load it).
Level: `full | balanced | minimal`, saved on the account, rendered as `data-motion` on `.workspace-app`.
The system's reduce-motion setting always means minimal, in CSS and in `useMotionLevel()`.

## Tokens (resolve per level; use these, never literal times)

- Durations `--mo-dur-`: `press hover tooltip dropdown tab modal exit layout page intro dashboard chart celebrate`; delay step `--mo-stagger`.
- Easings: `--mo-ease-out --mo-ease-in --mo-ease-in-out --mo-spring --mo-spring-soft`.
- Distances: `--mo-shift-s|m|l`, `--mo-scale-from`, `--mo-scale-press`, `--mo-lift`.

Animate `opacity`, `translate`, `scale` (not `transform`, which components may already use). Keyframes: `mo-fade mo-rise mo-drop mo-pop mo-out mo-grow-x mo-grow-y`.
Fill entrances `backwards` only. Never wait for `transitionend`/`animationend`.

## Classes (work in portals too)

`mo-enter` `mo-fade` `mo-dashboard` `mo-dropdown` `mo-tooltip` `mo-modal` `mo-stagger` (on the parent) `mo-grow-y` `mo-grow-x` `mo-press` `mo-lift`.
`mo-press` / `mo-lift` set the `transition` property. If the element already has transitions, do not add the class; append `var(--mo-t-press)` / `var(--mo-t-lift)` to its own list and set `scale` / `translate` on `:active` / `:hover` yourself.
Pages need nothing: each child of `.workspace-content` fades in, slower for the first page of a browser session. Add `mo-enter` for a rise.

## Helpers (this folder)

- `useMotionLevel()` from `./use-motion`: the level in force. `motionMs('--mo-dur-x', fallback)` reads a token.
- `useFlip(containerRef, orderString)` from `./use-flip`: items carry `data-flip-key`; skipped at minimal and above 50 items. A third argument (column count, say) marks a reflow: when it changes, nothing glides.
- `<CountUp value={n} format={fn} />` from `./count-up`: counts only on a real change, full level only.
- `const { present, props } = usePresence(open)` from `./use-presence`: `{present && <div {...props}>}` on the outermost overlay element.
- `<Celebration when={done} />` from `./celebration`: inside a `position: relative` box; fires when `when` turns true.
