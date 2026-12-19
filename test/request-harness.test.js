const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
test("capture correlates save responses and omits unrelated requests and credentials", async () => {
  let onEvent;
  const event = () => ({ addListener() {} });
  const context = vm.createContext({
    URL, console: { log() {} }, setTimeout: () => 1, clearTimeout() {},
    chrome: {
      runtime: { onMessage: event() }, tabs: { onRemoved: event(), onUpdated: event() },
      storage: { session: { set: async () => {}, get: async () => ({}) } },
      debugger: {
        onDetach: event(), onEvent: { addListener(fn) { onEvent = fn; } },
        sendCommand: async () => ({ body: '{"data":{"gameStoredRecord":{"gamePlayState":"END_SOLVED"}}}' }),
      },
    },
  });
  vm.runInContext(fs.readFileSync(require.resolve("../src/background.js"), "utf8"), context);
  const source = { tabId: 10 };
  await onEvent(source, "Network.requestWillBeSent", {
    requestId: "unrelated", request: { url: "https://www.linkedin.com/messaging", postData: '{"text":"private"}' },
  });
  await onEvent(source, "Network.requestWillBeSent", {
    requestId: "save", request: {
      method: "POST", url: "https://www.linkedin.com/voyager/api/graphql?queryId=test&token=secret",
      postData: '{"gameStoredRecord":{},"csrfToken":"secret","resourceKey":"urn:li:fsd_game:(123,1,857)"}',
    },
  });
  await onEvent(source, "Network.responseReceived", { requestId: "save", response: { status: 200 } });
  await onEvent(source, "Network.loadingFinished", { requestId: "save" });
  const log = await context.capturedRequests(10);
  assert.equal(log.length, 3);
  assert.ok(log.every((entry) => entry.requestId === "save"));
  assert.equal(log[1].status, 200);
  assert.match(log[2].postData, /END_SOLVED/);
  assert.doesNotMatch(JSON.stringify(log), /secret|private|123/);
  await onEvent({ tabId: 11 }, "Network.requestWillBeSent", {
    requestId: "sdui-save", request: {
      method: "POST", url: "https://www.linkedin.com/flagship-web/rsc-action/actions/server-request?sduiid=updateGameState&parentSpanId=private&token=secret",
      postData: '{"requestId":"updateGameState"}',
      headers: { cookie: "private", "csrf-token": "secret" },
    },
  });
  const sduiLog = await context.capturedRequests(11);
  assert.equal(sduiLog.length, 1);
  assert.equal(sduiLog[0].url, "https://www.linkedin.com/flagship-web/rsc-action/actions/server-request?sduiid=updateGameState");
  assert.doesNotMatch(JSON.stringify(sduiLog), /secret|private|parentSpanId|headers/);
});

test("save contract capture ignores Zip intro save without overwriting a valid board contract", async () => {
  let onEvent;
  const event = () => ({ addListener() {} });
  const context = vm.createContext({
    URL, console: { log() {} }, setTimeout: () => 1, clearTimeout() {},
    chrome: {
      runtime: { onMessage: event() }, tabs: { onRemoved: event(), onUpdated: event() },
      storage: { session: { set: async () => {}, get: async () => ({}) } },
      debugger: {
        onDetach: event(), onEvent: { addListener(fn) { onEvent = fn; } },
        sendCommand: async () => ({ body: "{}" }),
      },
    },
  });
  vm.runInContext(fs.readFileSync(require.resolve("../src/background.js"), "utf8"), context);
  const introBody = {
    requestId: "updateGameState",
    requestedArguments: {
      payload: {
        gameTypeId: "6",
        isZipTwoPuzzlesStart: true,
        playRecord: { key: "zip-intro-empty-daily-record", namespace: "MemoryNamespace" },
      },
    },
  };
  const validBody = {
    requestId: "updateGameState",
    requestedArguments: {
      payload: {
        gameTypeId: "6",
        isZipTwoPuzzlesStart: false,
        playRecord: { key: "zipGamePathBinding", namespace: "MemoryNamespace" },
      },
    },
  };
  const url = "https://www.linkedin.com/flagship-web/rsc-action/actions/server-request?sduiid=updateGameState";
  await onEvent({ tabId: 12 }, "Network.requestWillBeSent", {
    requestId: "zip-intro-1", request: { method: "POST", url, postData: JSON.stringify(introBody) },
  });
  assert.equal(vm.runInContext("saveContracts.get(12)", context), undefined);
  assert.equal((await context.capturedRequests(12)).length, 1);

  await onEvent({ tabId: 12 }, "Network.requestWillBeSent", {
    requestId: "zip-valid", request: { method: "POST", url, postData: JSON.stringify(validBody) },
  });
  assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext("saveContracts.get(12)", context))), validBody);

  await onEvent({ tabId: 12 }, "Network.requestWillBeSent", {
    requestId: "zip-intro-2", request: { method: "POST", url, postData: JSON.stringify(introBody) },
  });
  assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext("saveContracts.get(12)", context))), validBody);
  assert.equal((await context.capturedRequests(12)).length, 3);
});

