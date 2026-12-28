# Install folder

Naveta runs from whatever folder it was cloned into, also one with spaces or accents in its path (`My Drive/...`): the page loads and `npm run setup` and `npm run skill` work there.

## How to get to it (user POV)

- Clone into such a folder and run `npm run setup` or `npm start`.

## Driving it

Not driven by a journey: `control.mjs` always runs this checkout where it is. `tests/install.spec.js` copies Naveta into a folder with a space and an accent, then asks for the page and installs the skill.
