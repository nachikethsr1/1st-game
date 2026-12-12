# ACT 1 — Complete Story Modification & Cinematic Implementation (THE LOST DIMENSION)

Task specification for the Act 1 story build on the existing game `3d-dinosaur-adventure/`.
Backed up before editing via git (branch `arena/6c425358-1st-game`, PR #3, commit `0bbc8b8`).

## Protagonist
Adult male, 25–30, orphan, self-built life, runs a small company, dinosaur-obsessed since
childhood, cannot afford a lab. Story opens in his two-storey American suburban house.

## Story events (established order — do not skip or change meaning)
1. Normal life in house
2. TV news reveals mysterious desert dimensional portal
3. Metallic artificial egg discovered
4. Dinosaur card + activator discovered
5. First Velociraptor summoning (forest clearing)
6. Stranger appears, attempts to obtain the activator
7. Stranger offers a deal
8. Protagonist receives the Wind Charge move card
9. Stranger arranges portal access through a massive bidding coalition
10. Private aircraft travel to remote desert
11. Protagonist walks to the portal (physical journey, NO teleport)
12. Stranger sends him through the portal
13. Protagonist discovers the dinosaur dimension
14. First expedition begins
15. First collectible dinosaur card discovered

## Scenes
- **S1 Stranger's final deal** (forest clearing, 45–75s). Dialogue: STR: "Listen carefully. Getting
  access to that place won't be easy." / PRO: "Then how are we going to get there?" / STR: "Leave
  that to me. I have a few connections. I'll arrange everything." / PRO: "And what do you want in
  return?" / STR: "Bring me the discoveries. The dinosaur cards. Anything unusual you find. I'll
  handle the rest." / PRO: "Deal." Confident nod; stranger walks to his vehicle; engine fades.
- **S2 Portal acquisition montage** (45–75s, cinematic, not gameplay). SHOT1 stranger's premium
  vehicle → modern conference facility. SHOT2 large conference room: representatives around a big
  table, briefcase, formal clothing, documents, digital displays, large map of the remote desert
  portal site. SHOT3 financial agreement close-ups (documents, signatures, displays, reviewing).
  SHOT4 auction room: bidding displays, offers, stranger calm, other bidders withdrawing, final bid
  accepted — display shows **"FINAL BID: $100,000,000,000,000"**. SHOT5 fictional official announces
  the coalition secured access; stranger looks at the portal location; confirmation; brief smile →
  CUT TO BLACK → **"ACCESS GRANTED"**. Short shots, varied angles, smooth transitions. Music builds
  to the announcement; conference ambience, paper, notification beeps, deep impact on the final bid.
- **S3 Private aircraft journey** (45–60s). Premium cabin (leather seats, windows, interior
  lighting, small table, daylight); protagonist at a window; raptor must NOT appear. Exterior
  flythrough, wide interior, medium seated, face close-up looking out, window POV clouds, aerial
  remote desert, exterior beginning descent. Line: "Can't believe I'm actually going there."
  Engine hum + cabin ventilation + soft adventurous/mysterious travel music.
- **S4 Desert arrival** (30–45s). Vast isolated desert (sand/rock, distant mountains, secured
  landing area, research/security buildings, expedition vehicles, the enormous dimensional gateway —
  reuse the existing portal design). Aircraft approach → landing gear/runway → touchdown → stops →
  exterior in desert. Engines, desert wind, landing SFX, distant machinery, subtle score.
- **S5 Walk to the portal** (60–90s). Aircraft door opens, protagonist steps out, cinematic follow
  camera; stranger waits near expedition vehicles; NO teleport. Env: desert wind, sand particles,
  large portal (impressive but not screen-dominating), security barriers, scientific equipment,
  vehicles, personnel, large cables/machinery to the portal. Dialogue: STR: "Welcome. We've been
  expecting you." / PRO: "So that's the gateway?" / STR: "That's it. Everything you've heard about
  this place is about to become real." / PRO: "What exactly am I looking for?" / STR: "Discoveries.
  Dinosaur cards. Anything that could help us understand this world." / PRO: "And how do I return?"
  / STR: "The equipment will guide you. Don't wander too far until you understand how it works."
  Stranger gestures toward the portal. Wide establishing, OTS protagonist→portal, stranger CU,
  protagonist CU, low-angle portal, follow camera. Strong wind, deep portal energy hum, electrical
  sounds, machinery, low orchestral build.
- **S6 Entering the dimension** (30–45s). Stranger activates the gateway; portal brightens (energy
  rings, electrical particles, air distortion, light on protagonist); final warning — STR: "Whatever
  happens in there, remember why you came." / PRO: "I know." → steps forward. Front shot, hand
  close-up approaching the portal, side shot stepping forward, portal POV, white/energy transition,
  full-screen transition. Smooth and cinematic, NO excessive shaking/flashing.
- **S7 First view of the Lost Dimension** (20–30s cinematic before control; must feel special).
  Protagonist emerges; camera slowly moves behind him; enormous prehistoric valley (mountains,
  dense forests, rivers, waterfalls, rocks/cliffs, flying creatures if supported, dino herds in the
  distance, atmospheric fog, sunlight, moving vegetation, particles). Distant dinosaurs at varied
  depths — NO giant aggressive dino in front. "This... is incredible." / "An entire world. Filled
  with dinosaurs." Birds/insects/wind/river/waterfall/distant calls; music mystery → wonder; then
  return control.
- **S8 Collection equipment intro** (30–60s). Reuse existing activator/card tech (no new machine).
  Stranger via comms: "Your collection equipment is ready." / PRO: "What does it do?" / STR: "It
  records and stores the dinosaur signatures associated with the cards. Follow its instructions when
  you discover something." / PRO: "And when I find something?" / STR: "Your discoveries will be
  recorded and made available to our research team." Protagonist examines the device on camera;
  collection process consistent with existing card mechanics.
- **S9 First expedition gameplay** (5–10 min) = existing mission (keep): walk valley, explore,
  observe distant dinos, footprints/sounds/environmental clues, encounter wild dino, discover first
  collectible card (visible, accessible, subtle golden glow + floating particles, NOT buried; on
  approach: prompt + discovery sound + collect animation + inventory + objective update). Gradual
  introduction, not too many dinosaurs at once.

## Cinematic camera rules
Use the existing camera system; smooth transitions/easing, NO snapping; faces visible during
dialogue (medium, close-ups, OTS, wide establishing, reaction); card/activator/hands clearly
framed; camera collision; smooth return to gameplay camera; no clipping through walls/aircraft/
characters. Every cinematic must manage AND restore: movement, camera, mouse, mobile touch, UI,
audio, objectives, character+dino animations; no leftover input restrictions. Skip supported per
the existing skip system; skipping must NEVER break story flags, objectives or gameplay state; the
game must restart without getting stuck.

## Secret backstory — NOT to be revealed in Act 1
The stranger is not a trillionaire; he personally raised ~$3 trillion; he collaborates with
powerful organisations and government representatives (US and Israeli governments in the fictional
setting); the coalition bids ~$100 trillion; other bidders withdraw; the coalition secures portal
access; his partners have their own ambitions and a faction will later attempt full control of the
dimension; the stranger will later return to the player's base injured and reveal the truth. Do NOT
reveal the conspiracy, future betrayal, or his future injuries; do not make the protagonist aware.
During the montage show only that he successfully arranged access. The player should believe he is
a powerful businessman who arranged an expedition. Do not suggest he personally owns the money.
Use fictional representatives only — no real-world government officials or political personalities.

## Audio rules
Not one music track for every scene; distinct environments (house / forest / bidding montage /
aircraft / desert / portal / dinosaur dimension); fade music between scenes; no abrupt cutoffs;
dialogue audible; spatial audio where supported; reuse existing sound assets; no copyrighted movie
soundtracks; no overlapping music tracks.

## Visual identity & constraints
Preserve the existing cinematic/realistic/slightly-vintage visual identity exactly. Existing game,
not a new project — reuse existing systems (story, cinematic, camera, audio, interaction, mission,
summoning). Do not rebuild the renderer or replace the game. Preserve models/materials/textures/
lighting/environments/graphics settings/animations exactly. Do not replace protagonist,
Velociraptor, stranger or Triceratops models. Do not remove features. No unnecessary new systems,
no duplicate event listeners/animation loops/audio managers. Preserve PC + mobile compatibility.
Smallest safe modifications necessary. No Act 2 missions, no random new dinosaurs, no changes to
the established story. Avoid: broken imports, duplicate loops/listeners, null refs, wrong
transforms, invisible UI, unresponsive buttons, broken touch input, floating dinos, distorted
skeletons, memory leaks, console errors. Deliver rendered screenshots of the new content.

## Accepted implementation map (completed)
| Event | Scene | Implementation |
|---|---|---|
| 1–5 | S1–S8 (existing scenes 1–8) | house, TV news, egg, card/activator, summoning — unchanged |
| 6–8 | existing scene 7–8 | steal attempt, deal, Wind Charge card — unchanged |
| 9 | S2 | new `sceneBidding` montage (plaza, conference, auction) |
| 10 | S3 | new `sceneFlight` (cabin + jet exterior + aerial desert) |
| 11 | S4–S5 | new `sceneArrival` + `scenePortalWalk` on extended DesertWorld |
| 12 | S6 | new `scenePortalEntry` (activation, warning, entry, title card) |
| 13 | S7 | new `sceneReveal` on DimensionWorld before gameplay |
| 14–15 | S8 + gameplay | new `sceneEquipment` + existing mission system |
