# THE LOST DIMENSION — YOUR JOURNEY BEGINS.

A complete, original, browser-based 3D cinematic dinosaur adventure: a ~9 minute directed prologue followed by the playable mission **THE FIRST EXPEDITION**.

## Run
```bash
npm install
npm run dev      # local dev server
npm run build    # production build -> dist/index.html (single self-contained file)
```
Open the printed URL and press **BEGIN** (the click unlocks audio). Add `?quality=low|medium|high` to force a quality tier, `?touch=1` to preview mobile controls.

## Controls
| PC | Action |
|----|--------|
| W A S D | Move |
| Mouse (click to capture) | Rotate camera |
| Shift | Run |
| E | Interact (collect card) |
| F | Use activator — Wind Charge |
| Space | Jump |
| Tab | Card collection |
| Esc | Pause |

Mobile (landscape): left virtual joystick, right-side camera drag zone, contextual USE / CARD buttons, JUMP, RUN toggle, pause button.

## Structure
Source lives in `src/` using the requested module split (`game.ts`, `sceneManager.ts`, `houseScene.ts`, `forestScene.ts`, `desertScene.ts`, `dimensionScene.ts`, `cinematicDirector.ts`, `cameraController.ts`, `characterAnimator.ts`, `facialAnimator.ts`, `dinosaurSystem.ts`, `velociraptorAI.ts`, `cardSystem.ts`, `activatorSystem.ts`, `effectManager.ts`, `particleManager.ts`, `audioManager.ts`, `uiManager.ts`, …). Extra files: `humanoidBuilder.ts` (procedural rigged human), `environmentBuilder.ts` (procedural PBR textures, sky, vegetation). `src/App.tsx` is a thin React shell that mounts the game.

## Highlights
* Rigged humans (spine, shoulders, elbows, wrists, 5-finger hands, jaw, eyelids, brows, lips) with pose-blended animation, analytic leg IK (feet locked to stride distance), arm IK for object contact, look-at with head lag, breathing, blinking and **text-driven lip-sync**.
* Velociraptor: skinned meshes with a procedural PBR set (albedo, normal, roughness, AO), feathers, IK legs, tail counter-balance, behaviours (follow, sniff, curious, nuzzle, roar, Wind Charge).
* The news broadcast is a real render-to-texture feed of a 3D studio and a 3D desert scene, with live graphics.
* Fully procedural audio (music moods, ambience beds, SFX); dialogue uses the browser speech engine when available, with subtitles always shown.
* Skip button (after 4 s) cleans up camera, audio, tweens and animation state before gameplay begins.

See `ASSET_MANIFEST.md` for the honest asset situation.
