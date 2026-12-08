"use strict";

(() => {
  const view = new GraphView();
  const sessionForm = document.querySelector("#session-form");
  const vertexCount = document.querySelector("#vertex-count");
  const sessionButton = document.querySelector("#session-button");
  const sessionError = document.querySelector("#session-error");
  const output = document.querySelector("#terminal-output");
  const commandForm = document.querySelector("#command-form");
  const commandInput = document.querySelector("#command-input");
  const commandSubmit = document.querySelector("#command-submit");
  const levelSelector = document.querySelector(".level-selector");
  const levelDescription = document.querySelector("#level-description");

  let model = null;
  let steps = null;
  let threshold = 0;

  function print(message, style = "") {
    const line = document.createElement("p");
    line.textContent = message;
    line.className = style;
    output.append(line);
    output.scrollTop = output.scrollHeight;
  }

  function pair(u, v) {
    return `(${u} ${v})`;
  }

  function edgeType(tree) {
    return tree ? "tree edge" : "non-tree edge";
  }

  function draw() {
    view.drawEdges(model?.edges ?? new Map(), threshold);
  }

  function setThreshold(level) {
    threshold = level;
    levelDescription.textContent = `显示等级 ≥ ${level} 的边`;
    draw();
  }

  function updatePrompt() {
    const paused = steps !== null;
    const buttonText = paused ? "Continue" : "Run command";
    commandForm.dataset.paused = paused;
    commandInput.disabled = !model;
    commandInput.readOnly = paused;
    commandInput.placeholder = paused ? "Press Enter to continue" : model ? "Enter a command" : "Start a session first";
    commandSubmit.disabled = !model;
    commandSubmit.title = buttonText;
    commandSubmit.setAttribute("aria-label", buttonText);
  }

  function setSession(count) {
    model = count ? new DynamicConnectivity(count) : null;
    steps = null;
    vertexCount.disabled = Boolean(model);
    sessionButton.textContent = model ? "结束" : "启动";
    sessionButton.dataset.active = Boolean(model);
    output.replaceChildren();
    output.scrollTop = 0;
    commandInput.value = "";
    view.setVertices(count);
    levelSelector.querySelector('input[value="0"]').checked = true;
    setThreshold(0);
    updatePrompt();
    if (model) {
      print(`Started a session with ${count} ${count === 1 ? "vertex" : "vertices"}.`, "step");
      commandInput.focus();
    } else {
      vertexCount.focus();
    }
  }

  function printStep(step) {
    switch (step.type) {
      case "remove":
        print(`Removed ${edgeType(step.tree)} ${pair(step.u, step.v)}.`);
        break;
      case "lift-tree": {
        const lifted = step.edges.map(({ u, v }) => pair(u, v)).join("");
        const message = lifted ? `Lift tree edge ${lifted}.` : "No tree edges to lift.";
        print(`Level ${step.level}. ${message}`, "step");
        break;
      }
      case "lift-non-tree":
        print(`Lift non-tree edge ${pair(step.u, step.v)}.`, "step");
        break;
      case "replace":
        print(`Designate ${pair(step.u, step.v)} as a new tree edge.`, "result");
        break;
      case "no-replacement":
        print("No replacement edge found.", "result");
        break;
    }
  }

  function advance() {
    const next = steps.next();
    if (next.done) steps = null;
    if (next.value) {
      printStep(next.value);
      draw();
    }
    updatePrompt();
  }

  function runCommand() {
    if (!model) return;
    const text = commandInput.value.trim();
    commandInput.value = "";
    commandInput.focus();
    if (steps) {
      advance();
      return;
    }

    const command = /^([+?-])\s+(\d+)\s+(\d+)$/u.exec(text);
    if (!command) return;
    const [, operation, first, second] = command;
    const u = Number(first);
    const v = Number(second);
    if (u < 1 || v < 1 || u > model.vertexCount || v > model.vertexCount) return;

    if (operation === "+") {
      const added = model.add(u, v);
      if (!added) return;
      print(`> ${text}`, "command-echo");
      print(`Added ${edgeType(added.tree)} ${pair(u, v)}.`);
      draw();
    } else if (operation === "?") {
      const connected = model.connected(u, v);
      print(`> ${text}`, "command-echo");
      print(`${u} and ${v} are ${connected ? "connected" : "disconnected"}.`, "result");
    } else if (model.edges.has(model.edgeKey(u, v))) {
      print(`> ${text}`, "command-echo");
      steps = model.remove(u, v);
      advance();
    }
  }

  sessionForm.addEventListener("submit", (event) => {
    event.preventDefault();
    if (model) {
      setSession(0);
    } else if (vertexCount.validity.valid) {
      sessionError.hidden = true;
      vertexCount.removeAttribute("aria-invalid");
      setSession(vertexCount.valueAsNumber);
    } else {
      sessionError.hidden = false;
      vertexCount.setAttribute("aria-invalid", "true");
      vertexCount.focus();
    }
  });

  vertexCount.addEventListener("input", () => {
    sessionError.hidden = true;
    vertexCount.removeAttribute("aria-invalid");
  });

  commandForm.addEventListener("submit", (event) => {
    event.preventDefault();
    runCommand();
  });
  commandInput.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing) return;
    event.preventDefault();
    if (!event.repeat) runCommand();
  });

  levelSelector.addEventListener("change", (event) => setThreshold(Number(event.target.value)));
  updatePrompt();
})();
