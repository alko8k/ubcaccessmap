import { expect, it } from "vitest";
import { buildingAliasCodes } from "./buildingAliases.js";

it.each(["gateway", "GWHB", "kinesiology", "macisac"])("finds MacIsaac by %s", (query) => {
  expect(buildingAliasCodes(query)).toEqual(["MIHB"]);
});

it.each(["", "of", "log", "way"])("does not match %j inside an old name", (query) => {
  expect(buildingAliasCodes(query)).toEqual([]);
});
