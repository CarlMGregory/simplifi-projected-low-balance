"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const { balancesVisible, copySummary, minimum, readSnapshot } = require("./low-balance.js");

test("only accepts an unmasked sidebar total with a privacy control", () => {
  const total = { innerText: "All Accounts\n$1,234.56", checkVisibility: () => true };
  const elements = new Map([
    ['#account-drawer button[aria-label="Privacy Mode"]', {}],
    ['#account-drawer [id="All Accounts-0"]', total]
  ]);
  const document = { querySelector: selector => elements.get(selector) };
  assert.equal(balancesVisible(document), true);
  for (const text of ["All Accounts***", "All Accounts", "All Accounts $***.**", "Loading"]) {
    total.innerText = text;
    assert.equal(balancesVisible(document), false);
  }
  total.innerText = "All Accounts -$12.34";
  assert.equal(balancesVisible(document), true);
  total.checkVisibility = () => false;
  assert.equal(balancesVisible(document), false);
  total.checkVisibility = () => true;
  elements.delete('#account-drawer button[aria-label="Privacy Mode"]');
  assert.equal(balancesVisible(document), false);
});

test("copies the complete projected-low line and reports success accessibly", async () => {
  const button = {
    attributes: {},
    setAttribute(name, value) {
      this.attributes[name] = value;
    }
  };
  let copiedText = "";
  await copySummary("Projected daily low: $1,944.14 on March 4, 2027", button, {
    async writeText(text) {
      copiedText = text;
    }
  });
  assert.equal(copiedText, "Projected daily low: $1,944.14 on March 4, 2027");
  assert.equal(button.attributes["aria-label"], "Copied projected daily low");
  assert.equal(button.attributes["data-copy-state"], "copied");
});

test("shows an accessible failure state when clipboard writing is denied", async () => {
  const button = {
    attributes: {},
    setAttribute(name, value) {
      this.attributes[name] = value;
    }
  };
  const originalError = console.error;
  const reportedErrors = [];
  console.error = (...args) => reportedErrors.push(args);
  try {
    await copySummary("Projected daily low: $1,944.14 on March 4, 2027", button, {
      async writeText() {
        throw new Error("Clipboard permission denied");
      }
    });
  } finally {
    console.error = originalError;
  }
  assert.equal(button.attributes["aria-label"], "Could not copy projected daily low");
  assert.equal(button.attributes["data-copy-state"], "error");
  assert.equal(reportedErrors.length, 1);
  assert.match(reportedErrors[0][0], /Could not copy projected daily low/);
});

test("places and keeps the summary between the chart and upcoming transactions", () => {
  const children = [];
  let update;
  const root = {
    parentElement: {},
    after(element) {
      children.splice(children.indexOf(this) + 1, 0, element);
      element.isConnected = true;
    }
  };
  const upcoming = {};
  children.push(root, upcoming);
  const document = {
    hidden: false,
    addEventListener() {},
    querySelector(selector) {
      if (selector === "#projectedBalancesRoot") return root;
      if (selector === "#dropdown-date-range-button") return {};
      return null;
    },
    createElement() {
      const element = {
        isConnected: false,
        setAttribute() {},
        remove() {
          children.splice(children.indexOf(this), 1);
          this.isConnected = false;
        },
        get previousElementSibling() {
          return children[children.indexOf(this) - 1] || null;
        }
      };
      return element;
    }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve("./low-balance.js"), "utf8"), {
    document,
    location: { pathname: "/transactions" },
    window: { addEventListener() {}, setInterval(callback) { update = callback; } }
  });
  const panel = children[1];
  assert.equal(panel.className, "simplifi-projected-low");
  assert.deepEqual(children, [root, panel, upcoming]);
  update();
  assert.deepEqual(children, [root, panel, upcoming]);
});

