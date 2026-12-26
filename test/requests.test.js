const test = require("node:test");
const assert = require("node:assert/strict");
const { queensSave, sduiResponse } = require("../src/requests.js");

const game = {
  gameUrn: { gameTypeId: "3", puzzleId: "-1337" },
  puzzle: { queensGamePuzzle: { gridSize: 7, solution: [
    { row: 0, col: 5 }, { row: 1, col: 2 }, { row: 2, col: 4 },
    { row: 3, col: 6 }, { row: 4, col: 0 }, { row: 5, col: 3 }, { row: 6, col: 1 },
  ] } },
};
function contract(puzzleId = "-1337") {
  const states = [
    { key: "gameBoardPuzzleId", value: { type: "bigint", value: puzzleId } },
    { key: "gameBoardHasWon", value: false },
    { key: "queensBoardStateBinding", value: Array(49).fill("EMPTY") },
    { key: "queensSolveOrderBinding", value: ["green"] },
    { key: "gameIsTutorialGameBinding", value: true },
  ];
  return { requestId: "updateGameState", states, requestedArguments: {
    payload: { gameTypeId: "3" }, states: structuredClone(states),
  } };
}
test("Queens request uses the delivered solution in both state arrays", () => {
  const original = contract();
  const result = queensSave(game, original);
  for (const states of [result.states, result.requestedArguments.states]) {
    const values = Object.fromEntries(states.map(({ key, value }) => [key, value]));
    assert.equal(values.gameBoardHasWon, true);
    assert.deepEqual(values.queensBoardStateBinding.flatMap((v, i) => v === "QUEEN" ? [i] : []), [5, 9, 18, 27, 28, 38, 43]);
    assert.equal(values.gameIsTutorialGameBinding, true);
    assert.deepEqual(values.queensSolveOrderBinding, ["green"]);
  }
  assert.equal(original.states[1].value, false);
});
test("Queens rejects stale contracts and incomplete delivered solutions", () => {
  assert.throws(() => queensSave(game, contract("858")), /another puzzle/);
  const wrongGame = contract();
  wrongGame.requestedArguments.payload.gameTypeId = "4";
  assert.throws(() => queensSave(game, wrongGame), /does not belong/);
  assert.throws(() => queensSave({ ...game, puzzle: { queensGamePuzzle: { gridSize: 7, solution: [] } } }, contract()), /incomplete/);
});
test("SDUI completion requires the server's results navigation action", () => {
  const response = (value) => '1:[]\n0:' + JSON.stringify({ response: value }) + '\n';
  assert.equal(sduiResponse(response({ errors: [], completionAction: { actions: [
    { value: { content: { url: { urlValue: { url: "/games/queens/results/" } } } } },
  ] } })), "/games/queens/results/");
  assert.throws(() => sduiResponse(response({ errors: [] })), /did not confirm/);
  assert.throws(() => sduiResponse(response({ errors: [{}] })), /rejected/);
  assert.throws(() => sduiResponse("invalid"), /unrecognized/);
});

test("Tango records request solve time instead of previously accumulated board time", () => {
  const { tangoSave } = require("../src/requests.js");
  const tango = { gameUrn: { gameTypeId: "5", puzzleId: "-99992" },
    puzzle: { lotkaGamePuzzle: { gridSize: 2, solution: ["LotkaCellValue_ZERO", "LotkaCellValue_ONE", "LotkaCellValue_ONE", "LotkaCellValue_ZERO"] } } };
  const template = contract("-99992");
  template.requestedArguments.payload.gameTypeId = "5";
  for (const states of [template.states, template.requestedArguments.states]) {
    states[2].key = "tangoBoardStateBinding";
    states.push({ key: "gameBoardTimeElapsed", value: { type: "bigint", value: "14625" } });
  }
  const result = tangoSave(tango, template, 2004);
  for (const states of [result.states, result.requestedArguments.states]) {
    assert.equal(states.find(s => s.key === "gameBoardTimeElapsed").value.value, "2004");
    assert.deepEqual(states.find(s => s.key === "tangoBoardStateBinding").value, ["ZERO", "ONE", "ONE", "ZERO"]);
  }
});

test("Voyager only confirms the exact game resource returned by LinkedIn", () => {
  const { gameUrn, voyagerSave, voyagerResponse } = require("../src/requests.js");
  const urn = "urn:li:fsd_game:(member,1,-9999195)";
  assert.equal(gameUrn([urn], "1"), urn);
  assert.equal(gameUrn([urn], "2"), null);
  const body = voyagerSave("pinpoint", urn, "query", { blueprintGameState: ["Fruits"] }, 2000);
  assert.equal(body.variables.entity.resourceKey, urn);
  assert.throws(() => voyagerResponse({ data: {} }, urn), /did not confirm/);
  assert.throws(() => voyagerResponse({ data: { data: { updateIdentityDashGames: { resourceKey: "other" } } } }, urn));
  assert.doesNotThrow(() => voyagerResponse({ data: { data: { updateIdentityDashGames: { resourceKey: urn } } } }, urn));
});

