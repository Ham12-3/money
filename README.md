# Mains, a savings landing page

- `npm install`, then `npm run dev` to work on it
- `npm run build` writes one self-contained file, `dist/index.html`, that opens with a double-click
- `npm test` checks the savings maths

Pay, pots, goals and payment order are at the top of `src/plan.js`. Copy is in `index.html` and `src/main.js`, which also runs the scroll scene. To change a pot's photo, replace the file in `src/photos`.

Photos are from Unsplash, under the Unsplash License: rainy window by Tina Sára, red hatchback by Yuri Krupenin, Lisbon trams by Henry Ren, front doors by Megan Waksmundzki.

The waitlist form posts to `ENDPOINT` in `src/waitlist.js`. While that is empty, the form says sign-ups are not open.
