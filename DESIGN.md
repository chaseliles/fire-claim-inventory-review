# Fire damage review site — design rules

References: @Voxyz_ai "20 things" (write DESIGN.md first; restrained palette;
every button/card/input of a kind looks alike; tap-size buttons; loading/empty/error states; transitions on
sheets and tabs; keyboard works), @jonathan_wilke / transitions.dev (small, purposeful motion; no purple
gradients; don't border every box), @thenowhereway list (21st.dev, magicui, mobbin: real product UI, not
"AI-generated" look), @Manixh02 checklist (title, description, favicon, alt text, compressed images,
mobile breakpoints, sticky mobile CTA, form error states).

## Type
- Display: Newsreader (serif, optical sizes), 600. Used for page title, group titles, prices.
- Text/UI: IBM Plex Sans 400/500/600. Numbers use tabular figures.
- Scale (px): 12 / 13 / 15 / 17 / 20 / 26 / 34. Body 15–16. Labels 12 uppercase tracking .06em.

## Color (no gradients, no glass, no emoji)
- Paper #F3EFE7 (page), Surface #FFFDF9 (cards), Sunk #ECE6DA (wells/inputs bg on hover)
- Ink #1E1C19, Ink-2 #5F5A52, Ink-3 #8D877D, Rule #E2DBCF
- Approve (green) #24573F, Flag (amber) #9A5B13, Replace tag #7B3526 on #F2E2DA, Clean tag #2E5A6B on #DFEAEC
- Link #1F4E6E

## Space and shape
- 4px grid: 4, 8, 12, 16, 20, 24, 32, 48.
- Radius: 6 (tags, inputs small), 10 (inputs, buttons), 14 (cards). Nothing else.
- Separation by whitespace and one hairline rule, not boxes around everything. Shadow only on cards:
  0 1px 2px rgba(30,28,25,.06), 0 6px 24px rgba(30,28,25,.06).

## Motion
- 160ms ease-out for state changes (approve/flag color, chip select); 220ms cubic-bezier(.2,.8,.2,1) for row
  expand and sheet open; swipe follows the finger and springs back. Respect prefers-reduced-motion.

## Components
- Buttons: 48px tall primary (Approve), secondary outlined (Flag). Pressed = 1px down, disabled = 40% ink.
- Tags: REPLACE / CLEAN, uppercase 11px.
- Inputs: 48px, 16px text (no iOS zoom), label above, error text below in amber.

## Content rules
- Never show column K (Admin's private notes) anywhere, including the data payload.
- Rows marked DUPLICATE are never shown. No internal reference codes in visible text.
