import assert from "node:assert/strict";
import test from "node:test";
import { formatted, summarize } from "../frontend/src/playerMetrics.ts";

test("aproveitamento usa o total de tentativas em cada janela", () => {
  const rows = [
    { FGM: 1, FGA: 1, "3PM": 0, "3PA": 0 },
    { FGM: 1, FGA: 9, "3PM": 1, "3PA": 3 },
    { FGM: null, FGA: null },
  ];
  assert.deepEqual(summarize(rows, "FG%"), { mean: 20, valid: 2 });
  assert.equal(formatted(summarize(rows, "3P%").mean, true), "33,3%");
  assert.equal(formatted(summarize(rows.slice(0, 1), "3P%").mean, true), "—");
  assert.equal(formatted(summarize([{ FTM: 0, FTA: 3 }], "FT%").mean, true), "0%");
});

test("cada média conta apenas os registros disponíveis e preserva o zero observado", () => {
  const rows = [{ PRA: 0, TO: 0 }, { PRA: null }, { PRA: 12, TO: 2 }];
  assert.deepEqual(summarize(rows, "PRA"), { mean: 6, valid: 2 });
  assert.deepEqual(summarize(rows, "TO"), { mean: 1, valid: 2 });
  assert.deepEqual(summarize(rows, "PTS"), { mean: null, valid: 0 });
});