test("Mini Sudoku omits givens and uses the delivered values", () => {
  const { sudokuState } = require("../src/requests.js");
  assert.deepEqual(sudokuState({ gridRowSize: 2, gridColSize: 2, solution: [1,2,2,1], presetCellIdxes: [0,3] }),
    { miniSudokuGameState: [{ cellIdx: 1, cellContentUnion: { cellValue: 2 } }, { cellIdx: 2, cellContentUnion: { cellValue: 2 } }] });
});


test("Sumbreak solves LinkedIn puzzle 13 into one final tile", () => {
  const { sumbreakSave } = require("../src/requests.js");
  const number = (number) => ({ cellType: "NumoCellType_NUMBER", cellSteamType: "NumoCellSteamType_UNKNOWN", number });
  const multiply = (operand) => ({ cellType: "NumoCellType_WILDCARD", cellSteamType: "NumoCellSteamType_UNKNOWN",
    wildcard: { operation: "NumoWildcardOperation_MULTIPLY", operand } });
  const puzzle = { numoGamePuzzle: { gridRows: 4, gridCols: 4, cells: [
    number(2), multiply(2), number(4), number(8),
    multiply(2), number(2), number(8), number(256),
    number(1), number(4), number(16), multiply(4),
    number(1), number(1), multiply(4), number(8),
  ] } };
  const template = contract("13");
  template.requestedArguments.payload.gameTypeId = "9";
  for (const states of [template.states, template.requestedArguments.states]) {
    states[2].key = "numoBoardStateBinding";
    states.push({ key: "gameBoardTimeElapsed", value: { type: "bigint", value: "0" } });
  }
  const started = Date.now();
  const result = sumbreakSave({ gameUrn: { gameTypeId: "9", puzzleId: "13" }, puzzle }, template, 2000);
  assert.ok(Date.now() - started < 1800);
  for (const states of [result.states, result.requestedArguments.states]) {
    const board = states.find((entry) => entry.key === "numoBoardStateBinding").value;
    assert.equal(board.length, 16);
    assert.deepEqual(board.filter((cell) => cell !== "EMPTY"), ["512"]);
    assert.equal(states.find((entry) => entry.key === "gameBoardTimeElapsed").value.value, "2000");
  }
});

test("Sumbreak solves LinkedIn puzzle 38 (5x5) quickly into one final tile", () => {
  const { sumbreakSave } = require("../src/requests.js");
  const number = (number) => ({ cellType: "NumoCellType_NUMBER", cellSteamType: "NumoCellSteamType_UNKNOWN", number });
  const puzzle = { numoGamePuzzle: { gridRows: 5, gridCols: 5, cells: [
    2, 1, 1, 1, 2,
    8, 1, 2, 1, 2,
    16, 1, 1, 1, 8,
    16, 32, 64, 16, 8,
    16, 32, 8, 8, 8,
  ].map(number) } };
  const template = contract("38");
  template.requestedArguments.payload.gameTypeId = "9";
  for (const states of [template.states, template.requestedArguments.states]) {
    states[2].key = "numoBoardStateBinding";
    states.push({ key: "gameBoardTimeElapsed", value: { type: "bigint", value: "0" } });
  }
  const started = Date.now();
  const result = sumbreakSave({ gameUrn: { gameTypeId: "9", puzzleId: "38" }, puzzle }, template, 2000);
  assert.ok(Date.now() - started < 1800);
  for (const states of [result.states, result.requestedArguments.states]) {
    const board = states.find((entry) => entry.key === "numoBoardStateBinding").value;
    assert.equal(board.length, 25);
    assert.deepEqual(board.filter((cell) => cell !== "EMPTY"), ["256"]);
    assert.equal(states.find((entry) => entry.key === "gameBoardTimeElapsed").value.value, "2000");
  }
});

