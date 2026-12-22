---
name: frontend-design
description: Plan and check a Svelte interface against the requested task, accessibility and responsive behavior.
---

# Frontend design

Start with the user's task and the existing screens, components and tokens.
Identify the primary action, information hierarchy and states the request
actually needs. If the audience, workflow or visual direction is still
unknown after reading [`docs/design.md`](../../docs/design.md) and, if it exists,
`.prime/leads/owner-words.md`, and changes the design, ask through the lead before
choosing. Do not build a design system for one screen.

## A new look

For a new kind of screen without an approved picture; a small one copies its
neighbours. Find the picture before anybody builds.

1. Give designers a shorter brief than usual, about ten lines: who sits there, what
   they came to do, the user's words, what the user has approved, the content. They
   draw in throwaway HTML, so leave out requirements and lists of states. Give them
   facts and questions, not solutions, or you get your own idea back.
2. Two pairs, apart, each draw one desktop screen in one theme, full of believable
   content. Open each screenshot at full size beside an excellent real product in
   use, change the one weakest thing, repeat. When it stops getting better, bring
   in a fresh pair. Keep the better one; mixing two spoils both.
3. Lay it on one sheet with all other screens: those that each try to be best drift
   apart. Look hardest at a size or kind of element that no other screen has.
4. Three agents who did not draw it look, each alone, and write down their first
   sentence and the words in which the user would refuse it. Each can stop it.
   Answer a doubt in the picture; you won't be there to explain it to the user.
5. Hold it against the requirements. Before anybody builds, the co-lead decides, once
   nobody in step 4 stops it, and the lead tells the user in a line. If it changes
   something the user has approved, that line says so. Then draw the states, the phone
   and the second theme. The built page goes through 3 and 4 again, beside its picture
   at one size; compare where the heading and first row stand.

## Building and checking the page

Build the approved picture as it is; whoever builds does not redesign it. The words
on the page have one owner, who gives one answer: ask them instead of settling a
wording among builders.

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
