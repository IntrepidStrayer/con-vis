"use strict";

const VERTEX_RADIUS = 18;

function svgElement(name, attributes) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

class GraphView {
  constructor() {
    this.svg = document.querySelector("#graph");
    this.vertexLayer = document.querySelector("#vertices");
    this.edgeLayer = document.querySelector("#edges");
    this.count = document.querySelector("#graph-count");
    this.empty = document.querySelector("#empty-graph");
    this.zoomLabel = document.querySelector("#zoom-level");
    this.zoomOut = document.querySelector("#zoom-out");
    this.zoomIn = document.querySelector("#zoom-in");
    this.fitButton = document.querySelector("#fit-view");
    this.vertices = new Map();
    this.view = { x: 0, y: 0, zoom: 1 };
    this.autoFit = true;
    this.drag = null;

    this.zoomOut.addEventListener("click", () => this.zoomBy(1 / 1.2));
    this.zoomIn.addEventListener("click", () => this.zoomBy(1.2));
    this.fitButton.addEventListener("click", () => this.fit());
    this.svg.addEventListener("pointerdown", (event) => this.startDrag(event));
    this.svg.addEventListener("pointermove", (event) => this.moveDrag(event));
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) {
      this.svg.addEventListener(name, (event) => {
        if (this.drag?.id === event.pointerId) this.stopDrag();
      });
    }
    this.svg.addEventListener("wheel", (event) => {
      if (!this.vertices.size) return;
      event.preventDefault();
      const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? this.svg.clientHeight : 1);
      this.zoomBy(Math.exp(-delta / 500), event.clientX, event.clientY);
    }, { passive: false });
    new ResizeObserver(() => this.autoFit ? this.fit() : this.drawView()).observe(this.svg);
    this.setVertices(0);
  }

  setVertices(count) {
    this.stopDrag();
    this.vertices.clear();
    this.vertexLayer.replaceChildren();
    this.edgeLayer.replaceChildren();
    const radius = Math.max(135, count * 10.3);
    const fragment = document.createDocumentFragment();
    for (let id = 1; id <= count; id += 1) {
      const angle = (id - 1) * 2 * Math.PI / count - Math.PI / 2;
      const x = count <= 2 ? (2 * id - count - 1) * 84 : Math.cos(angle) * radius;
      const y = count <= 2 ? 0 : Math.sin(angle) * radius;
      const element = svgElement("g", { class: "vertex", "data-vertex": id });
      const label = svgElement("text", {});
      label.textContent = id;
      element.append(svgElement("circle", { r: VERTEX_RADIUS }), label);
      fragment.append(element);
      const vertex = { x, y, element, edges: [] };
      this.placeVertex(vertex);
      this.vertices.set(id, vertex);
    }
    this.vertexLayer.append(fragment);
    this.empty.hidden = count !== 0;
    this.zoomOut.disabled = this.zoomIn.disabled = this.fitButton.disabled = count === 0;
    this.fit();
  }

  drawEdges(edges, threshold) {
    for (const vertex of this.vertices.values()) vertex.edges = [];
    const fragment = document.createDocumentFragment();
    let visible = 0;
    for (const edge of edges.values()) {
      if (edge.level < threshold) continue;
      const line = svgElement("line", {
        class: `edge level-${edge.level}`,
        "data-u": edge.u, "data-v": edge.v, "data-tree": edge.tree, "data-level": edge.level,
      });
      const u = this.vertices.get(edge.u);
      const v = this.vertices.get(edge.v);
      const view = { u, v, line };
      u.edges.push(view);
      v.edges.push(view);
      this.placeEdge(view);
      fragment.append(line);
      visible += 1;
    }
    this.edgeLayer.replaceChildren(fragment);
    const count = visible === edges.size ? visible : `${visible} / ${edges.size}`;
    this.count.textContent = `${this.vertices.size} 个结点 · ${count} 条边`;
  }

  placeVertex(vertex) {
    vertex.element.setAttribute("transform", `translate(${vertex.x} ${vertex.y})`);
  }

  placeEdge({ u, v, line }) {
    const dx = v.x - u.x;
    const dy = v.y - u.y;
    const distance = Math.hypot(dx, dy);
    const clipping = distance === 0 ? 0 : Math.min(0.5, VERTEX_RADIUS / distance);
    line.setAttribute("x1", u.x + dx * clipping);
    line.setAttribute("y1", u.y + dy * clipping);
    line.setAttribute("x2", v.x - dx * clipping);
    line.setAttribute("y2", v.y - dy * clipping);
    line.setAttribute("visibility", distance > 2 * VERTEX_RADIUS ? "visible" : "hidden");
  }

  fit() {
    this.autoFit = true;
    if (!this.vertices.size) {
      this.view = { x: 0, y: 0, zoom: 1 };
    } else {
      const vertices = [...this.vertices.values()];
      const xs = vertices.map((vertex) => vertex.x);
      const ys = vertices.map((vertex) => vertex.y);
      const left = Math.min(...xs);
      const right = Math.max(...xs);
      const top = Math.min(...ys);
      const bottom = Math.max(...ys);
      const width = Math.max(1, this.svg.clientWidth);
      const height = Math.max(1, this.svg.clientHeight);
      const padding = Math.min(56, width / 10, height / 10);
      this.view = {
        x: (left + right) / 2,
        y: (top + bottom) / 2,
        zoom: Math.min(1, (width - 2 * padding) / (right - left + 2 * VERTEX_RADIUS),
          (height - 2 * padding) / (bottom - top + 2 * VERTEX_RADIUS)),
      };
    }
    this.drawView();
  }

  drawView() {
    const { x, y, zoom } = this.view;
    const width = Math.max(1, this.svg.clientWidth) / zoom;
    const height = Math.max(1, this.svg.clientHeight) / zoom;
    this.svg.setAttribute("viewBox", `${x - width / 2} ${y - height / 2} ${width} ${height}`);
    this.zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
  }

  zoomBy(factor, clientX, clientY) {
    const previous = this.view.zoom;
    const zoom = Math.min(3, Math.max(Math.min(.08, previous), previous * factor));
    if (clientX !== undefined) {
      const box = this.svg.getBoundingClientRect();
      const ratio = 1 / previous - 1 / zoom;
      this.view.x += (clientX - box.left - box.width / 2) * ratio;
      this.view.y += (clientY - box.top - box.height / 2) * ratio;
    }
    this.autoFit = false;
    this.view.zoom = zoom;
    this.drawView();
  }

  startDrag(event) {
    if (!this.vertices.size || this.drag || event.button !== 0) return;
    const element = event.target.closest(".vertex");
    const vertex = element ? this.vertices.get(Number(element.dataset.vertex)) : null;
    const { x, y } = vertex ?? this.view;
    this.drag = { id: event.pointerId, vertex, x, y, clientX: event.clientX, clientY: event.clientY, moved: false };
    this.svg.setPointerCapture(event.pointerId);
  }

  moveDrag(event) {
    const drag = this.drag;
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.clientX;
    const dy = event.clientY - drag.clientY;
    if (!drag.moved && Math.hypot(dx, dy) < 3) return;
    drag.moved = true;
    this.autoFit = false;
    this.svg.dataset.dragging = "true";
    const x = dx / this.view.zoom;
    const y = dy / this.view.zoom;
    if (drag.vertex) {
      drag.vertex.x = drag.x + x;
      drag.vertex.y = drag.y + y;
      this.placeVertex(drag.vertex);
      drag.vertex.edges.forEach((edge) => this.placeEdge(edge));
    } else {
      this.view.x = drag.x - x;
      this.view.y = drag.y - y;
      this.drawView();
    }
  }

  stopDrag() {
    this.drag = null;
    this.svg.dataset.dragging = "false";
  }
}
