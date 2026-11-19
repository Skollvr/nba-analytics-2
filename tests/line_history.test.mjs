import test from "node:test";
import assert from "node:assert/strict";
import {lineHistory} from "../frontend/src/lineHistory.ts";

test("distingue over, under, empate e ausência", () => {
  const games = [22,20,0,null,25].map(PTS=>({PTS}));
  assert.deepEqual(lineHistory(games,"PTS",20),{over:2,under:1,push:1,valid:4});
  assert.deepEqual(lineHistory(games,"PTS",20.5),{over:2,under:2,push:0,valid:4});
});

import {radarSamples} from "../frontend/src/lineHistory.ts";

test("Radar compara dois grupos distintos de cinco com a mesma linha", () => {
  const rows = [8,9,8,7,6,8,3,6,5,4,20].map(REB => ({ REB }));
  const samples = radarSamples(rows, "REB", 6.5);
  assert.deepEqual(samples.map(s => [s.over,s.under,s.valid]), [[4,1,5],[1,4,5],[5,5,10]]);
  assert.deepEqual(samples[1].rows,rows.slice(5,10));
});

test("Radar conserva empates, faltantes e amostra curta na janela original", () => {
  const rows = [6,0,5,null,8,10].map(AST => ({ AST }));
  const samples = radarSamples(rows,"AST",6);
  assert.deepEqual(samples.map(s => [s.over,s.under,s.push,s.valid,s.size]),
    [[1,2,1,4,5],[1,0,0,1,5],[2,2,1,5,10]]);
});

import {radarTrend} from "../frontend/src/lineHistory.ts";

test("Tendências usam blocos completos e contam acertos do lado selecionado", () => {
  function trend(first, last, side = "over") {
    const count = values => lineHistory(values.map(PTS => ({PTS})), "PTS", 6);
    return radarTrend(count(first), count(last), side).label;
  }
  const five = [7,7,7,7,7], two = [7,7,3,3,3], four = [7,7,7,7,3];
  assert.equal(trend(two,five), "↑ Em alta");
  assert.equal(trend(five,two), "↓ Em queda");
  assert.equal(trend(four,five), "↗ Leve alta");
  assert.equal(trend(two,four), "↑ Em alta");
  assert.equal(trend(two,five,"under"), "↓ Em queda");
  assert.equal(trend(five,[3,3,3,3,6],"under"), "↑ Em alta");
  assert.equal(trend(two,[7,7,7,7,null]), "Amostra insuficiente");
  assert.equal(trend(five,four), "↘ Leve queda");
  assert.equal(trend(four,four), "Persistente");
  assert.equal(trend(two,two), "→ Frequência mantida");
  assert.equal(trend([],five), "Amostra insuficiente");
});
