# Phase 4 design proposal (roadmap 4.11)

A working prototype of the proposed brand, website, sign-up flow and app,
with sample data only (no customer data).

Open `index.html` in a browser. The top bar switches between the proposal,
the website, sign-up and onboarding, and the app; between the three
design directions; light and dark; and desktop, tablet and mobile.

- `styles.css`: tokens for the three directions in both themes, plus all components
- `data.js`: synthetic workspace, boards, tasks and people
- `core.js`: state, icons, logo concepts, render loop
- `product.js`: app views, task panel, settings, auth and onboarding
- `site.js`: public website
- `proposal.js`: the proposal document
- `before/`: current screens (public pages from production, app from a local copy with seed data)
- `after/`: the same screens in the prototype

This is a design reference, not production code. The approved direction is
implemented in the app itself (roadmap 4.12).
