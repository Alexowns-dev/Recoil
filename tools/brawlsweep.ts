import { BrawlMatch } from '../src/game/brawlMatch';
import { arenasFor } from '../src/levels/arenas';
import { botDifficulties, cloneConfig, defaultConfig, secondsToTicks } from '../src/sim/config';
import { createInputCmd } from '../src/sim/input';

// Bug sweep (v2 M26 playtest): a full Brawl on every arena with every difficulty.
for (const a of arenasFor('brawl')) {
  for (const level of ['easy', 'insane'] as const) {
    const skill = botDifficulties[level];
    const m = new BrawlMatch(a.level, cloneConfig(defaultConfig), skill, a.brawlBots, 7, skill);
    let finished = false;
    m.mode.onFinish = () => (finished = true);
    const idle = createInputCmd();
    const t0 = performance.now();
    let ticks = 0;
    while (!finished && ticks < secondsToTicks(310)) {
      m.tick(idle);
      ticks++;
    }
    const kills = m.mode.scores.reduce((n, s) => n + s.kills, 0);
    const deaths = m.mode.scores.reduce((n, s) => n + s.deaths, 0);
    const ms = ((performance.now() - t0) / ticks).toFixed(3);
    console.log(
      `${a.name.padEnd(12)} ${level.padEnd(7)} finished ${finished} after ${(ticks / 60).toFixed(0)} s, kills ${kills}, deaths ${deaths}, ${ms} ms/tick`,
    );
  }
}
