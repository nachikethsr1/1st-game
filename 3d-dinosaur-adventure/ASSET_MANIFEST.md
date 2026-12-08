# ASSET MANIFEST

**Honest summary:** no third-party model, texture, image or audio file is bundled. Every asset is generated procedurally at runtime from original code so the project is fully offline, licence-free and loads from a single HTML file. Where the brief asked for GLB/PNG/WebP/OGG files, a functional procedural equivalent is used and the missing external file is listed here as **not provided**.

| Requested asset | Status | Source / how produced | Licence | Required |
|---|---|---|---|---|
| player.glb | Not provided — replaced by `humanoidBuilder.ts` procedural rigged human | Original code | Original / project | Required (fallback active) |
| stranger.glb | Not provided — same builder, different style | Original code | Original | Required (fallback active) |
| velociraptor.glb + basecolor/normal/roughness webp | Not provided — `dinosaurSystem.ts` skinned meshes + `environmentBuilder.makeScaleSet` (albedo, normal, roughness, AO generated on canvas) | Original code | Original | Required (fallback active) |
| house_exterior / house_interior.glb | Not provided — `houseScene.ts` | Original code | Original | Required (fallback active) |
| forest / desert / dimension_environment.glb | Not provided — `forestScene.ts`, `desertScene.ts`, `dimensionScene.ts` | Original code | Original | Required (fallback active) |
| dinosaur_activator.glb | Not provided — `activatorSystem.ts` | Original code | Original | Required (fallback active) |
| dinosaur_card.png, wind_move_card.png | Not provided — drawn on canvas by `cardSystem.drawCard` (unique dinosaur vs. orange move layouts) | Original code | Original | Required (fallback active) |
| player_textures / stranger_textures.webp | Not provided — procedural fabric/skin/hair textures | Original code | Original | Optional |
| ambient_*.ogg, music_*.ogg, sound effects | Not provided — Web Audio synthesis in `audioManager.ts` | Original code | Original | Required (fallback active) |
| Voice acting | Not provided — browser `speechSynthesis` + lip-sync + subtitles | Browser built-in | n/a | Optional |

Quality note: the procedural human and dinosaurs are stylised. To upgrade, drop licensed GLBs (e.g. CC0 Quaternius / Kenney / Mixamo-licensed rigs) into `assets/`, load them with `GLTFLoader` and bind to the existing `HumanRig`/`Dino` interfaces; the animation systems are rig-driven and independent of the mesh.
