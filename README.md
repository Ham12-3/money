# Mains, a savings landing page

- `npm install`, then `npm run dev` to work on it
- `npm run build` writes the finished page to `dist`: `index.html` and a `film` folder. Keep them together. It opens with a double-click.
- `npm test` checks the savings maths

Pay, pots, goals and payment order are at the top of `src/plan.js`. Copy is in `index.html` and `src/main.js`, which also runs the scroll scene. The waitlist form posts to `ENDPOINT` in `src/waitlist.js`. While that is empty, the form says sign-ups are not open.

## The 3D street

The street is modelled and path-traced in Blender, one picture per scroll step. Each step stores the street, the house lights, the poster, the headlights and the car's paint separately. `src/film.js` puts them together in WebGL using the savings amounts, and adds the rain and the misted window live. There is a wide film for computers and a tall one for phones. Browsers without WebGL 2 show a still picture.

To change the street, edit `3d/street.py`, then render and pack again with Blender 5.3 (`R` is any folder with about 3 GB free):

    blender -b --factory-startup -P 3d/street.py -- R/wide 0-100 --size 1440x810 --spp 48
    blender -b --factory-startup -P 3d/pack.py   -- R/wide wide public/film

Add `--tall --size 640x1280` and use `tall` for the phone film. If the camera path changes, export the label positions with `--track` and put them in `src/tracks.json`. `3d/stills.py` makes the pictures in `src/photos`.

The downloaded models and textures belong in `3d/assets`, which is not in git (91 MB).

## Credits

- Car: [Car Concept](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept) by Darmstadt Graphics Group, CC BY 4.0. Changed: new paint, raindrops, lights, and blank plates and tyres.
- Textures, street lamp, planter and skies: [Poly Haven](https://polyhaven.com), CC0. Used: `red_brick_03`, `roof_slates_02`, `asphalt_02`, `concrete_pavement_02`, `street_lamp_01`, `planter_box_01`, `modern_evening_street`, `kloofendal_overcast_puresky`.
- Lisbon trams photo: Henry Ren, Unsplash License.
