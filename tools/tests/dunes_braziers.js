// Every Sea of Sand variant must generate standing braziers for the live flame and 3D brazier render passes.
//   node tools/tests/dunes_braziers.js
const { openGame, report } = require('./harness');

(async () => {
  const { browser, page, errors } = await openGame();
  try {
    const rows = await page.evaluate(async () => {
      const { DUNE_VARIANTS } = await import('/src/data/dunes.js');
      const { BIOME_BY_ID } = await import('/src/data/biomes.js');
      const { generateDunes } = await import('/src/world/dunes.js');
      return DUNE_VARIANTS.map((variant, i) => {
        const gen = generateDunes(20, BIOME_BY_ID.sea_of_sand, 87001 + i, i);
        return { id: variant.id, props: gen.props.filter((p) => p.caveProp === 'brazier').length, propsOk: gen.props.filter((p) => p.caveProp === 'brazier').every((p) => Number.isFinite(p.x + p.y) && p.torch?.stand) };
      });
    });
    console.log('Sea of Sand brazier generation', JSON.stringify(rows));
    for (const row of rows) if (!row.props || !row.propsOk) errors.push(`[brazier ${row.id}] invalid generated brazier placements: ${JSON.stringify(row)}`);
  } catch (e) { errors.push('[brazier generation] ' + (e.stack || e)); }
  report(errors); await browser.close();
})().catch((e) => { console.error(e); process.exitCode = 1; });
