"use strict";

// The per-level tour keeps the discovery order of ref/con.cpp, including after queries.
class EulerTourForest {
  constructor(vertexCount) {
    this.vertexCount = vertexCount;
    this.tour = Array.from({ length: 3 * vertexCount + 1 }, (_, id) => ({
      child: [0, 0], parent: 0, size: id > 0 && id <= vertexCount ? 1 : 0,
      flags: 0, subtreeFlags: 0,
    }));
  }

  direction(id) {
    return Number(this.tour[this.tour[id].parent].child[1] === id);
  }

  attach(child, parent, side) {
    if (child) this.tour[child].parent = parent;
    if (parent) this.tour[parent].child[side] = child;
  }

  refresh(id) {
    const node = this.tour[id];
    const left = this.tour[node.child[0]];
    const right = this.tour[node.child[1]];
    node.size = left.size + right.size + Number(id <= this.vertexCount);
    node.subtreeFlags = node.flags | left.subtreeFlags | right.subtreeFlags;
  }

  rotate(id) {
    const parent = this.tour[id].parent;
    const side = this.direction(id);
    this.attach(id, this.tour[parent].parent, this.direction(parent));
    this.attach(this.tour[id].child[side ^ 1], parent, side);
    this.attach(parent, id, side ^ 1);
    this.refresh(parent);
    this.refresh(id);
  }

  splay(id, stop = 0) {
    for (let parent = this.tour[id].parent; parent && parent !== stop; parent = this.tour[id].parent) {
      if (this.tour[parent].parent !== stop) {
        this.rotate(this.direction(id) === this.direction(parent) ? parent : id);
      }
      this.rotate(id);
    }
  }

  first(id) {
    while (this.tour[id].child[0]) id = this.tour[id].child[0];
    return id;
  }

  root(id) {
    this.splay(id);
    const first = this.first(id);
    this.splay(first);
    return first;
  }

  startAt(id) {
    this.splay(id);
    if (!this.tour[id].child[0]) return;
    const first = this.first(id);
    this.splay(first, id);
    this.attach(this.tour[id].child[1], first, 0);
    this.attach(first, id, 1);
    this.tour[id].child[0] = 0;
    this.refresh(first);
    this.refresh(id);
  }

  link(u, v, slot, atOwnLevel) {
    this.startAt(u);
    this.startAt(v);
    const first = this.vertexCount + slot * 2 - 1;
    const second = first + 1;
    this.tour[first] = { child: [0, 0], parent: 0, size: 0, flags: atOwnLevel ? 2 : 0, subtreeFlags: 0 };
    this.tour[second] = { child: [0, 0], parent: 0, size: 0, flags: 0, subtreeFlags: 0 };
    this.attach(u, first, 0);
    this.attach(v, first, 1);
    this.attach(first, second, 0);
    this.refresh(first);
    this.refresh(second);
  }

  cut(slot) {
    const first = this.vertexCount + slot * 2 - 1;
    const second = first + 1;
    this.startAt(second);
    this.splay(first, second);
    for (const child of this.tour[first].child) this.tour[child].parent = 0;
  }

  connected(u, v) {
    return this.root(u) === this.root(v);
  }

  componentSize(id) {
    this.splay(id);
    return this.tour[id].size;
  }

  mark(id, flag, enabled) {
    const node = this.tour[id];
    if (Boolean(node.flags & flag) === enabled) return;
    this.splay(id);
    node.flags ^= flag;
    this.refresh(id);
  }

  findMarked(id, flag) {
    this.splay(id);
    if (!(this.tour[id].subtreeFlags & flag)) return 0;
    while (!(this.tour[id].flags & flag)) {
      const [left, right] = this.tour[id].child;
      id = this.tour[left].subtreeFlags & flag ? left : right;
    }
    return id;
  }
}

