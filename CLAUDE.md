# Working on Naveta

Every change, however small:

1. **Map first.** Update the feature's file in `.claude/skills/verify-naveta/features/` (or add one and list it in its `README.md`): what the user sees, how they reach it, what end state proves it.
2. **Poteto mode.** Do the work under `/pstack:poteto-mode` (pstack and egm are turned on for this repo by onepack, in `.claude/settings.json`).
3. **Prove it.** Run the `verify-naveta` skill: build, launch, doctor, drive every journey the change touches (add or extend one for new behaviour), stop. Then `npm test`. A change is done only when both pass.

Generic changes land here first; `one-naveta` takes them from here.
