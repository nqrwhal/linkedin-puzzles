(function (root) {
  "use strict";

  function queensSave(game, template, elapsedMs) {
    const puzzle = game?.puzzle?.queensGamePuzzle;
    const identity = game?.gameUrn;
    if (!puzzle || identity?.gameTypeId !== "3") throw new Error("Queens puzzle data is unavailable.");
    const size = puzzle.gridSize;
    const solution = puzzle.solution;
    if (!Number.isInteger(size) || size < 1 || !Array.isArray(solution) || solution.length !== size
      || solution.some(({ row, col }) => !Number.isInteger(row) || !Number.isInteger(col)
        || row < 0 || row >= size || col < 0 || col >= size)) {
      throw new Error("Queens delivered an incomplete solution.");
    }
    const board = Array(size * size).fill("EMPTY");
    for (const { row, col } of solution) board[row * size + col] = "QUEEN";
    return completedSave(game, template, "queensBoardStateBinding", board, elapsedMs);
  }

  function tangoSave(game, template, elapsedMs) {
    const puzzle = game?.puzzle?.lotkaGamePuzzle;
    if (game?.gameUrn?.gameTypeId !== "5" || !puzzle || !Number.isInteger(puzzle.gridSize)
      || puzzle.solution?.length !== puzzle.gridSize ** 2
      || puzzle.solution.some((value) => !["LotkaCellValue_ZERO", "LotkaCellValue_ONE"].includes(value))) {
      throw new Error("Tango delivered an incomplete solution.");
    }
    return completedSave(game, template, "tangoBoardStateBinding",
      puzzle.solution.map((value) => value.replace("LotkaCellValue_", "")), elapsedMs);
  }

  function zipSave(game, template, elapsedMs) {
    const puzzle = game?.puzzle?.trailGamePuzzle;
    const total = puzzle?.gridSize ** 2;
    if (game?.gameUrn?.gameTypeId !== "6" || !Number.isInteger(total) || total < 1
      || puzzle.solution?.length !== total || new Set(puzzle.solution).size !== total
      || puzzle.solution.some((cell) => !Number.isInteger(cell) || cell < 0 || cell >= total)) {
      throw new Error("Zip delivered an incomplete solution.");
    }
    return completedSave(game, template, "zipGamePathBinding", puzzle.solution.map(String), elapsedMs);
  }

  function patchesSave(game, template, elapsedMs) {
    const puzzle = game?.puzzle?.patchesGamePuzzle;
    const total = puzzle?.gridRows * puzzle?.gridCols;
    const cells = puzzle?.solution?.flatMap((region) => region.cellIdxes);
    if (game?.gameUrn?.gameTypeId !== "8" || !Number.isInteger(total) || total < 1
      || !cells || cells.length !== total || new Set(cells).size !== total
      || cells.some((cell) => !Number.isInteger(cell) || cell < 0 || cell >= total)) {
      throw new Error("Patches delivered an incomplete solution.");
    }
    return completedSave(game, template, "patchesBoardStateBinding",
      puzzle.solution.map((region) => region.cellIdxes.join("_")), elapsedMs);
  }

  function wendSave(game, template, elapsedMs) {
    const puzzle = game?.puzzle?.wendGamePuzzle;
    const paths = puzzle?.solutionWords?.map((word) => word.sequencingIndex);
    const cells = paths?.flat();
    const letters = puzzle?.puzzleLetters;
    if (game?.gameUrn?.gameTypeId !== "4" || !letters || !cells
      || cells.length !== letters.filter(Boolean).length || new Set(cells).size !== cells.length
      || cells.some((cell) => !Number.isInteger(cell) || !letters[cell])) {
      throw new Error("Wend delivered an incomplete solution.");
    }
    return completedSave(game, template, "wendBoardStateBinding",
      paths.map((path) => path.join("_")), elapsedMs);
  }


  function sumbreakSave(game, template, elapsedMs) {
    const puzzle = game?.puzzle?.numoGamePuzzle;
    if (game?.gameUrn?.gameTypeId !== "9" || !puzzle) throw new Error("Sumbreak puzzle data is unavailable.");
    const board = solveSumbreak(puzzle);
    return completedSave(game, template, "numoBoardStateBinding", board, elapsedMs);
  }

  function sumbreakCell(cell) {
    if (cell?.cellType === "NumoCellType_EMPTY") return "E";
    if (cell?.cellType === "NumoCellType_NUMBER" && Number.isSafeInteger(cell.number) && cell.number >= 1) return `N${cell.number}`;
    const wildcard = cell?.wildcard;
    if (cell?.cellType === "NumoCellType_WILDCARD" && Number.isSafeInteger(wildcard?.operand)) {
      if (wildcard.operation === "NumoWildcardOperation_MULTIPLY") return `M${wildcard.operand}`;
      if (wildcard.operation === "NumoWildcardOperation_ADD") return `A${wildcard.operand}`;
    }
    throw new Error("Sumbreak delivered an invalid cell.");
  }

  function mergedSumbreakCell(source, destination) {
    const sourceNumber = source.startsWith("N") ? Number(source.slice(1)) : null;
    const destinationNumber = destination.startsWith("N") ? Number(destination.slice(1)) : null;
    if (sourceNumber !== null && destinationNumber !== null) {
      return sourceNumber === destinationNumber ? sourceNumber + destinationNumber : null;
    }
    const wildcard = sourceNumber !== null ? destination : source;
    const number = sourceNumber !== null ? sourceNumber : destinationNumber;
    if (number === null || !(wildcard.startsWith("M") || wildcard.startsWith("A"))) return null;
    const operand = Number(wildcard.slice(1));
    const result = wildcard.startsWith("M") ? number * operand : number + operand;
    return Number.isSafeInteger(result) && result >= 1 ? result : null;
  }

  function sumbreakOddPart(value) {
    let n = value;
    while (n > 0 && n % 2 === 0) n /= 2;
    return n;
  }

  function solveSumbreak(puzzle) {
    const rows = puzzle.gridRows;
    const width = puzzle.gridCols;
    if (!Number.isInteger(rows) || rows < 1 || !Number.isInteger(width) || width < 1
      || !Array.isArray(puzzle.cells) || puzzle.cells.length !== rows * width) {
      throw new Error("Sumbreak delivered invalid board dimensions.");
    }
    const n = rows * width;
    const initial = puzzle.cells.map(sumbreakCell);
    const neighbors = Array.from({ length: n }, (_, index) => {
      const list = [];
      if (index - width >= 0) list.push(index - width);
      if (index + width < n) list.push(index + width);
      if (index % width > 0) list.push(index - 1);
      if ((index + 1) % width > 0) list.push(index + 1);
      return list;
    });

    function analyzeSumbreakGraph(cells, occupiedCount) {
      let start = -1;
      for (let i = 0; i < n; i += 1) {
        if (cells[i] !== "E") {
          start = i;
          break;
        }
      }
      if (start === -1) return null;
      const disc = new Int32Array(n).fill(-1);
      const low = new Int32Array(n);
      const isCut = new Uint8Array(n);
      let timer = 0;

      function dfs(u, parent) {
        disc[u] = timer;
        low[u] = timer;
        timer += 1;
        let children = 0;
        for (const v of neighbors[u]) {
          if (cells[v] === "E") continue;
          if (disc[v] === -1) {
            children += 1;
            dfs(v, u);
            if (low[v] < low[u]) low[u] = low[v];
            if (parent !== -1 && low[v] >= disc[u]) isCut[u] = 1;
          } else if (v !== parent && disc[v] < low[u]) {
            low[u] = disc[v];
          }
        }
        if (parent === -1 && children > 1) isCut[u] = 1;
      }

      dfs(start, -1);
      return timer === occupiedCount ? isCut : null;
    }

    const deadline = Date.now() + 8000;
    const memo = new Set();
    let nodes = 0;

    function search(cells, occupied) {
      nodes += 1;
      if ((nodes & 1023) === 0 && Date.now() > deadline) throw new Error("Sumbreak solver could not find a solution quickly enough.");
      if (occupied === 1) {
        const last = cells.find((cell) => cell !== "E");
        return last?.startsWith("N") ? [] : null;
      }
      const key = cells.join(",");
      if (memo.has(key)) return null;

      let minVal = Infinity;
      let numCount = 0;
      let wildCount = 0;
      let allStrictlyInc = true;
      let hasOddChangingWild = false;
      let firstOdd = 0;
      let sameOdd = true;
      let scaledSum = 0n;

      for (let i = 0; i < n; i += 1) {
        const cell = cells[i];
        if (cell === "E") continue;
        if (cell.startsWith("N")) {
          const value = Number(cell.slice(1));
          numCount += 1;
          if (value < minVal) minVal = value;
          const odd = sumbreakOddPart(value);
          if (firstOdd === 0) firstOdd = odd;
          else if (odd !== firstOdd) sameOdd = false;
          if (sameOdd) scaledSum += BigInt(value / firstOdd);
        } else {
          wildCount += 1;
          const operand = Number(cell.slice(1));
          if (cell.startsWith("M")) {
            if (operand <= 1) allStrictlyInc = false;
            if (sumbreakOddPart(operand) !== 1) hasOddChangingWild = true;
          } else {
            if (operand <= 0) allStrictlyInc = false;
            hasOddChangingWild = true;
          }
        }
      }

      if (numCount === 0) {
        memo.add(key);
        return null;
      }
      if (!hasOddChangingWild && !sameOdd) {
        memo.add(key);
        return null;
      }
      if (wildCount === 0 && (scaledSum === 0n || (scaledSum & (scaledSum - 1n)) !== 0n)) {
        memo.add(key);
        return null;
      }

      const isCut = analyzeSumbreakGraph(cells, occupied);
      if (!isCut) {
        memo.add(key);
        return null;
      }

      if (wildCount === 0) {
        const minStr = `N${minVal}`;
        const seen = new Uint8Array(n);
        for (let i = 0; i < n; i += 1) {
          if (cells[i] !== minStr || seen[i]) continue;
          let compSize = 0;
          const stack = [i];
          seen[i] = 1;
          while (stack.length) {
            const u = stack.pop();
            compSize += 1;
            for (const v of neighbors[u]) {
              if (cells[v] === minStr && !seen[v]) {
                seen[v] = 1;
                stack.push(v);
              }
            }
          }
          if (compSize % 2 !== 0) {
            memo.add(key);
            return null;
          }
        }
      }

      const moves = [];
      if (allStrictlyInc) {
        const minStr = `N${minVal}`;
        let bestMoves = null;
        for (let u = 0; u < n; u += 1) {
          if (cells[u] !== minStr) continue;
          const uMoves = [];
          for (const v of neighbors[u]) {
            if (cells[v] === "E") continue;
            const merged = mergedSumbreakCell(cells[u], cells[v]);
            if (merged === null) continue;
            if (!isCut[u]) uMoves.push({ source: u, destination: v, merged });
            if (!isCut[v]) uMoves.push({ source: v, destination: u, merged });
          }
          if (uMoves.length === 0) {
            memo.add(key);
            return null;
          }
          if (bestMoves === null || uMoves.length < bestMoves.length) {
            bestMoves = uMoves;
          }
        }
        moves.push(...bestMoves);
      } else {
        for (let u = 0; u < n; u += 1) {
          if (cells[u] === "E" || isCut[u]) continue;
          for (const v of neighbors[u]) {
            if (cells[v] === "E") continue;
            const merged = mergedSumbreakCell(cells[u], cells[v]);
            if (merged !== null) moves.push({ source: u, destination: v, merged });
          }
        }
      }

      moves.sort((a, b) => {
        const aPair = cells[a.source].startsWith("N") && cells[a.destination].startsWith("N");
        const bPair = cells[b.source].startsWith("N") && cells[b.destination].startsWith("N");
        return (aPair === bPair ? 0 : aPair ? -1 : 1) || a.merged - b.merged;
      });
      for (const move of moves) {
        const next = cells.slice();
        next[move.source] = "E";
        next[move.destination] = `N${move.merged}`;
        const solution = search(next, occupied - 1);
        if (solution) return [move, ...solution];
      }
      memo.add(key);
      return null;
    }

    const occupied = initial.reduce((count, cell) => count + (cell === "E" ? 0 : 1), 0);
    const solution = search(initial, occupied);
    if (!solution) throw new Error("Sumbreak board has no solution the solver could find.");
    const cells = initial.slice();
    for (const move of solution) {
      cells[move.source] = "E";
      cells[move.destination] = `N${move.merged}`;
    }
    return cells.map((cell) => cell === "E" ? "EMPTY" : cell.slice(1));
  }

  function completedSave(game, template, boardKey, board, elapsedMs) {
    const body = JSON.parse(JSON.stringify(template));
    const payload = body.requestedArguments?.payload;
    if (body.requestId !== "updateGameState"
      || payload?.gameTypeId !== game.gameUrn.gameTypeId) {
      throw new Error("Captured request does not belong to this game.");
    }
    if (payload?.isZipTwoPuzzlesStart === true
      || (payload?.playRecord?.key && payload.playRecord.key !== boardKey)) {
      throw new Error("Captured request does not bind this game's board state.");
    }
    for (const states of [body.states, body.requestedArguments.states]) {
      if (!Array.isArray(states)) throw new Error("Captured request has no state bindings.");
      const values = new Map(states.map((entry) => [entry.key, entry]));
      if (String(values.get("gameBoardPuzzleId")?.value?.value) !== String(game.gameUrn.puzzleId)) {
        throw new Error("Captured request belongs to another puzzle.");
      }
      if (!values.has("gameBoardHasWon") || !values.has(boardKey)) {
        throw new Error("Captured request is missing board state.");
      }
      values.get("gameBoardHasWon").value = true;
      values.get(boardKey).value = board.slice();
      // SDUI uses milliseconds, unlike the Voyager save's seconds.
      if (Number.isFinite(elapsedMs)) {
        const time = values.get("gameBoardTimeElapsed");
        if (!time?.value || time.value.type !== "bigint") throw new Error("Missing elapsed-time binding.");
        time.value.value = String(Math.max(2000, Math.round(elapsedMs)));
      }
    }
    return body;
  }

  function sduiResponse(text) {
    for (const line of text.split("\n")) {
      if (!line.startsWith("0:")) continue;
      const payload = JSON.parse(line.slice(2));
      if (!payload.response || !Array.isArray(payload.response.errors)) break;
      if (payload.response.errors.length) throw new Error("LinkedIn rejected the game save.");
      const actions = payload.response.completionAction?.actions || [];
      const resultsPath = actions.map((action) => action.value?.content?.url?.urlValue?.url)
        .find((url) => /^\/games\/[a-z-]+\/results\/?$/.test(url));
      if (!resultsPath) throw new Error("LinkedIn did not confirm game completion.");
      return resultsPath;
    }
    throw new Error("LinkedIn returned an unrecognized save response.");
  }


  function gameUrn(sources, gameId) {
    for (const source of sources) {
      for (const match of source.matchAll(/urn:li:fsd_game:\([^)]+,\d+,-?\d+\)/g)) {
        if (gameId && match[0].includes(`,${gameId},`)) return match[0];
      }
    }
    return null;
  }

  function crossclimbState(rungs) {
    const ordered = rungs.slice().sort((a, b) => a.solutionRungIndex - b.solutionRungIndex);
    if (ordered.length < 3 || ordered.some((rung, index) => rung.solutionRungIndex !== index || !rung.word)) {
      throw new Error("Crossclimb delivered an incomplete ladder.");
    }
    return { crossClimbGameState: ordered.map((rung) => ({
      solutionRungIndex: rung.solutionRungIndex, clue: rung.clue,
      word: rung.word.toLowerCase(), guess: rung.word.toUpperCase().split("").join("&-*"),
    })) };
  }

  function sudokuState(puzzle) {
    const size = puzzle.gridRowSize;
    if (!Number.isInteger(size) || puzzle.gridColSize !== size
      || puzzle.solution?.length !== size * size || !Array.isArray(puzzle.presetCellIdxes)
      || puzzle.solution.some((value) => !Number.isInteger(value) || value < 1 || value > size)) {
      throw new Error("Mini Sudoku delivered an incomplete solution.");
    }
    return { miniSudokuGameState: puzzle.solution.flatMap((value, index) =>
      puzzle.presetCellIdxes.includes(index) ? [] : [{ cellIdx: index, cellContentUnion: { cellValue: value } }]) };
  }

  function voyagerSave(game, urn, queryId, state, elapsedMs) {
    const ids = { pinpoint: "1", crossclimb: "2", "mini-sudoku": "7" };
    if (!ids[game] || gameUrn([urn], ids[game]) !== urn || !queryId) throw new Error("Invalid game save identity.");
    const record = { gamePlayState: "END_SOLVED", gameStateUnion: state,
      completionAttributes: { isMistakeFree: true } };
    if (game !== "pinpoint") Object.assign(record, {
      timeElapsed: Math.max(2, Math.round(elapsedMs / 1000)), isFlawless: true,
      completionAttributes: { isHintFree: true, isMistakeFree: true },
    });
    return { variables: { entity: { entity: { gameStoredRecord: record }, resourceKey: urn } },
      queryId, includeWebMetadata: true };
  }

  function voyagerResponse(payload, urn) {
    if (payload?.errors?.length || payload?.data?.errors?.length
      || payload?.data?.data?.errors?.length
      || payload?.data?.data?.updateIdentityDashGames?.resourceKey !== urn) {
      throw new Error("LinkedIn did not confirm this game's save.");
    }
  }

  const api = { queensSave, tangoSave, zipSave, patchesSave, wendSave, sumbreakSave, sduiResponse, gameUrn, crossclimbState, sudokuState, voyagerSave, voyagerResponse };
  root.LinkedInGameRequests = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis);
