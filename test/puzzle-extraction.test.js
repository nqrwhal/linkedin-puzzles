const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const source = fs.readFileSync(require.resolve('../src/background.js'), 'utf8');
const fn = source.slice(source.indexOf('function capturePageGame('), source.indexOf('\n// Compile only'));

function loadCapture(boards) {
  const context = vm.createContext({ document: { querySelectorAll: () => boards } });
  vm.runInContext(`${fn}\nthis.capturePageGame = capturePageGame;`, context);
  return context.capturePageGame;
}

function deepFiber(game, depth) {
  let fiber = { memoizedProps: { game } };
  for (let index = 0; index < depth; index += 1) fiber = { memoizedProps: {}, return: fiber };
  return fiber;
}

test('puzzle extraction checks every board and the full React ancestry', () => {
  const game = { gameUrn: { gameTypeId: '9' }, puzzle: { numoGamePuzzle: {} }, time: 12n };
  const shallow = { __reactFiber$test: { memoizedProps: {} } };
  const deep = { __reactFiber$test: deepFiber(game, 40) };
  const capturePageGame = loadCapture([shallow, deep]);
  assert.equal(JSON.stringify(capturePageGame('sumbreak')), JSON.stringify({
    gameUrn: { gameTypeId: '9' }, puzzle: { numoGamePuzzle: {} }, time: '12',
  }));
});
