# Working on Naveta

Every change, however small, follows the **simple** flow: map first, prove with verify-naveta and `npm test`. Before starting, choose whether it also takes the **advanced** steps (`fresh-eyes` and pstack) and say which in one line, with the reason.

**Advanced when** the change is a new feature or new UI with design choices, writes to files (the save path, `server.js`, PDF saving), or spans several files. **Simple when** it is a small fix, copy, docs, styles or a test. When in doubt, simple.

The advanced steps need two things outside this repo: the skill `~/.claude/skills/fresh-eyes/` and the pstack library in `~/.claude/skill-data/pstack/`. They are a development choice; without them, always take the simple route.

| Step | Simple | Advanced (adds) |
|---|---|---|
| 0. Route | Choose simple or advanced (above). | — |
| 1. Map first | Update the feature's file in `.claude/skills/verify-naveta/features/` (or add one and list it in its `README.md`): what the user sees, how they reach it, what end state proves it. Add or extend its journey. | — |
| 2. Design (features only) | Show the user what they see, what is saved and what is out of scope; wait for OK. | `fresh-eyes plan`: one fresh-context reviewer reads the plan. |
| 3. Build | Smallest change that works. | Apply the poteto-mode principles that fit, in the main thread: no code-writing subagents, no `arena`. Bug fix: `tdd` first. Change to the save path or `server.js`: `blast-radius`, prove the one safety fact with a script. |
| 4. Prove | Run the `verify-naveta` skill (build, launch, doctor, drive every journey the change touches, stop), then `npm test`. A change is done only when both pass. | — |
| 5. Review (features only) | — | `fresh-eyes diff`: one fresh-context reviewer reads the change, before commit. |
| Now and then | — | `maintain-verification-skill` when the user asks: audit the feature map against the code. |

These skills are user-only (`disable-model-invocation`): in the advanced route, follow one by reading its `SKILL.md`, in `~/.claude/skills/fresh-eyes/` or `~/.claude/skill-data/pstack/skills/<name>/`, and read pstack's `docs/harness/claude-code.md` once first.

Generic changes land here first; `one-naveta` takes them with `git fetch upstream && git merge upstream/main`, never by copying files.
