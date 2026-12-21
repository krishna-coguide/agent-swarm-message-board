---
name: frontend-design
description: Plan and check a Svelte interface against the requested task, accessibility and responsive behavior.
---

# Frontend design

Start with the user's task and the existing screens, components and tokens.
Identify the primary action, information hierarchy and states the request
actually needs. If the audience, workflow or visual direction is still
unknown after reading `.prime/leads/owner-words.md` and changes the design, ask
through the lead before choosing. Do not build a design system for one
screen.

Read the checkout's `docs/conventions.md` §18. Sketch the narrowest view first.
Use realistic synthetic content: short and long names, wrapping text, no data
and a failed action where applicable. Establish a readable type scale, visible
focus and enough contrast. Use spacing and alignment before adding decoration.

Exercise the real view with `playwright-cli`. Check keyboard order, accessible
names, overflow, zoom and narrow/wide widths. Inspect the result visually and
verify the main action by its outcome. Report what you saw, what changed and
what was not checked. Keep private screenshots out of commits.
