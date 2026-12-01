# Hearthstone town return

The Hearthstone transition is shared across Herrington Hollow, Sunscorch Oasis, Bellmourn, and Tessariel's Keep. It uses the town builder selected by the character's current town, then finds a walkable, collision-free portal location with a path from the player's arrival point. A failed placement does not leave an old town portal at stale coordinates; the previous portal remains attached to its original town until a new reachable location is found. Relocation attempts are throttled.

While the character is in town, `G.hearthSuspendedWorld` holds the original dungeon object and the normal world-update path skips its simulation. The dungeon is not serialized or regenerated for the visit. Its current map, creatures, loot, portals, encounters, and progression stay on that object. Existing Infinite Endgame clock behavior is retained; Hearthstone does not create a separate timer pause rule.

Returning through the town portal validates the character and original position, prepares render resources for that exact world instance, and switches back to it. The 3D renderer cache must belong to the suspended cave, dune field, alpine field, tower, or spire instance before it is accepted. The sea renderer records its owning world. Character position, elevation, facing, and camera position are restored after the world switch. A failed restore leaves both portals and the suspended world available for another attempt.

The portal handoff is runtime-only, consistent with the existing save model: it does not add dungeon-instance serialization across a page reload or browser restart. Town-entry fields that would otherwise overwrite the selected depth or login town are rolled back if the handoff itself fails. Repeated activation while a town transition is in progress is rejected.

Transition and placement outcomes use the existing unified developer diagnostics event stream. The events include the character, dungeon instance, mode, depth, town, renderer, departure/portal coordinates, elapsed return time, and whether the same world was resumed.

## Regression checks

Run the deterministic transition and rollback checks with:

```sh
node tools/tests/hearthstone.mjs
```

Run the Edge browser integration test (real town builders, WebGL cavern scene, portal interaction, repeated transitions, JavaScript errors, transition timings, and warmed JavaScript heap soak) with:

```sh
node tools/tests/hearthstone_browser.js
```

The browser test accepts `HEARTH_ACTS=1,2,3,4` to select town cases. It uses a temporary Edge profile and local file server; it does not inspect screenshots or perform manual visual verification.
