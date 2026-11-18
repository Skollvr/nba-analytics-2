import test from "node:test";
import assert from "node:assert/strict";
import {lineHistory} from "../frontend/src/lineHistory.ts";

test("distingue over, under, empate e ausência", () => {
  const games = [22,20,0,null,25].map(PTS=>({PTS}));
  assert.deepEqual(lineHistory(games,"PTS",20),{over:2,under:1,push:1,valid:4});
  assert.deepEqual(lineHistory(games,"PTS",20.5),{over:2,under:2,push:0,valid:4});
});
