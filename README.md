# Mains, a savings landing page

- `npm install`, then `npm run dev` to work on it
- `npm run build` writes one self-contained file, `dist/index.html`, that opens with a double-click
- `npm test` checks the savings maths

Pay, lines, pots, goals and payment order are at the top of `src/plan.js`. Copy is in `index.html`, the 3D scene in `src/scene.js`.

The waitlist form posts to `ENDPOINT` in `src/waitlist.js`. While that is empty, the form says sign-ups are not open.
