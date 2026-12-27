(function () {
  "use strict";

  const ranges = {
    fourteen: ["Next 2 weeks", 14],
    thirty: ["Next 1 month", 30],
    sixty: ["Next 2 months", 60],
    ninety: ["Next 3 months", 90],
    oneEighty: ["Next 6 months", 180],
    threeSixtyFive: ["Next 12 months", 365]
  };

  function localDay(date) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
  }

  function addDays(date, days) {
    const result = localDay(date);
    result.setDate(result.getDate() + days);
    return result;
  }

  function dateText(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function minimum(snapshot, today) {
    const { accountId, selectedIds, routeId, range, label, points, option, rendered } = snapshot;
    const expected = ranges[range];
    if (!expected || label !== expected[0] || !accountId || String(accountId) !== routeId ||
        !selectedIds || selectedIds.size !== 1 || typeof selectedIds.includes !== "function" ||
        !selectedIds.includes(accountId) || !Array.isArray(points) || !points.length ||
        !option || !rendered || !Array.isArray(option.series) || !Array.isArray(rendered.series) ||
        option.series.length < 2 || rendered.series.length !== option.series.length) return null;

    const line = option.series[1];
    const actualLine = rendered.series[1];
    const zoom = option.dataZoom && option.dataZoom[0];
    const actualZoom = rendered.dataZoom && rendered.dataZoom[0];
    if (!line || line.type !== "line" || !actualLine || actualLine.type !== "line" ||
        !Array.isArray(line.data) || !Array.isArray(actualLine.data) ||
        line.data.length !== points.length || actualLine.data.length !== points.length ||
        !zoom || !actualZoom || !Number.isFinite(zoom.startValue) || !Number.isFinite(zoom.endValue) ||
        zoom.startValue !== actualZoom.startValue || zoom.endValue !== actualZoom.endValue) return null;

    const start = localDay(today);
    let lowest = null;
    for (let i = 0; i < points.length; i++) {
      const point = points[i];
      const graphPoint = line.data[i];
      const actualPoint = actualLine.data[i];
      const date = addDays(start, i);
      if (!point || point.date !== dateText(date) || !Number.isFinite(point.balance) ||
          !graphPoint || graphPoint.accountId !== accountId || !Array.isArray(graphPoint.value) ||
          graphPoint.value[0] !== date.getTime() || graphPoint.value[1] !== point.balance ||
          !actualPoint || actualPoint.accountId !== accountId || !Array.isArray(actualPoint.value) ||
          actualPoint.value[0] !== graphPoint.value[0] || actualPoint.value[1] !== point.balance) return null;
      const inWindow = graphPoint.value[0] >= zoom.startValue && graphPoint.value[0] <= zoom.endValue;
      if (inWindow !== (i <= expected[1])) return null;
      if (inWindow && (!lowest || point.balance < lowest.balance)) {
        lowest = { date: point.date, balance: point.balance };
      }
    }
    return points.length > expected[1] ? lowest : null;
  }

  function fiberOf(element) {
    const key = Object.keys(element).find(name => name.startsWith("__reactFiber$"));
    return key ? element[key] : null;
  }

  function readSnapshot(root, button, location, today = new Date()) {
    const rootFiber = fiberOf(root);
    const buttonFiber = fiberOf(button);
    if (!rootFiber || !buttonFiber || !root.querySelector("canvas")) return null;

    let selector = buttonFiber;
    while (selector && !(selector.memoizedProps && Array.isArray(selector.memoizedProps.options))) {
      selector = selector.return;
    }
    const component = rootFiber.return;
    // React keeps alternate trees; only use one that matches the visible selector and rendered chart.
    for (const candidateSelector of [selector, selector && selector.alternate]) {
      const selectorProps = candidateSelector && candidateSelector.memoizedProps;
      if (!selectorProps || !Array.isArray(selectorProps.options)) continue;
      const selectedRange = selectorProps.value;
      const selectedOption = selectorProps.options.find(item => item.value === selectedRange);
      if (!selectedOption || selectedOption.label !== button.textContent.trim()) continue;

      for (const candidate of [component, component && component.alternate]) {
        const props = candidate && candidate.memoizedProps;
        if (!props || props.dateRange !== selectedRange) continue;
        const hooks = [];
        for (let hook = candidate.memoizedState; hook && hooks.length < 50; hook = hook.next) {
          hooks.push(hook.memoizedState);
        }
        const chart = hooks[1] && hooks[1].current;
        const datasets = hooks[44];
        const option = hooks[48] && hooks[48][0];
        if (!chart || typeof chart.withChart !== "function" || !Array.isArray(datasets) ||
            datasets.length !== 1 || !datasets[0]) continue;

        let rendered = null;
        chart.withChart(instance => {
          if (instance && typeof instance.getDom === "function" && root.contains(instance.getDom()) &&
              typeof instance.getOption === "function") rendered = instance.getOption();
        });

        const snapshot = {
          accountId: datasets[0].accountId,
          selectedIds: props.accountIds,
          routeId: new URL(location.href).searchParams.get("displayNode"),
          range: selectedRange,
          label: button.textContent.trim(),
          points: datasets[0].futurePoints,
          option,
          rendered
        };
        if (minimum(snapshot, today)) return snapshot;
      }
    }
    return null;
  }

  function balancesVisible(document) {
    const toggle = document.querySelector('#account-drawer button[aria-label="Privacy Mode"]');
    const total = document.querySelector('#account-drawer [id="All Accounts-0"]');
    // Privacy Mode replaces the sidebar amount with "***". The eye icon no longer has a test ID.
    if (!toggle || !total || !total.checkVisibility?.({ visibilityProperty: true, opacityProperty: true })) return false;
    return /^All Accounts\s*-?\$(?:\d+|\d{1,3}(?:,\d{3})+)\.\d{2}$/.test(total.innerText.trim());
  }

  async function copySummary(text, button, clipboard = navigator.clipboard) {
    try {
      await clipboard.writeText(text);
      button.setAttribute("aria-label", "Copied projected daily low");
      button.title = "Copied";
      button.setAttribute("data-copy-state", "copied");
    } catch (error) {
      console.error("Could not copy projected daily low.", error);
      button.setAttribute("aria-label", "Could not copy projected daily low");
      button.title = "Copy failed";
      button.setAttribute("data-copy-state", "error");
    }
  }

  function createCopyButton(text) {
    const button = document.createElement("button");
    button.className = "simplifi-projected-low-copy";
    button.type = "button";
    button.title = "Copy projected daily low";
    button.setAttribute("aria-label", "Copy projected daily low");

    const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    icon.setAttribute("viewBox", "0 0 24 24");
    icon.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M8 8V4h12v12h-4M4 8h12v12H4z");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    path.setAttribute("stroke-width", "2");
    icon.append(path);
    button.append(icon);

    button.addEventListener("click", event => {
      event.stopPropagation();
      button.setAttribute("aria-label", "Copy projected daily low");
      button.title = "Copy projected daily low";
      button.removeAttribute("data-copy-state");
      copySummary(text, button);
    });
    return button;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { balancesVisible, copySummary, minimum, readSnapshot };
    return;
  }

  let panel = null;
  let previous = "";
  let stable = 0;
  let renderedLine = "";
  let suspendedUntil = 0;
  const unavailable = "Projected low unavailable. Waiting for a verified chart.";

  function clear() {
    previous = "";
    stable = 0;
    renderedLine = "";
    if (panel) panel.textContent = unavailable;
  }

  function invalidate(event) {
    if (event.target?.closest?.(".simplifi-projected-low-copy")) return;
    suspendedUntil = Date.now() + 700;
    clear();
  }

  document.addEventListener("pointerdown", invalidate, true);
  document.addEventListener("keydown", invalidate, true);
  document.addEventListener("visibilitychange", invalidate);
  window.addEventListener("popstate", invalidate);

  function update() {
    const root = document.querySelector("#projectedBalancesRoot");
    const button = document.querySelector("#dropdown-date-range-button");
    if (!root || !button || !root.parentElement || location.pathname !== "/transactions") {
      if (panel) panel.remove();
      panel = null;
      previous = "";
      stable = 0;
      return;
    }
    if (!panel || !panel.isConnected || panel.previousElementSibling !== root) {
      if (panel) panel.remove();
      panel = document.createElement("div");
      panel.className = "simplifi-projected-low";
      panel.setAttribute("role", "status");
      panel.textContent = unavailable;
      root.after(panel);
      previous = "";
      stable = 0;
      renderedLine = "";
    }
    if (document.hidden || Date.now() < suspendedUntil) return;
    if (!balancesVisible(document)) {
      clear();
      return;
    }

    try {
      const today = new Date();
      const snapshot = readSnapshot(root, button, location, today);
      const result = snapshot && minimum(snapshot, today);
      if (!result) {
        clear();
        return;
      }
      const key = JSON.stringify([location.href, snapshot.range, result.date, result.balance]);
      stable = key === previous ? stable + 1 : 1;
      previous = key;
      if (stable < 2) {
        panel.textContent = unavailable;
        renderedLine = "";
        return;
      }
      const date = new Date(`${result.date}T00:00:00`);
      const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(result.balance);
      const formattedDate = new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(date);
      const label = document.createElement("span");
      label.className = "simplifi-projected-low-label";
      label.textContent = "Projected daily low: ";
      const value = document.createElement("span");
      value.className = "simplifi-projected-low-value";
      value.textContent = `${money} on ${formattedDate}`;
      const line = `${label.textContent}${value.textContent}`;
      if (line !== renderedLine) {
        panel.replaceChildren(label, value, createCopyButton(line));
        renderedLine = line;
      }
    } catch (error) {
      clear();
    }
  }

  update();
  window.setInterval(update, 500);
})();
