<!-- last-reviewed: 2026-11-08 · tested with: Claude Code -->
# Motion

The profile's `motion` value sets the stance: `none` (no animation beyond state feedback), `subtle` (default), `expressive` (showcase and event pages). Research on attention found that strong animation holds the eye but lowered the action people came for, while a subtle background highlight worked best. Default to less.

## Should it move?

1. How often is it triggered? Many times a day or from the keyboard → no animation. Occasionally (menu, dialog) → short and standard. Rarely (success, onboarding) → may be choreographed.
2. Does it answer a question: where did this come from, did my click register, what changed? No → cut it.

## Prohibitions

- Do not pulse, breathe or shimmer things that are not live. Exception: a placeholder while its content loads.
- Do not use `transition: all`; name the properties.
- Do not scale cards up on hover; use a color or surface step.
- Do not animate width, height, top, left or margins; use `transform` and `opacity`.
- Do not fade every section in on scroll. Do not use parallax or floating loops. Marketing pages may keep one entrance for the first screen.
- Do not animate what is triggered by the keyboard or seen many times a day (tabs, filters, in-page navigation).
- Do not play entrance animations on content already visible at page load.
- Do not ignore `prefers-reduced-motion`: same information, no movement.
- Do not use bounce or overshoot on plain UI.

## Removing an animation

Deleting only the animation can leave the page broken. Remove with it:

- the start state (`opacity: 0`, a hiding class, `initial` values), or the content stays invisible; `render-check` reports text that is still transparent after scrolling as `scroll-reveal`
- code that waits for it (`animationend`, `transitionend`, timers set to its duration)
- keyframes, utility classes and library imports nothing uses any more

If removing it reveals a jump in the layout, the animation was hiding a layout shift: fix the shift.

## Defaults

| What | Duration | Curve |
| --- | --- | --- |
| Hover, press, color | 100–150 ms | ease |
| Menu, tooltip, popover | 150–250 ms | ease-out |
| Dialog, drawer, toast | 200–300 ms | ease-out |
| Page or section transition | 300–400 ms | ease-out |
| Something already on screen moves | as above | ease-in-out |
| Spinner, marquee | constant | linear |

Exits run about a quarter faster than entrances. If it feels slow, shorten it before changing anything else. Interactive motion must be interruptible: start from where the element is, never lock input. Enter from a slightly smaller size and transparent, never from zero size.

## Page transitions

Cross-document view transitions (`@view-transition { navigation: auto; }`) take a picture of the old page and of the new one and animate between the two.

- Fade through the page color: the old page out first (about 140 ms, ease-in), then the new one in (about 260 ms, ease-out, delayed by the exit). When both fade at once, two headings stand on top of each other.
- Give an element the same `view-transition-name` on both pages only when its box has the same size and crop on both. Otherwise the two pictures cross-fade and it shows twice; let it go with the page.
- A named element that is off screen or under an open dialog is drawn over the page during the transition. Take its name away for that navigation: in `pageswap` on the old page, in `pagereveal` on the new one (a script in the `head`, without `defer`), `style.viewTransitionName = 'none'` until `viewTransition.finished`.
- With reduced motion, no animation on the `::view-transition-*` pseudo-elements.

Check a transition half way: in `pagereveal`, `event.viewTransition.ready.then(() => setTimeout(() => document.getAnimations().forEach((a) => a.pause()), 150))`; navigate by clicking a link, take a screenshot, and once more with a later pause. Remove the check afterwards.

## Expressive pages

Showcase and event pages may choreograph one sequence. Write it as a timeline with named timings at the top of the file, keep it under about 2.5 s, give the eye a target throughout, and verify it frame by frame (see `site-verify`). One choreographed moment per page.