function fixture() {
  const today = new Date(2026, 0, 1);
  const accountId = "synthetic-account";
  const points = Array.from({ length: 366 }, (_, i) => {
    const date = new Date(2026, 0, 1 + i);
    const iso = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-` +
      String(date.getDate()).padStart(2, "0");
    return { date: iso, balance: i === 9 ? -12.34 : i === 40 ? -100 : 100 + i };
  });
  const data = points.map(point => ({
    accountId,
    value: [new Date(`${point.date}T00:00:00`).getTime(), point.balance]
  }));
  const line = { type: "line", data };
  const zoom = { startValue: today.getTime(), endValue: new Date(2026, 0, 31).getTime() };
  const chart = { series: [{}, line, {}, {}], dataZoom: [zoom] };
  return {
    today,
    snapshot: {
      accountId,
      routeId: accountId,
      selectedIds: { size: 1, includes: id => id === accountId },
      range: "thirty",
      label: "Next 1 month",
      points,
      option: chart,
      rendered: structuredClone(chart)
    }
  };
}

test("finds the earliest lowest daily balance inside the selected window", () => {
  const { today, snapshot } = fixture();
  snapshot.points[10].balance = -12.34;
  snapshot.option.series[1].data[10].value[1] = -12.34;
  snapshot.rendered.series[1].data[10].value[1] = -12.34;
  assert.deepEqual(minimum(snapshot, today), { date: "2026-01-10", balance: -12.34 });
});

test("uses the three-month window without including later lower balances", () => {
  const { today, snapshot } = fixture();
  snapshot.range = "ninety";
  snapshot.label = "Next 3 months";
  const end = new Date(2026, 0, 91).getTime();
  snapshot.option.dataZoom[0].endValue = end;
  snapshot.rendered.dataZoom[0].endValue = end;
  snapshot.points[91].balance = -1000;
  snapshot.option.series[1].data[91].value[1] = -1000;
  snapshot.rendered.series[1].data[91].value[1] = -1000;
  assert.deepEqual(minimum(snapshot, today), { date: "2026-02-10", balance: -100 });
});

test("rejects account, selector, and chart mismatches", () => {
  for (const change of [
    s => { s.routeId = "different"; },
    s => { s.selectedIds = { size: 2, includes: () => true }; },
    s => { s.label = "Next 12 months"; },
    s => { s.rendered.series[1].data[9].value[1] = 123; },
    s => { s.rendered.dataZoom[0].endValue += 1; },
    s => { s.points[9].date = "2026-01-11"; }
  ]) {
    const { today, snapshot } = fixture();
    change(snapshot);
    assert.equal(minimum(snapshot, today), null);
  }
});

test("accepts charts with different numbers of series when the daily line matches", () => {
  for (const count of [3, 5]) {
    const { today, snapshot } = fixture();
    snapshot.option.series.length = 2;
    snapshot.rendered.series.length = 2;
    while (snapshot.option.series.length < count) {
      snapshot.option.series.push({});
      snapshot.rendered.series.push({});
    }
    assert.deepEqual(minimum(snapshot, today), { date: "2026-01-10", balance: -12.34 });
    snapshot.rendered.series.pop();
    assert.equal(minimum(snapshot, today), null);
  }
});

test("rejects incomplete data and an incorrect zoom window", () => {
  const incomplete = fixture();
  incomplete.snapshot.points = incomplete.snapshot.points.slice(0, 30);
  assert.equal(minimum(incomplete.snapshot, incomplete.today), null);
  const wrongWindow = fixture();
  wrongWindow.snapshot.option.dataZoom[0].endValue = new Date(2026, 1, 1).getTime();
  wrongWindow.snapshot.rendered.dataZoom[0].endValue = new Date(2026, 1, 1).getTime();
  assert.equal(minimum(wrongWindow.snapshot, wrongWindow.today), null);
});

test("reads the matching chart tree and rejects stale or unrelated charts", () => {
  const { today, snapshot } = fixture();
  const hooks = Array.from({ length: 49 }, () => ({ memoizedState: null, next: null }));
  for (let i = 0; i < hooks.length - 1; i++) hooks[i].next = hooks[i + 1];
  const instance = { getDom: () => "chart-dom", getOption: () => snapshot.rendered };
  hooks[1].memoizedState = { current: { withChart: callback => callback(instance) } };
  hooks[44].memoizedState = [{ accountId: snapshot.accountId, futurePoints: snapshot.points }];
  hooks[48].memoizedState = [snapshot.option, []];
  const component = { memoizedProps: { accountIds: snapshot.selectedIds, dateRange: "thirty" },
    memoizedState: hooks[0] };
  const root = {
    "__reactFiber$test": { return: component },
    querySelector: () => ({}),
    contains: dom => dom === "chart-dom"
  };
  const button = {
    "__reactFiber$test": { memoizedProps: { value: "thirty", options: [{ value: "thirty", label: "Next 1 month" }] } },
    textContent: "Next 1 month"
  };
  const location = { href: "https://simplifi.quicken.com/transactions?displayNode=synthetic-account" };
  assert.deepEqual(minimum(readSnapshot(root, button, location, today), today), { date: "2026-01-10", balance: -12.34 });
  component.alternate = { memoizedProps: component.memoizedProps, memoizedState: component.memoizedState };
  component.memoizedProps = { ...component.memoizedProps, dateRange: "oneEighty" };
  assert.deepEqual(minimum(readSnapshot(root, button, location, today), today), { date: "2026-01-10", balance: -12.34 });
  component.memoizedProps = component.alternate.memoizedProps;
  const staleHooks = hooks.map(hook => ({ memoizedState: hook.memoizedState, next: null }));
  for (let i = 0; i < staleHooks.length - 1; i++) staleHooks[i].next = staleHooks[i + 1];
  const staleOption = structuredClone(snapshot.option);
  staleOption.dataZoom[0].endValue = new Date(2026, 1, 1).getTime();
  staleHooks[48].memoizedState = [staleOption, []];
  component.memoizedState = staleHooks[0];
  assert.deepEqual(minimum(readSnapshot(root, button, location, today), today), { date: "2026-01-10", balance: -12.34 });
  component.alternate = null;
  assert.equal(readSnapshot(root, button, location, today), null);
  component.memoizedState = hooks[0];
  instance.getDom = () => "other-chart";
  assert.equal(readSnapshot(root, button, location, today), null);
});
