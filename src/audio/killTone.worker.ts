import { renderKillTone } from './killTone';

const stages = ([0, 1, 2, 3, 4] as const).map(renderKillTone);
self.postMessage(stages, {
  transfer: stages.flatMap(([left, right]) => [left.buffer, right.buffer]),
});