test("Sumbreak handles increasing and non-increasing ADD/MULTIPLY wildcards", () => {
  const { sumbreakSave } = require("../src/requests.js");
  const number = (number) => ({ cellType: "NumoCellType_NUMBER", cellSteamType: "NumoCellSteamType_UNKNOWN", number });
  const add = (operand) => ({ cellType: "NumoCellType_WILDCARD", cellSteamType: "NumoCellSteamType_UNKNOWN",
    wildcard: { operation: "NumoWildcardOperation_ADD", operand } });
  const multiply = (operand) => ({ cellType: "NumoCellType_WILDCARD", cellSteamType: "NumoCellSteamType_UNKNOWN",
    wildcard: { operation: "NumoWildcardOperation_MULTIPLY", operand } });
  const makeTemplate = (id) => {
    const template = contract(id);
    template.requestedArguments.payload.gameTypeId = "9";
    for (const states of [template.states, template.requestedArguments.states]) {
      states[2].key = "numoBoardStateBinding";
      states.push({ key: "gameBoardTimeElapsed", value: { type: "bigint", value: "0" } });
    }
    return template;
  };
  const incPuzzle = { numoGamePuzzle: { gridRows: 1, gridCols: 3, cells: [number(1), add(1), number(2)] } };
  const incResult = sumbreakSave({ gameUrn: { gameTypeId: "9", puzzleId: "100" }, puzzle: incPuzzle }, makeTemplate("100"), 1000);
  const incBoard = incResult.states.find((entry) => entry.key === "numoBoardStateBinding").value;
  assert.deepEqual(incBoard.filter((cell) => cell !== "EMPTY"), ["4"]);

  const decPuzzle = { numoGamePuzzle: { gridRows: 1, gridCols: 3, cells: [number(3), add(-1), number(2)] } };
  const decResult = sumbreakSave({ gameUrn: { gameTypeId: "9", puzzleId: "101" }, puzzle: decPuzzle }, makeTemplate("101"), 1000);
  const decBoard = decResult.states.find((entry) => entry.key === "numoBoardStateBinding").value;
  assert.deepEqual(decBoard.filter((cell) => cell !== "EMPTY"), ["4"]);

  const mulOnePuzzle = { numoGamePuzzle: { gridRows: 1, gridCols: 3, cells: [number(2), multiply(1), number(2)] } };
  const mulOneResult = sumbreakSave({ gameUrn: { gameTypeId: "9", puzzleId: "102" }, puzzle: mulOnePuzzle }, makeTemplate("102"), 1000);
  const mulOneBoard = mulOneResult.states.find((entry) => entry.key === "numoBoardStateBinding").value;
  assert.deepEqual(mulOneBoard.filter((cell) => cell !== "EMPTY"), ["4"]);
});

test("Sumbreak rejects invalid and unsolvable boards", () => {
  const { sumbreakSave } = require("../src/requests.js");
  const number = (number) => ({ cellType: "NumoCellType_NUMBER", cellSteamType: "NumoCellSteamType_UNKNOWN", number });
  const base = { gameUrn: { gameTypeId: "9", puzzleId: "-1" }, puzzle: { numoGamePuzzle: { gridRows: 1, gridCols: 2,
    cells: [number(2), number(4)] } } };
  const template = contract("-1");
  template.requestedArguments.payload.gameTypeId = "9";
  for (const states of [template.states, template.requestedArguments.states]) states[2].key = "numoBoardStateBinding";
  assert.throws(() => sumbreakSave(base, template), /no solution/);
  assert.throws(() => sumbreakSave({ ...base, puzzle: { numoGamePuzzle: { gridRows: 1, gridCols: 4,
    cells: [number(2), number(1), number(1), number(2)] } } }, template), /no solution/);
  assert.throws(() => sumbreakSave({ ...base, puzzle: { numoGamePuzzle: { gridRows: 1, gridCols: 3,
    cells: [number(1), number(1), number(1)] } } }, template), /no solution/);
  assert.throws(() => sumbreakSave({ ...base, puzzle: { numoGamePuzzle: { gridRows: 1, gridCols: 3,
    cells: [number(1), number(1), number(4)] } } }, template), /no solution/);
  assert.throws(() => sumbreakSave({ ...base, puzzle: { numoGamePuzzle: { gridRows: 1, gridCols: 2, cells: [number(2)] } } }, template), /dimensions/);
});

test("Zip accepts board-state contract and rejects two-puzzles intro contracts", () => {
  const { zipSave } = require("../src/requests.js");
  const zipGame = {
    gameUrn: { gameTypeId: "6", puzzleId: "642" },
    puzzle: { trailGamePuzzle: { gridSize: 2, solution: [0, 1, 3, 2] } },
  };
  const makeZipTemplate = (payloadOverrides = {}) => {
    const template = contract("642");
    template.requestedArguments.payload = {
      gameTypeId: "6",
      isZipTwoPuzzlesStart: false,
      playRecord: { key: "zipGamePathBinding", namespace: "MemoryNamespace" },
      ...payloadOverrides,
    };
    for (const states of [template.states, template.requestedArguments.states]) {
      states[2].key = "zipGamePathBinding";
      states[2].value = [];
    }
    return template;
  };
  const result = zipSave(zipGame, makeZipTemplate());
  for (const states of [result.states, result.requestedArguments.states]) {
    assert.deepEqual(states.find((entry) => entry.key === "zipGamePathBinding").value, ["0", "1", "3", "2"]);
  }
  assert.throws(() => zipSave(zipGame, makeZipTemplate({ isZipTwoPuzzlesStart: true })), /does not bind/);
  assert.throws(() => zipSave(zipGame, makeZipTemplate({ playRecord: { key: "zip-intro-empty-daily-record", namespace: "MemoryNamespace" } })), /does not bind/);
});
