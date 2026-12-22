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

## A new look

For a screen without an approved picture. Find the picture before anybody builds.

1. Brief designers in ten lines: who sits there, what they came to do, the user's
   words, what the user has approved, the content. They write no code, so keep
   requirements and lists of states from them; those make a page correct, not good.
2. Two pairs, apart, each draw one desktop screen in one theme, full of believable
   content. Open each screenshot at full size beside an excellent real product in
   use, change the one weakest thing, repeat. When it stops getting better, bring in
   a fresh pair. Keep the better one; mixing two spoils both.
3. Lay it on one sheet with all other screens. Belonging comes before winning:
   screens that each try to be best drift apart. Look hardest at a new size or kind.
4. Three people look, each alone, and write down their first sentence and the
   words in which the user would refuse it. Each can stop it; nobody is outvoted.
   Answer a doubt in the picture: the user will have it too, without you there to
   explain. Strangers find faults, but their favourite is not the user's.
5. Then hold it against the requirements and draw the states, the phone and the
   second theme. The built page goes through 3 and 4 again, beside its picture at
   the same size. Compare where the heading and first row stand; different content
   hides a shift.

## Building and checking the page

Read the checkout's `docs/conventions.md` §18. Sketch the narrowest view first.
Use realistic synthetic content: short and long names, wrapping text, no data
and a failed action where applicable. Establish a readable type scale, visible
focus and enough contrast. Use spacing and alignment before adding decoration.
Where people write text, look at one ordinary report too: a list past 100, a list
in a list, a table with an empty cell, code and right-to-left words.

Exercise the real view with `playwright-cli`. Check keyboard order, accessible
names, overflow, zoom and narrow/wide widths. Inspect the result visually and
verify the main action by its outcome. Report what you saw, what changed and
what was not checked. Keep private screenshots out of commits.
