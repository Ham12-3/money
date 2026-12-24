# Mains, a savings landing page

- `npm install`, then `npm run dev` to work on it
- `npm run build` writes the finished page to `dist/index.html`. Everything is inside that one file, so it opens with a double-click.
- `npm test` checks the savings maths

Pay, pots, goals and payment order are at the top of `src/plan.js`. Copy is in `index.html` and `src/main.js`. The waitlist form posts to `ENDPOINT` in `src/waitlist.js`. While that is empty, the form says sign-ups are not open.

## The 3D scene

One canvas sits behind the whole page and `src/scene.js` draws it live with three.js. Objects are placed by elements in the page: anything with `class="spot"` and `data-o` marks where one goes and how big it is, so moving an object is a CSS change. On each section, `data-light` sets the time of day (0 is night, 1 is dawn) and `data-rib` says which part of the window is behind ribbed glass (`0 .5` is the left half). Coin stacks, paint and house lights follow the amounts in the planner. Browsers without WebGL 2 get the page without the objects.

The models are built by `3d/objects.py` in Blender 5.3 and compressed by `3d/pack.mjs`:

    blender -b --factory-startup -P 3d/objects.py -- raw.glb
    node 3d/pack.mjs raw.glb src/models/objects.glb

The car needs `3d/assets/car/CarConcept.glb`, which is not in git. The pack script needs `@gltf-transform/core`, `@gltf-transform/extensions`, `@gltf-transform/functions` and `meshoptimizer`.

An earlier version, a path-traced film of a street, is in commit `ee3e9b4`.

## Credits

- Car: [Car Concept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept) by Darmstadt Graphics Group, CC BY 4.0. Changed: simplified, new paint and materials. The licence needs this credit to stay on the page.