class DynamicConnectivity {
  constructor(vertexCount) {
    this.vertexCount = vertexCount;
    const levelCount = Math.floor(Math.log2(vertexCount)) + 1;
    this.forests = Array.from({ length: levelCount }, () => new EulerTourForest(vertexCount));
    this.incident = Array.from({ length: levelCount }, () => Array.from({ length: vertexCount + 1 }, () => []));
    this.freeSlots = Array.from({ length: vertexCount }, (_, i) => i + 1);
    this.treeBySlot = Array(vertexCount + 1).fill(null);
    this.edges = new Map();
  }

  edgeKey(u, v) {
    return Math.min(u, v) * this.vertexCount + Math.max(u, v);
  }

  refreshIncidence(edge) {
    const level = edge.level;
    const forest = this.forests[level];
    forest.mark(edge.u, 1, this.incident[level][edge.u].length > 0);
    forest.mark(edge.v, 1, this.incident[level][edge.v].length > 0);
  }

  insertNonTreeEdge(edge) {
    const lists = this.incident[edge.level];
    lists[edge.u].unshift(edge);
    lists[edge.v].unshift(edge);
    this.refreshIncidence(edge);
  }

  removeNonTreeEdge(edge) {
    const lists = this.incident[edge.level];
    for (const vertex of [edge.u, edge.v]) {
      const list = lists[vertex];
      const index = list.indexOf(edge);
      if (index !== -1) list.splice(index, 1);
    }
    this.refreshIncidence(edge);
  }

  designate(edge, u, v) {
    edge.tree = true;
    edge.slot = this.freeSlots.pop();
    this.treeBySlot[edge.slot] = edge;
    for (let level = 0; level <= edge.level; level += 1) {
      this.forests[level].link(u, v, edge.slot, level === edge.level);
    }
  }

  connected(u, v) {
    return this.forests[0].connected(u, v);
  }

  add(u, v) {
    const key = this.edgeKey(u, v);
    if (u === v || this.edges.has(key)) return null;
    const edge = { u, v, key, tree: false, level: 0, slot: 0 };
    this.edges.set(key, edge);
    if (this.connected(u, v)) this.insertNonTreeEdge(edge);
    else this.designate(edge, u, v);
    return edge;
  }

  *remove(x, y) {
    const edge = this.edges.get(this.edgeKey(x, y));
    if (!edge) return;
    this.edges.delete(edge.key);
    this.removeNonTreeEdge(edge);
    if (!edge.tree) return { type: "remove", u: x, v: y, tree: false };

    for (let level = 0; level <= edge.level; level += 1) this.forests[level].cut(edge.slot);
    this.freeSlots.push(edge.slot);
    this.treeBySlot[edge.slot] = null;
    yield { type: "remove", u: x, v: y, tree: true };

    for (let level = edge.level; level >= 0; level -= 1) {
      const forest = this.forests[level];
      // On a tie the original code searches the component containing the second endpoint.
      const smaller = forest.componentSize(x) < forest.componentSize(y) ? x : y;
      const other = smaller === x ? y : x;
      const lifted = [];

      for (let p = forest.findMarked(smaller, 2); p; p = forest.findMarked(p, 2)) {
        const slot = Math.floor((p - this.vertexCount + 1) / 2);
        const treeEdge = this.treeBySlot[slot];
        treeEdge.level += 1;
        forest.mark(p, 2, false);
        this.forests[level + 1].link(treeEdge.u, treeEdge.v, slot, true);
        lifted.push({ u: treeEdge.u, v: treeEdge.v });
      }
      yield { type: "lift-tree", level, edges: lifted };

      forest.splay(smaller);
      for (let p = forest.findMarked(smaller, 1); p; p = forest.findMarked(p, 1)) {
        // Snapshot the incident list, like saving the next linked-list entry before erasing.
        for (const candidate of [...this.incident[level][p]]) {
          const q = candidate.u === p ? candidate.v : candidate.u;
          this.removeNonTreeEdge(candidate);
          if (forest.connected(q, other)) {
            this.designate(candidate, p, q);
            return { type: "replace", level, u: p, v: q };
          }
          candidate.level += 1;
          this.insertNonTreeEdge(candidate);
          yield { type: "lift-non-tree", level, u: p, v: q };
        }
        forest.splay(p);
      }
    }

    return { type: "no-replacement" };
  }
}
