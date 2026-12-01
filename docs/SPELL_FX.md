# The spell effects pass

Sixty new particle effects for heroes and monsters: lightning, explosions, fire, lasers, arcane and void, frost, holy,
blood and poison, and the monsters' telegraphs and auras. Five new skills were made to show them off. Spells now leave
from the weapon in the hero's hand, not from the middle of his body.

The user asked for this on November 28, 2026. The brief:
- research particle effects in Diablo-style action RPGs;
- come back with 60 new ideas for characters and enemies: new, awe-inspiring, cinematic ways to draw lightning,
  explosions, fire, laser beams and arcane spells, on top of what the game already had;
- create new abilities where an effect suits one;
- review the work with two critics, a 30-year veteran of 3D modelling, textures and game design, and a young hit-game
  designer, and keep iterating until they approve;
- make spell effects come out of the tops of wands and staffs, or the weapon's blade, not the chest;
- show lots of screenshots, then PR and merge.

## Contents

1. [What the research said](#1-what-the-research-said)
2. [How it is built](#2-how-it-is-built)
3. [Spells leave from the weapon](#3-spells-leave-from-the-weapon)
4. [The 60 effects](#4-the-60-effects)
5. [The new abilities](#5-the-new-abilities)
6. [Settings, performance, accessibility](#6-settings-performance-accessibility)
7. [Tests and screenshots](#7-tests-and-screenshots)
8. [Adding an effect](#8-adding-an-effect)
9. [The critics](#9-the-critics)

## 1. What the research said

Two research passes covered:
- Diablo II, III and IV, Path of Exile 1 and 2, Last Epoch, Grim Dawn, Torchlight, Lost Ark, Hades and Vampire Survivors;
- the craft literature: Riot's VFX style guide, the GDC VFX bootcamp (Keyser/Chamberlain), Julian Love's "The VFX of
  Diablo", Eiserloh's "Juicing your cameras", Vlambeer's "Art of screenshake", Sakurai's hit-stop column,
  realtimevfx.com breakdowns, and Gilland's "Elemental Magic".

The rules every effect here follows:
- **Gameplay first.** Visual impact matches gameplay impact. An area effect's footprint is its hitbox. Effects near
  the player stay simple.
- **Three beats.** Anticipation, impact, dissipation, timed non-linearly: fast in, a short peak, a long soft tail.
  Lifetimes and sizes are randomised so nothing dies in sync. Effects fade in and out, never pop.
- **Value before colour.** The brightest, sharpest pixels sit at the focal point (the impact, or the leading edge).
  Hot cores are near-white and cool toward the element's deep colour as they fade.
  - An additive body uses a deeper colour than its glow (`deep()`), or a light colour washes out to white on the
    bright floors.
  - A dark underlay in normal blend sits under the glow; a glow reads brighter against a darker neighbour.
- **Explosion order.**
  - A flash for 1-3 frames at 2-3x the fireball's size.
  - The fireball, for 0.3-0.6 s.
  - The shock ring, about 0.1 s after the flash.
  - Sparks: short-lived, pulled down by gravity, stretched along their velocity.
  - Smoke arrives late, outlives everything and never outruns the ring.
  - It leaves a mark: a scorch, a crack or a crust.
- **Lightning on ones.** The bolt is redrawn with varied holds (2, then 1, then 3 frames). Branches fade before the
  trunk, and the trunk erodes into motes. It lights the world, brightly and briefly. One canonical bolt shape is reused
  everywhere.
- **Fire licks and rolls.** Pointed tips, round bellies. Colour over life runs white, yellow, orange, red, then smoke.
  Embers flicker on a curl-noise flow.
- **Void is dark.** Non-additive shapes with one bright rim accent. Poison pools get a bright rim and a slow pulse so
  they never read as invisible. Enemy hazards get a hostile rim, and the telegraph fills exactly at the damage moment.
- **Permanence and restraint.** Marks linger. Full-screen flashes stay small and honour "Reduce flashing effects".

## 2. How it is built

The work is plain Canvas 2D, like the rest of the game: no shaders and no build step.

- **`src/gfx/fxkit.js`, the toolkit.**
  - Colour-keyed raster sprites: hot cores, soft rings, anamorphic streaks, star flares, four lumpy puff textures and
    three flame-tongue shapes.
  - Lightning paths: `jagPts` (midpoint displacement) and `forkBolt` (a trunk with branches and twigs), drawn by
    `drawBolt` in halo, body and core passes.
  - `Ribbon` trails, value noise and curl noise, and stroke runes (`runePath`).
  - The screen-space distortion pass:
    - `refractRing`, a shockwave bending the scene;
    - `lens`, gravitational lensing;
    - `shimmer`, heat haze.

    It copies what is already drawn, GPU to GPU into a scratch canvas with no pixel read-back, then draws it back
    scaled or sliced inside a clip. It is budgeted per frame.
  - `castFlare`, a muzzle flash where a spell leaves the weapon.
  - `addFx`. An effect with a `drawCore` gets that core drawn again on the **emissive** layer, which comes after the
    dungeon's darkness pass, so white-hot cores glow through the dark.
- **New particle types** in `vfx.js`, drawn by `drawFxParticle`:
  - `spark`: a velocity-stretched streak, white while fast;
  - `puff`: textured, with a colour ramp over its life;
  - `ember`: a flickering glow;
  - `flake`: snow, ash or feathers fluttering;
  - `tongue`: a flame tongue;
  - `pop`: a ring opening on the floor.

  Any particle may also carry an `upd(p, dt)` to steer itself, for curl drift, attraction or orbits.
- **`src/gfx/spellfx.js`, the registry and hook dispatch.** Its header lists every hook.
  - `FX`: the showcase entries.
  - `SKILL`: handlers keyed by skill name, or `class:Skill Name` where names are shared.
  - `SHAPES`: projectile looks by fx name.
  - `HOOKS`: generic effects keyed by element or fx, for blasts, hits, chains, deaths, statuses, zones, telegraphs,
    elites and monster moves.
- **Where the game calls in:**
  - `skillrun.castSkill`: a cast, wall, blink, strike or curse;
  - `hazards.js`: projectiles, delayed blasts, zones, walls, novas, beams, rains, fissures and auras;
  - `shapes.explosionFx`, `drawShape` and `trail`;
  - `combat.hit`, `chainHit` and `kill`;
  - `creature.tickStatus`;
  - `monster.js`: elites, wind-ups, blinks, phases, sweeps, boss beams, summons and rune circles.
- **The effects themselves** live in five themed files, loaded by `spellfx_all.js` from `main.js`:
  - `spellfx_storm.js`: lightning and holy;
  - `spellfx_fire.js`: explosions and fire;
  - `spellfx_beam.js`: beams, frost, blood and poison;
  - `spellfx_arcane.js`: arcane, void and shadow;
  - `spellfx_foe.js`: the monsters.

## 3. Spells leave from the weapon

`castOrigin(p, ang)` in `src/gfx/heldart.js` gives the point a hero's spell leaves from. The weapon is drawn each
frame, and its baked design records its effect points. The origin is:
- the **tip** of a staff, wand, crook or scythe, a gun's muzzle, or a crossbow's front;
- the **head** of a sword, axe, mace, spear, bow or lute, where its glow sits;
- the **fist** when nothing is held (the Monk), or for the Death Knight's flying sword.

The point is kept as an offset from the hero's feet in unflipped art, so a cast that turns the hero the same frame
still starts on the correct side.

What starts there:
- projectiles: they ease from the weapon's height down to their flight height in the first instants;
- channelled and instant beams;
- chain lightning;
- the new skills;
- a small muzzle flash (`castFlare`).

Monsters keep their old origins. Turrets and dragons have their own muzzles.

## 4. The 60 effects

The table is generated from the registry (`FX` in the five files): id, name, what it is, and where it plays.

<!-- FX-TABLE -->
| # | id | Effect | How it is built | Where it plays |
|---|---|---|---|---|
| 1 | `arccrawl` | **Electrified Bodies** (lightning) | One small, crisp arc crawls over a body for 0.5 s after a lightning hit, re-jagged every 2-3 frames at a new spot on its silhouette, a spark falling now and then. | Every lightning hit by the hero or his pets. |
| 2 | `braidbeam` | **Braided Arc Beam** (lightning) | A channelled lightning beam as three coloured bolts (cyan, blue, violet) braiding round its line on noisy turns, tapering to both ends over dark hairlines (crisp over the Lancer's lance), coloured pulses riding the strands, a small star capping the far end and nothing at the hand; arcs leap off it to the floor. | Storm Lance (Lancer). |
| 3 | `forkbolt` | **Forked Chain Lightning** (lightning) | The canonical bolt: a trunk with peeling branches re-jagged on a 2-1-3 frame hold; branches fade before the trunk, which erodes into motes. Dark underlay, emissive white core, contact sparks and scorch; chain hops 60 ms apart. | Every lightning and holy chain (Chain Lightning, Constellation Shot, Radiant Cascade, Storm Wolves, Thundering rings), Lightning Bolt. |
| 4 | `lattice` | **Storm Lattice** (lightning) | NEW ABILITY. A web of blue lightning snaps in link by link between the foes in reach (at most three links a node, and the staff), each link thinning to nothing at its nodes (no white knots over bodies) with a pale core only mid-span; it crackles for 1.5 s, pulses running along it, a small cold glow and a tight crackle at each node, shocked every 0.3 s. | Storm Lattice (Totem Master, replaces his Chain Lightning). |
| 5 | `lichtenberg` | **Thunderroot (Lichtenberg Figure)** (lightning) | NEW ABILITY. One thin arc drops from the staff to the floor (the only vertical part), then a discharge tree crawls ALONG the floor from his feet: a trunk down the aim shedding side branches aimed ever further out (a widening fan) and twigs, a thin near-white head in a blue halo cooling cyan -> violet -> a steel thread, a dark burn left under it; foes it reaches are struck (the crawling arc runs up their bodies). | Thunderroot (Totem Master, replaces his Lightning Bolt). |
| 6 | `plasma` | **Plasma Ball Lightning** (lightning) | A churning plasma ball: tapered arcs on noisy turns inside a deep blue breathing body, white only in a pinpoint heart; every 0.2 s it zaps up to three foes within 1.8 tiles for two frames, or the floor when none is near. | Ball Lightning (Wizard). |
| 7 | `sparkshower` | **Welding Spark Shower** (lightning) | Lightning blasts pop (two frames of white, a blue star) and throw sparks on gravity arcs that bounce twice: the bright head leads where the spark is, a short tail behind it thins and cools blue -> deep blue and fades; a crackling edge runs out to the blast radius, clipped to the floor. | Every lightning explosion (Lightning Kick, Storm Dive, shocking procs, monsters). |
| 8 | `staticdome` | **Static Field Dome** (lightning) | A low hemisphere of tight crackle, no shell and no fog: its rim follows the room (it stops short of any wall standing in front of the floor) and its crown is capped low, so arcs never cross a wall; jagged arcs jump from a crackling floor rim up to the crown, re-struck on frame holds, where a small star flares. | Static Field (Wizard). |
| 9 | `stepleader` | **Step-Leader Sky Strike** (lightning) | Faint leaders feel their way down out of the sky; the return stroke answers with a blinding forked trunk, a white flash disc on the floor, a shock ring a beat later, sparks, smoke and a scorch. | Wrath of the Sky (Wizard), Fist of the Heavens (Paladin, in gold), Thunderhead. |
| 10 | `thunderhead` | **Thunderhead** (lightning) | NEW ABILITY. A cool slate cumulus masses 150 px up (above the life bars): a flat belly of wide billows under a dome of varied ones, sky-lit tops, self-shadowed undersides; three sheet-lightning flashes light regions of it from inside (an intra-cloud bolt, the floor lit below) while drizzle falls and its shadow and a ring of the radius fill toward the strike. The bolt leaves the belly, the underside blazes, the cloud breaks up; Lichtenberg spread, refracting crackle ring, sparks, smoke, a beat of hit-stop. | Thunderhead (Totem Master, replaces his Earthquake). |
| 11 | `warpstreak` | **Lightning Warp** (lightning) | The caster squashes into a column of light, a bolt joins both spots for three frames, the arrival bursts in sparks and a ring. | Teleport (Wizard), Tempest Dash (Boomerang Knight). |
| 12 | `firework` | **Peony Fireworks** (explosion) | A lift trail, then shells bursting at z 95+: radial streaks from the heart for a quarter second, then star heads with drooping tails on drag and gravity, white -> colour -> dim, crackling out; glitter drifting down. | Pyrotechnics, Firework Finale, every firework blast. |
| 13 | `groundslam` | **Ground Slam** (explosion) | A dent of broken floor slabs tipped towards and away from the light, angular cracks of straight zig-zag legs with branches forking off the joints (tapered dark seams, a lit near lip), angular rock chunks in the floor's own grey-brown with a dark side and their own shadows, low dust; clipped to the floor. | Ground Stomp, Primal Stomp, War Cry, Tiger Roar (sized to their radius and timing); monsters' slams and quakes (phys eruptions). |
| 14 | `implode` | **Implode to Nova** (explosion) | Motes spiral in on staggered, tapered comet paths onto a gathering core (a lensing dark heart for the void, a swelling ember for the sun) circled by a tilted accretion arc, then a pop grown from nothing, a star, a ring and sparks. | Supernova Barrage (sun palette), Black Hole Arrow (void palette, as its pull ends). |
| 15 | `layered` | **Layered Fire Explosion** (explosion) | A 2-3 frame flash at 1.3x radius (one per 150 ms), then the hero beat: a fireball of lumps, an additive yellow-white heart wrapped in a normal-blend soot rim that swallows it as it climbs and cools, over a feathered dark underlay; a shock ring inside the radius, sparks, charred debris with shadows, grey smoke lingering 1.5-2.5 s, a scorch with cooling cinders. | Every fire explosion: Combustion, Fireball and rocket impacts, grenades, mines, Explosive Trap, monsters' fire blasts. |
| 16 | `meteor` | **Meteor and Cooling Crust** (explosion) | An incandescent rock with an ionised streak and smoke contrail falls steeply while its shadow grows inside a thin gold-white target rim with ticks closing in (no fill: the hero's); the impact's fireball, molten droplets landing as glowing spots, angular rocks, a refracting shockwave and dark basalt plates parted by tapered 2-5 px seams that glow orange and cool to black. | Meteor, Meteor Impact, Cataclysmic Dragon Slam; Armageddon, Cataclysm of Flame, Judgment of the Dragon King (rain); monsters' meteors (lighter). |
| 17 | `mushroom` | **Mushroom Cloud** (explosion) | A fireball at the foot, a narrow stem of dark smoke flaring at its foot, a cap over twice its width whose puffs circulate round a vortex ring: dark on top, its overhang shadowing the stem, the roll's underside and rim burning #ff8a30 for ~1.5 s (one additive pass, no tan wash), greying into smoke; a light at the cap, a dust skirt, heat shimmer, hit-stop. | Tactical Nuke, The Grand Finale, Primordial Singularity (in acid green). |
| 18 | `shockwave` | **Refraction Shockwave** (explosion) | No disc: a crisp bright leading edge (thick near, thin far) over a dark hairline, a narrow dark rarefied band just behind it with the floor in it pushed outward 6-10 px (real refraction), dust kicked up only at the foot of the edge; on the ground layer, clipped to the floor. | Big blasts only: meteors, the nuke, fire blasts of radius 2+, Supernova Barrage, Black Hole Arrow, Thunderhead. |
| 19 | `breath` | **Rolling Dragon Breath** (fire) | Turbulent puffs from a small white-hot mouth: light yellow only in the first fifth, cooling orange -> red at low additive alpha (no white stacking), a normal-blend smoke stream rolling off the back half and past the end, embers, heat shimmer over the cone. | Fire Breath, Dragon Breath, Breath of the Wyrm, Flame Wave (the hero's own mouth/weapon as the root). |
| 20 | `burning` | **Burning Bodies** (fire) | Flame tongues lick up a burning body from foot to shoulder, sized to its height, with a thin smoke above. | Every creature with the Burn status (fire skills, monsters' fire). |
| 21 | `embers` | **Ember Drift** (fire) | Embers flicker on a sine and ride a curl-noise flow (swirling without clumping), rising and cooling yellow to orange to red. | After every big fire blast, over burning ground, off breath and the serpent. |
| 22 | `firenado` | **Fire Tornado** (fire) | A funnel: a ~12 px white-yellow foot widening ~3.5x to the top as a dark silhouette with fire glowing through its lower half; three flame ribbons spiral round it (the far side dim behind the column, the near side bright over it, thick facing us), flame tongues riding them, a dark smoke crown rolling over the rim, stones and dust whirling at its foot; it sways and leans from its travel. | Dragon Tempest (Monk and Dragon Knight). |
| 23 | `flamering` | **Ring of Fire Nova** (fire) | A ring of fat flame tongues riding the nova's own front at its speed (a tall front row, a low red row trailing it), a thin band of char and embers just behind; no plate, no flash; on the ground layer, tongues only on floor tiles and the band clipped to the floor. | Flame Nova, Solar Flare, Bloodfire Nova (blood-red flames). |
| 24 | `inferno` | **Napalm Firestorm** (fire) | The hero's fire ground: charred blotches with embers breathing in them, standing flame patches, a burning edge of small tongues taking turns (no fill, no bright rim), dark smoke, heat shimmer. A monster's fire pool (left) adds the hostile outline: 3 px HOSTILE, a dark hairline, sparks crawling round it. | Napalm Zone, every fire zone of radius 1+ (meteor burns, morph trails); monsters' fire pools (hostile outline). |
| 25 | `magma` | **Molten Splash** (fire) | One mass of lava: the crust shells of every lump drawn first (a lumpy dark silhouette), then a continuous molten tube yellow at the root cooling up the jet, crust floes riding it, a ragged crown of lumps splashing off the top and a round splash of lumps at its foot; droplets land as glowing spots, a basalt crust with glowing seams. | Magma Geyser, Volcano, Lava Burst impacts, Molten Fissure, every fire eruption. |
| 26 | `serpent` | **Wyrmflame Serpent** (fire) | NEW ABILITY. A fire serpent weaving a wide S (34 px either side on screen, ~1.5-2 tiles crest to crest), its body on the head's own path: a thick tapered tube on a heat ramp (yellow at the neck, red, smoke at the tail), a dark dorsal ridge whose every plate streams a 12-24 px flame tongue back (~0.25 s licks), a horned dragon head in profile larger than the body with open fanged jaws and fire in its throat; a wake of scorch and low flame patches. | Wyrmflame Serpent (Dragon Knight, replaces the second breath, Inferno Breath). |
| 27 | `tongues` | **Fire Wall of Tongues** (fire) | The wall grows from its middle out, tallest in the middle; each segment burns three out-of-phase flame tongues over char and ash, with sparks, a smoke column and heat shimmer. | Fire Wall (and, lighter, any other wall of fire). |
| 28 | `disintegrate` | **Layered Laser** (beam) | Dark underlay, wide soft glow, deep body with energy dashes scrolling out along it, a width pulse, a white core; a flare at the staff tip and a churning impact (the brightest point) spraying sparks, motes peeling off its sides. | Disintegrate Beam, Inferno Beam (fire), Prismatic Lance (hue-shifting), Lunar Flare, Annihilator Beam. |
| 29 | `frostray` | **Freezing Breath** (beam) | A cone of cold air (pale body, deep cyan heart, billowing edge), wind lines racing out of the weapon, mist in a cyan ramp rolling out and settling low, six-spoked rime crystals forming in the air and glinting, frost spreading on the floor; white only at the mouth. | Sindragosa's Fury (Death Knight). |
| 30 | `orbital` | **Orbital Strike** (beam) | The beam becomes a thin targeting laser; a column of light falls from the top of the screen onto its end, follows the aim, scorches a trail of glowing embers, flares, and kicks up debris and smoke. | Orbital Death Laser (Gunner). |
| 31 | `railgun` | **Rail Shot** (beam) | A white-hot line tapering from the muzzle, wound with a double helix whose phase and reach wander on noise (the near half of each turn bright, the far half dim), a flash cone and rings standing across the barrel, a punch-through flare; it leaves an ionised trail that breaks into motes. | Rail Shot (Gunner); any instant laser beam. |
| 32 | `refractor` | **Prismatic Refractor** (beam) | NEW ABILITY. A spinning faceted crystal (a hexagonal bipyramid lit from the upper left, dark-outlined, gem glints orbiting); on its first foe its light splits into seven gem-toned rays (ruby to amethyst) of differing reach, each widening as it disperses and a hit, with a chromatic flare at the split. | Prismatic Refractor (Wizard, replaces Chromatic Orb). |
| 33 | `siphon` | **Life Siphon** (beam) | Two dark-red strands wandering on noise from the victim to the caster, thick at the victim and thinning to the hand over a dark underline, glossy blood drops running along them, a pulse at the caster as each arrives. | Blood Drain (Necromancer). |
| 34 | `sunray` | **Judgment Ray** (beam) | A wide soft god-ray widening from the weapon, its edges shimmering on noise, bands of light running down it, dust motes and feathers drifting in it, a radiant burst where it lands. | Judgment Beam, Pillar of Nirvana, Lance of Light, Final Lance. |
| 35 | `chromawave` | **Chromatic Nova** (arcane) | A wave of glass running out to the hitbox radius, clipped to the room: a band of 40 facets, each split along a lit ridge into a spectral-hued face and a pale one, bending the floor under it (refraction), magenta fringe outside and cyan inside, a crest glinting unevenly with spectral stars; big two-faced glass shards (a hue on one face, white edge highlights) flung out on arcs, shivering into chips where they land or strike a wall. | Chromatic Wave (nova), Prismatic Cataclysm (each falling prism's impact). |
| 36 | `dissolve` | **Dither Dissolve** (arcane) | A foe slain by arcane flashes once, then is eaten from the head down through a band of 16 Bayer dither levels (3 px cells, pixel-art crisp) under a scanning line of light: the cells on the eroding edge glow white-hot then magenta, and the lost cells stream upwards in rows (the longer gone, the higher, further aside, sparser and fainter), lit white -> magenta -> violet -> cyan, with square chips torn off the front; fire kills sometimes char and crumble the same way into black ash with an ember edge. | Hero kills with arcane damage (Disintegrate, Annihilator Beam, arcane spells); 30% of fire kills crumble to ash. No gore, no corpse. |
| 37 | `glyph` | **Inscribed Glyph Circle** (arcane) | Rings drawn on by a 0->360 sweep, a polygram stroked edge by edge, runes popping in round the band, and in the middle the curse's own sigil in its own colour (arrows in for Amplify Damage, chevrons for Decrepify, a skull for Doom...); a dark hairline under every bright stroke, a flare with rising motes, then the ring holds and fades. | The sigil curses (Amplify Damage, Decrepify, Life Tap, Conviction, Inquisition, Hex, Withering/Blood/Blood Moon Hex, Mass Hysteria, Puppeteer, Marked for Death, Doom); cultists' rune blasts in the hostile palette. |
| 38 | `hexshield` | **Hex Shield** (arcane) | A dome on the floor round him: a veil, a rim far brighter than the middle (fresnel), hex cells foreshortened by the sphere and shown only towards the rim, flaring (and filling) where a blow lands with a ripple running over the shell; skins per skill: teal ink (Anti-Magic Shell), runes (Runic Shield), magenta/cyan (Prismatic Ward), ice facets and icicles (Ice Armor), wyrm scales and flames (Wyrmfire Barrier), gold rays (Spirit Shield), gusts (Gale Barrier). | Shield buffs: Anti-Magic Shell, Runic Shield, Spirit Shield, Prismatic Ward, Ice Armor, Wyrmfire Barrier, Gale Barrier. |
| 39 | `orbitrunes` | **Orbiting Runes** (arcane) | Each empowerment its own runes (staves, branches, arcs and dots stroked with a dark hairline, a deep stroke, the colour and a white-hot spine: no plates, no letters), colour and orbit, the far half behind the body: Archon Form magenta geometry on three crossing atom orbits; Soul Drum amber spirit signs kicked out on a drum beat with a ripple at the feet; Witching Hour slow lilac moons bobbing over the head in a pool of moonlight; Dark Pact crimson alchemical seals on two counter-turning bands over a blood stain; Unholy Command a green crown of grave runes over a rising mist. | Arcane and shadow empowerments: Archon Form, Soul Drum, Witching Hour, Dark Pact, Unholy Command. |
| 40 | `blizzard` | **Wind-driven Blizzard** (frost) | Short wind-driven streaks, dense flakes of every size wobbling and eddying on curl noise, ice shards falling with a cyan trail and bursting into a ring, a puff, chips and a glint, a haze of blown snow inside the zone, rime crystals growing in from its edge. | Blizzard (Wizard). |
| 41 | `frostburst` | **Frost Burst** (frost) | A cold explosion: a short star flash, glassy ice splinters flung out glinting, a crystalline ring of frost, ferns crazing the floor, frost vapour that lingers and rises. | Every cold explosion (Frozen Orb, cold traps, Glacial Frost morphs, monsters' cold blasts). |
| 42 | `frostfern` | **Frost Ferns** (frost) | Dendritic ice: six feathered dendrites, each a gently curving spine tapering 3 px to 1 px with short barbs either side (shorter toward the tip) over a dark underline, fading with the radius; grown out over the nova's time at alpha 0.6, down to 0.35 by 0.3 s, gone by ~1 s; a crystalline ring on the front, broken at walls. | Frost Nova, Absolute Zero, Howling Blast; Remorseless Winter (small ferns crazing the floor round the knight); every frost burst. |
| 43 | `shatter` | **Freeze Shatter** (frost) | A frozen foe killed bursts into angular glassy splinters (pale body, shadowed facet, white lit edge, dark outline) tumbling on parabolas with ground shadows, glinting as a face turns to the light, bouncing off walls and skidding to rest; a star flash, a snow puff and frost on the floor; no blood and no corpse. | Every kill of a frozen foe; 25% of the hero's cold kills. |
| 44 | `crossflare` | **Holy Cross Flare** (holy) | A cruciform impact: a deep gold band with a bright gold line in it, level and (shorter) upright, gold diagonal spikes, white only in a pinpoint for a few frames; holy hits flare with it, and Fist of the Heavens throws them out across the floor. | Every holy hit by the hero (rate-limited), Fist of the Heavens. |
| 45 | `feathers` | **Falling Feathers** (holy) | Painted feathers, not confetti: a curved quill, soft vanes of fine barbs fading to their edges, a split in the vane, down at the base; they fall like feathers (rocking side to side with the tilt following the swing, rolling round the shaft, the underside dimmer), a soft gold glow and a small floor shadow each, and settle. Wings of Judgment drops great feathers quill-first with streaks of light. | Guardian Angel, Seraph Wings, Wings of Judgment (Paladin). |
| 46 | `godrays` | **God Rays** (holy) | Narrow, quiet shafts of light slant down onto holy ground (alpha <= 0.33, none on walls), dust motes drifting in them; the zone is carried by its rim (a gold line on a dark groove, a fine engraved ring turning inside), the floor inside only faintly warmed, all clipped to the room. | Consecration, Sanctuary, Lightwell (Paladin), Inner Peace (Monk). |
| 47 | `bloodorbit` | **Blood Orbs** (blood) | Two rings of glossy blood drops (teardrops stretched along their path, one specular dot, tapered curving tails) gather and turn against each other, then lash out to the nova's edge (never past a wall) and burst into spatter and rings. | Blood Nova, Exsanguinate, Blood Boil, Bloodletting Nova, Crimson Tempest. |
| 48 | `bubbles` | **Bubbling Toxic Pool** (poison) | A dark pool with a slow sheen, bubbles swelling and popping into rings and droplets, low wisps curling on curl noise. The hero's pools have a soft organic edge and a meniscus of light on the near side; monsters' pools wear the hostile rim (3 px red-orange over a dark hairline, sparks crawling round it). | Plague Cloud (both), Witchlight Zone, Pestilence Aura, Primordial Soup (blue acid); monsters' poison pools. |
| 49 | `contagion` | **Contagion Tendrils** (poison) | Green tendrils wriggle out on noise from the cursed point to every foe the curse took, tapering 4 px to 1 px over a dark underline with a pale core, a puff of plague and a ring on each host; the curse's reach a blotchy edge, thick and thin by turns. | Infest (Carrion Witch). |
| 50 | `miasma` | **Curl-noise Miasma** (poison) | A rolling cloud of plague smoke: big lit puffs racing out to the nova's edge (never past a wall), slowing and turning as they roll on curl noise, a dark underbelly, the middle filling in, toxic glints, a shadow on the floor and a low haze lingering after. | Poison Nova, Pestilence, Pandemic. |
| 51 | `enchant` | **Elite Enchantments** (enemy) | Each elite affix has its own shape round the feet, the far half under the body and the near half over it: Fire Enchanted a crown of flame licks, Cold Aura a turning frost star with ice crystals, Lightning Enchanted arcs crackling round a blue ring, Vampiric blood drops circling its chest, Teleporting an unstable magenta rune ring, Thorns dark spikes bristling; plus their particles and light. | Champions and uniques with the fiery, frozen, shocking, vampiric, teleport and thorns affixes. |
| 52 | `eyelaser` | **Charged Eye Laser** (enemy) | The hostile language: through the wind-up the eye charges and the floor is marked (a sweep's fan with its arc and chevrons, a boss beam's strip filling to the damage moment); then a hollow beam (serrated red-orange edges round a dark heart over a dark hairline) sweeps, burning the floor it crosses. A boss's beam is one huge blast with a refracting shock where it lands (never on the hero). | Monsters' sweep move (eyes), boss_beam pattern. |
| 53 | `summongate` | **Summoning Gate** (enemy) | Each summoned monster arrives through a hostile glyph ring (dark hairline under every stroke) licked with flames, under a column of light, fading in out of dark smoke over half a second. | Boss summons (and Velscour's). |
| 54 | `telegraph` | **Hostile Telegraph** (enemy) | Monsters' blasts mark the floor in the one hostile red-orange only foes use (fxkit HOSTILE, a HOSTILE_DARK hairline round it): a dark wash, a bright outline with sparks crawling round it, a fill that reaches the edge exactly when the blow lands, a hot snap; cultist runes inscribe a hostile glyph, meteors fall into theirs. | Every monster Delayed blast: rune casters, meteor and rain moves, bosses' meteors, raid wards. |
| 55 | `windup` | **Boss Wind-up** (enemy) | A boss gathers itself before a great blow: embers in its element stream in from the edge of the blow's reach, a hostile ring with a dark hairline marks that reach on the floor (slam ~3.2 x scale/1.6 tiles, nova its ring, else ~2), a second ring closes in onto it as the blow nears, then the reach lights up and snaps at the release. | Bosses and raid bosses' wind-ups of 0.4 s or more (slams, meteors, novas, beams, summons...). |
| 56 | `inkwave` | **Ink Wave** (shadow) | A negative nova: a turbulent front band (~0.3 R deep) of black ink puffs (normal blend) rolls out to the curse radius under a thin broken rim of cold teal light, ink lifting off it as it passes; the band lifts and thins away. | Terror, Doom (with its skull glyph), Eclipse of Wings (with black feathers). |
| 57 | `lens` | **Gravitational Lens** (void) | A black event horizon (<= 24 px) in a wide banded accretion disc (~11 horizon radii across), blue-white on the side that comes at us and magenta going away (Doppler), its far half bent up over the hole; the floor darkens under it, an 11-band screen-space lens pulls everything behind it in towards the hole in steps and a strong refracting Einstein ring with a broken thin ring of gathered light shoves the floor and foes outward; streaks spiral in; it collapses with a beat of hit-stop and pops in a ring at the pull radius (clipped to the room). | Singularity Lens (Wizard). (The Astronomer's black holes keep their own cosmic look.) |
| 58 | `rift` | **Rift Tear** (shadow) | A ragged lens-shaped slit tears open standing on the floor: a dark outline, black inside with twinkling stars and a cold haze, red and cyan chromatic lips round a pale seam, sparks spilling off, motes sucked in; it snaps shut with a flash line down the seam. | Shadow blinks (Backstab, Shadowstep, Shadow Step, Night Wings, Ancestral Step) at both ends; monsters' blink and phase in their element. |
| 59 | `souls` | **Soul Wisps** (shadow) | Cold teal wisps with sinuous ribbon tails rise out of the slain, sway a moment, then streak home to the hero ever faster and pop into him in a ring of light (frost blue for the Death Knight). | Kills by the hero with shadow, and every Necromancer and Death Knight kill (rate-limited). |
| 60 | `tendrils` | **Void Tendrils** (shadow) | Ink-black tentacles out of glowing cracks, each with its own manner, length, girth, curl and timing (a heading walked from the root: bend, tip curl and a travelling ripple): grabbers rise beside a foe, arch over it and coil round it; whips lash and settle; short thick stubs writhe in a coil; reachers lean in and curl down. Filled silhouettes flared at the root, a teal rim light on the lit edge, suckers down the shaded side; they retract into the floor at staggered times. | Gorefiend's Grasp (Death Knight), Shadow Bind (Ninja). |

## 5. The new abilities

Each new ability replaces a skill that duplicated another class's, in the same tree slot. Invested points carry over,
and the talent morphs that named the old skills name the new ones.

| Class | New skill | Replaces | Kind | What it does |
|---|---|---|---|---|
| Totem Master | **Thunderroot** | Lightning Bolt (the Wizard has one) | beam, lightning | Lightning drops from the staff and crawls along the floor as a branching Lichtenberg figure. Every foe its branches reach is struck. |
| Totem Master | **Storm Lattice** | Chain Lightning (the Wizard has one) | chain, lightning | A crackling web strung between up to six foes, ticking for 1.5 s. |
| Totem Master | **Thunderhead** | Earthquake (the Barbarian has one) | aoe, lightning | A storm cloud gathers over the target, then one great forked strike stuns everything under it. |
| Wizard | **Prismatic Refractor** | Chromatic Orb (twin of Prism Bolt) | projectile, arcane | A crystal that splits white light into seven rays fanning past its first foe. |
| Dragon Knight | **Wyrmflame Serpent** | Inferno Breath (twin of Fire Breath) | projectile, fire | A serpent of fire weaves through the pack and leaves burning ground in its wake. |

They draw their own icons (`OWN_ICON` in `src/ui/icons.js`), because the painted icon sheets are cut by tree position.

## 6. Settings, performance, accessibility

There are two toggles under Settings > Graphics:
- **Spell effects** (`G.settings.spellFx`): off gives every old look back.
- **Distortion** (`G.settings.distort`): turns off the shockwave refraction, lensing and heat shimmer.

Performance limits:
- Distortion passes are budgeted at 6 per frame on desktop and 2 on phones, with a cap on region size.
- `fxN()` halves particle counts on phones. Generic hooks, which fire on every explosion or hit, are kept light and
  rate-limited.
- Every effect ends.

Full-screen flashes go through `flash()`, which honours "Reduce flashing effects" and caps them small.

## 7. Tests and screenshots

`tools/tests/spellfx.js` runs the game frame by frame:
- `fx [ids|all]`: each effect's demo in an open arena, shot at its three moments (anticipation, peak, dissipation);
- `skills [class:Skill,...]`: real casts of named skills (`AT=4,12,30` picks the frames);
- `soak [secs]`: every effect fired over and over in a fight. It checks for errors and reports the most particles,
  effects and hazards alive at once.

Shots go to `tools/tests/out/spellfx/`, with an `index.html` to page through them.

## 8. Adding an effect

1. Write the effect in the themed file it belongs to: a class with `update(dt) -> alive` and `draw(ctx)`, plus
   `drawCore` for a hot core. Build it from the fxkit sprites and particles.
2. Wire it by a skill's name in `DEFS.skill`, or by element or fx in `DEFS.hooks`.
3. Give it an `FX` entry with a `demo(world, hero, foes)` and three shot frames.
4. Run `node tools/tests/spellfx.js fx <id>` and look at the shots. Then run `node tools/tests/skills.js <class>`.

## 9. The critics

Two critics reviewed the work. They saw contact sheets of all 60 effects (three frames each), real casts of the new
skills, and the old looks for comparison.
- **The veteran:** 30 years in the industry, specialising in 3D modelling, textures and game design.
- **The young designer:** a few years in the industry, already making hit games.

**Round 1: both rejected.** The veteran gave 5/10, the designer 6/10.
- **Best, by both:** the step-leader sky strike, Storm Lattice, the god rays, the glyph circles, the summoning gates,
  the orbital strike, Prismatic Refractor, the hostile telegraph and the rift.
- **What they asked for:**
  - **No white blowout.** Stacked additive glows clipped to white: the Thunderhead's peak, the braided beam under
    the Lancer's lance, breath, the static dome, and the hit puffs. White belongs only in thin cores.
  - **Lightning should be the boldest thing on screen,** not out-shone by its hit puffs.
  - **Materials must read in a still frame:**
    - frost ferns read as a spider web;
    - magma cracks read as lightning;
    - the blizzard read as rain;
    - the fire tornado read as yarn;
    - the mushroom cloud read as cotton candy;
    - the blood orbs read as push-pins.
  - **The fire explosion's flash out-ranked its fireball,** and it is the most-seen effect in the game.
  - **The Wyrmflame Serpent read as a flame jet,** not a serpent.
  - **One hostile colour language.** Enemy attacks get one red-orange with a dark hairline. The hero's zones never
    look like an enemy telegraph. The eye laser looked like the hero's Disintegrate.
  - **Shadow, void and arcane were all the same flat violet.** Split them: shadow is ink with a teal rim, void is
    black with a white rim, arcane is magenta and cyan. Give the ink wave, tendrils, lens and hex shield volume.
  - **Effects leaked through walls into the void.** Rings ran past the hitbox.
  - **Thin even-width vector strokes clashed with the painted sprites.**
  - Hit-stop on the biggest landings; shots in dark biomes, in a busy fight and on a phone.

**Changes after round 1:**
- **Shared fixes (the lead):**
  - lightning strokes taper, with a stronger coloured halo;
  - one `HOSTILE` palette and a `hitStop()` helper;
  - spell particles die at walls;
  - embers and sparks became emissive particles, drawn after the darkness;
  - enchanted elites and burning bodies carry their own light;
  - the class cast glow moved from the chest to the weapon's tip;
  - the Lancer's lance dims under the braid.
- **Per effect:** four workers each took their own file and worked through the critics' notes (below).

**Round 2: both rejected again, but closer.** The veteran gave 6/10, the designer 7/10.
- **Fixed:** the explosion, the enemy telegraphs, the split between hostile and friendly ground, and the glyphs.
- **Still wrong:**
  - a busy fight still washed to white;
  - the caster vanished in his own cast;
  - frost fronts read as lightning;
  - rings leaked past walls;
  - several shapes misread: the tornado's funnel, the magma, the serpent's fire, the mushroom's peak and the
    orbiting runes.
- **Changes after round 2:**
  - **Shared:**
    - an additive budget: every glow dims a little as more effects are live, 0.82x on phones;
    - monsters' telegraphs drawn over the hero's floor effects, with their edges drawn again over everything
      (`drawEdge`);
    - floor clips that flood-fill only the floor joined to the centre;
    - a 3-frame muzzle flash of 10 px or less;
    - the class flourish thinner and lifted to the weapon.
  - **Per effect:**
    - ice fronts built of filled crystals that end at walls;
    - a slate Thunderhead with the bolt from its belly;
    - a fire-maned serpent;
    - a funnel tornado;
    - per-skill rune orbits;
    - a glass chromatic wave;
    - a lens that visibly bends the scene;
    - varied ink tentacles.

**Round 3: the designer approved (8/10); the veteran narrowly rejected (7/10).**
- The busy fight now reads on desktop and phone.
- The veteran named four blockers: the meteor's crust (a "Voronoi wireframe" that also looked hostile), the
  magma column, the static dome (which had regressed) and the braided beam.

**Round 4: the veteran approved (8/10).**
- **Meteor crust:** dark basalt plates with irregular tapered seams, hot only at the heart and cooling within about a
  second, with no rim outline.
- **Magma:** a column of crusted lumps throwing globs.
- **Static Field:** a real dome with a floor ring at the radius, and arcs climbing to a crown.
- **Braid:** strands built from the canonical jagged bolt.

**Final scores: veteran 8/10, designer 8/10, both approve.**

Their best-of lists:
- **The veteran:** stepleader, eyelaser, summongate, breath, glyph, mushroom, lens and the flame ring.
- **The designer:** Thunderhead, refractor, eyelaser, orbital and firework.

Their open notes, for later:
- skill-rank growth of visuals, earth and wind effects, melee weapon trails;
- a bright-biome stress shot and a colour-blind check of hostile against hero fire;
- the class cast rings under the hero sit near the hostile orange.

Contact sheets of all 60 effects (three frames each) are in [`docs/spellfx/`](spellfx/).

## 10. Every ability: phase 2

After the 60 effects, the user asked for every class's abilities to get a significantly better look. 122 of the 684
skills have their own handler. The rest drew the game's plain defaults: a three-stroke slash, a dashed aura ellipse,
a ring and a burst. Phase 2 upgrades those defaults by family, so every class improves at once.

The family hooks go through `fxGen` in `src/gfx/spellfx.js`. A skill's own handler of the same name is asked first,
then `HOOKS[name]`, then the old default. The hooks are:
- `melee`, `buffCast`, `aura`, `heal`, `summonCast`, `curse`, `blink`;
- `leapTick`, `dashTick`, `dashHit`;
- `nova`, `erupt`, `rainDraw`, `strike`.

The families live in four files:
- **`spellfx_melee.js`:**
  - swing smears on a tilted plane: a thick hot leading edge, a soft tail, the back half drawn behind the hero;
  - overhead smashes with cracks and dust, and palm shock fronts;
  - lance thrusts, spin ring smears, rakes and jaws;
  - dash after-images of the hero's own art, with speed lines, a dust kick and a skid;
  - leap take-off dust and an air ribbon.
- **`spellfx_aura.js`:**
  - element pulse rings for auras;
  - a cinematic transform moment: sigil, column, shockwave and an element burst;
  - shield shells by material: gold glass, ice, scales, stone, bones, blades (the Lancer has none: his gold spinning shields are the look);
  - wind wraps and visible shout waves;
  - quiet element rings at the feet while a buff lasts;
  - heal columns with element tokens;
  - smoke bombs and fear waves;
  - summon arrivals by kind: the dead, totems, slimes, dragons, knights, machines, birds, clones.
- **`spellfx_missile.js`:** every plain projectile, for heroes and monsters alike, with impact bits per family. A
  monster's physical shots take the hostile palette. Crowded frames drop the finer layers. It covers:
  - fletched arrows with ribbons and hot tracers;
  - bone, ice and steel spears with wakes;
  - lumpy fireballs with licks and smoke;
  - swirling orbs, crackling bolts and goo blobs;
  - rockets and fused bombs;
  - faceted shards, ghost skulls and spirits;
  - flapping crows, spinning steel and tumbling rocks.
- **`spellfx_ground.js`:** novas by element, plus the zones, fissures, rains, strikes, cyclones, non-fire walls and
  eruptions that have no bespoke look.
- **Phase 2b, the families that still drew plain looks** (new hooks `orbit`, `trap`, `trapSpring`, `corpse`,
  `beamTick`, `beamDraw`, `coneDraw` and `beamHit`, plus the existing `blink` and `chain`):
  - **`spellfx_orbit.js`** (+ `_orbit_links.js`):
    - orbiting weapons as physical objects with material smears, split in front of and behind the hero by depth:
      tumbling femurs, leaning lances, spirit wisps, the Death Knight's blades, goo orbs, a prayer-bead mala, fire wheels;
    - blinks: the hero's own silhouette peels away in bands and draws back in at the arrival;
    - non-lightning chains: a spirit tether leaping target to target.
  - **`spellfx_trap.js`** (+ `_trap_gore.js`, `_trap_breath.js`):
    - traps with set, arm and spring beats in the class colour: a bear trap, a fire pot, paper blast tags, mines;
    - corpse blasts: the corpse swells and bursts (fire and bone), or bloats into a plague cloud;
    - channelled beams and breath cones without a bespoke look: a miasma, prism bands, a sludge rope.
  - Untouched on purpose: Wyrm Coil's 3D wyrms, the Lancer's shields, the boomerangs, the Bard's notes, the Astronomer's
    cosmos, and the Ninja's Iaido and Grappling Hook (his signature, `game/ninja.js`).

`tools/tests/spellfx.js skills` steps the hero into reach for melee casts, and `SPELLFX=0` shoots the plain looks for
before/after sheets.

### Phase 2 critic rounds
Phase 2 is reviewed with real casts: the same 12 skills per family, shot before (plain looks) and after, in
`docs/spellfx/phase2/`. The brief is `docs/spellfx/CRITIC_BRIEF_P2.md`.
- **Round 1:** both critics rejected it at 6.5/10.
  - Per-family scores:
    - the veteran gave melee 6.5, aura 7, missile 7 and ground 6;
    - the designer gave melee 6, aura 6.5, missile 7 and ground 6.
  - They praised:
    - Deep Freeze's ice shell;
    - Raise Skeleton's soul circle;
    - Purifying Nova's one gold wavefront;
    - the new arrow, bone spear and ice shard shapes;
    - Fissure's racing crack.
  - Melee problems:
    - physical swings drawn in ice blue;
    - smears floating in front of the hero instead of sweeping from the weapon;
    - dash after-images reading as a crowd of ghosts.
  - Aura problems:
    - Crusade and True Dragon Form sharing one sigil;
    - Rebirth weaker than its plain look;
    - Shield Wall copying Deep Freeze;
    - Tesla Coil's UI-like brackets;
    - Windrunner's puffs.
  - Area-spell problems:
    - thin rains;
    - Heaven's Fury's needle;
    - Fissure's paper slabs and Slime Pool's flat disc;
    - ice spikes on a wall top;
    - Earthquake never cast, because the harness had no rage (now fixed).
  - Missile problems: fire, the rocket blast, tracers, blobs, crows and Prism Bolt.
  - The rules added for round 2 are in `docs/spellfx/WORKER_RULES.md` ("PHASE 2, round 2"):
    - physical is warm steel, never blue;
    - nothing may look weaker than its plain look;
    - effects must read at room scale;
    - everything stays on walkable floor;
    - no UI-like shapes.
- **Round 2:** both critics rejected it narrowly, at 7.5/10 each.
  - Per-family scores:
    - the veteran gave melee 7.5, aura 7, missile 8 and ground 7;
    - the designer gave melee 7.5, aura 8, missile 7 and ground 7.
  - Both said they would approve once the last few items were fixed.
  - They praised:
    - Smite's crescent and holy shaft;
    - the Crusade cross;
    - Rain of Arrows: its telegraph closes, the volley lands, and the shafts stick;
    - the Rocket Launcher's billow;
    - Prism Bolt;
    - Shield Wall's shields, Rebirth's pillar and the Tesla Coil strike;
    - the Furious Charge after-images.
  - Melee problems:
    - Fist of Fury had no readable blows;
    - Body Slam was a small splash plus the old ring;
    - Executioner's blood fan had no value structure.
  - Aura problems:
    - the dragon transforms: doubled wings on the Dragon Knight, a neon helix, and Dragonsoul sharing his emblem;
    - a white blowout on heals;
    - Windrunner's ribbons;
    - the shields all facing the camera;
    - Smoke Grenade's cotton-ball puffs.
  - Missile problems:
    - invisible bullet tracers;
    - goo bolts reading as saucers;
    - crows without a bird silhouette.
  - Area-spell problems:
    - Acid Geyser reading as pins;
    - Fissure and Earthquake too low in contrast;
    - Slime Pool painting over a near wall;
    - Spear Rain's telegraph and impacts;
    - Bone Prison not enclosing its target.
- **Round 3:** the veteran approved at 8/10; the designer rejected narrowly at 7.8/10 and said he would approve
  once the top three were fixed.
  - Per-family scores:
    - the veteran gave melee 8, aura 8.5, missile 7.5 and ground 8;
    - the designer gave melee 8, aura 8, missile 7.5 and ground 7.5.
  - They praised:
    - Smite, Sweep, Deep Freeze and Bone Prison (both critics' best five);
    - Heaven's Fury, Glacial Advance and Prism Bolt;
    - True Dragon Form and Dragonsoul, now distinct;
    - the monsters' telegraphs.
  - Fixed since round 2:
    - Body Slam;
    - the dragon transforms;
    - the heal blowout;
    - the goo comets;
    - Fissure;
    - Slime Pool's wall leak;
    - Spear Rain's impacts;
    - Bone Prison.
  - Still to fix (round 4):
    - Crow Swarm: a violet floor wash, no birds (the designer's first item; worse than round 2);
    - Executioner: a flat slab, empty third frame;
    - Earthquake: dark on dark, no light;
    - Burst Fire's tracers;
    - Acid Geyser, which reads as ice;
    - Razor Tornado: a grey funnel;
    - Windrunner's scribble;
    - Smoke Grenade's separate puffs;
    - Spear Rain's faint, cold telegraph;
    - Slime Ball's pill and Slime Pool's flat disc;
    - Leap Attack's landing;
    - Fist of Fury's knuckles;
    - Lance Jab's thin line.
- **Round 4 (with phase 2b):** **both critics approved**, at 8/10 each.
  - Per-family scores:
    - the veteran gave melee 8, aura 8.5, missile 8, ground 7.5, orbit 8.5 and trap 7.5;
    - the designer gave melee 8.2, aura 8.2, missile 8, ground 7.8, orbit 8.3 and trap 7.6.
  - Both rated these the best: Orbiting Prayer Beads, Art of the Fire Wheels, Bone Storm, Earthquake's lit cracks, the trap props and Spirit Walk.
  - Fixed from round 3: Crow Swarm's birds, Burst Fire's tracers, Windrunner, the smoke volume, Slime Ball, Leap Attack's landing, Fist of Fury and Lance Jab.
  - Below their bar, for the polish round:
    - Razor Tornado: still a grey funnel, no blades;
    - Sludge Beam: a matte hose;
    - Pestilent Spray: shapeless haze;
    - Executioner: an empty third frame;
    - the four trap explosions: one shared fireball;
    - Acid Geyser: still glassy.
- **Polish round (round 5), on the rows still below the critics' bar after round 4.** No critic round was run on it:
  the user asked to wrap up and merge.
  - Razor Tornado: steel boomerang blades around an umber funnel.
  - Acid Geyser: murky, opaque jets with a goo crown.
  - Spear Rain: a closed telegraph with closing ticks.
  - Slime Pool: a lit meniscus.
  - The blood blows each have their own shape (Executioner's vertical chop with a floor gash, Massacre's crossing arcs,
    Blood Strike's diagonal, Hemorrhage's arterial spurts). The Rogue's blood cuts (`shadowfx.js` CutLine) are dark gashes.
  - Crow Swarm: a 12-crow flock.
  - The three gunner fire skills now differ (Burst Fire's slugs, Full Auto's stream, Minigun Fury's hose).
  - Rot Bolt: murky and lumpy, with flies.
  - Zen Dash: ink-brush strokes.
  - Totem Transmute and Spirit Chain: skull-mask wisps.
  - Viscous Orbs: round orbs.
  - Smoke: see-through grey-violet with a floor skirt.
  - Wind buffs: a look per class.
  - Traps: one explosion per trap (`spellfx_trap_blast.js`), and Sludge Beam, Pestilent Spray and Prism Breath were reworked.
    The trap worker stopped at a usage limit before its last re-shoot; its code passed the tests.
  - Next step: run a critic round on the polish sheets (`tools/spellfx_beforeafter.sh`).

## What a spell costs (measured with `tools/tests/spellperf.js`)

The limit is the GPU process's count of draw operations, not JS. Rules that came out of the performance pass:
- Short lone lines: `lineCap` 'square' or 'butt' (1 us), never 'round' (3.4 us). A big floor ring as chords beats an ellipse.
- No giant compound paths (about 1 ms each), no per-tile clip paths: `floorPath` / `rectClip` (fxkit.js) give one
  parallelogram where a room's floor is one, and null (no clip) in the open.
- What stops changing is baked: the grown FrostFern is one picture, an ice crystal one sprite laid on its axes.
- Additive glow particles go through `queueGlow` (vfx.js): drawn last, colour by colour, so a colour is one GPU batch.
- Never rework one shared canvas several times in a frame (Dissolve): each rework after a draw copies it.
- Never read pixels back in a fight (`getImageData` of a GPU canvas waits for its whole queue, 100-500 ms): the HUD's
  target picture frames an unread sprite once things calm down.
- The floor chunks are baked at full resolution, so adaptive resolution re-bakes nothing. One copy of the scene serves
  all of a frame's refracting rings (`flushDistort`).
- One big atlas for the glow sprites was tried and was slower: painting a new colour copies the whole page.
