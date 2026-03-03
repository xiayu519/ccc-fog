import { Vec2 } from "cc";
import type { GridNode } from "./GridAStar";

export enum PathType {
  PathOneStep = 0,
  SimpleMaxNpcTry = 1,
  PerfectMaxNpcTry = 2,
  PerfectMaxPlayerTry = 3,
  PathStraightLine = 4,
}

class HeapNode {
  public location: GridNode;
  public priority: number;

  public constructor(location: GridNode, priority: number) {
    this.location = location;
    this.priority = priority;
  }
}

class MinHeap {
  private readonly _data: HeapNode[] = [];

  public get size(): number {
    return this._data.length;
  }

  public push(node: HeapNode): void {
    this._data.push(node);
    this._siftUp(this._data.length - 1);
  }

  public pop(): HeapNode | null {
    if (this._data.length === 0) return null;
    const top = this._data[0];
    const last = this._data.pop()!;
    if (this._data.length > 0) {
      this._data[0] = last;
      this._siftDown(0);
    }
    return top;
  }

  private _siftUp(index: number): void {
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this._data[parent].priority <= this._data[index].priority) break;
      const tmp = this._data[parent];
      this._data[parent] = this._data[index];
      this._data[index] = tmp;
      index = parent;
    }
  }

  private _siftDown(index: number): void {
    const n = this._data.length;
    while (true) {
      let smallest = index;
      const left = index * 2 + 1;
      const right = left + 1;
      if (left < n && this._data[left].priority < this._data[smallest].priority) smallest = left;
      if (right < n && this._data[right].priority < this._data[smallest].priority) smallest = right;
      if (smallest === index) break;
      const tmp = this._data[smallest];
      this._data[smallest] = this._data[index];
      this._data[index] = tmp;
      index = smallest;
    }
  }
}

export class JxqyPathFinder {
  private readonly _nodes: Map<string, GridNode>;
  private readonly _gridWidth: number;
  private readonly _gridHeight: number;

  public canMoveDirCount = 8;

  public stepCount = 10;
  public simpleMaxTry = 100;
  public perfectNpcMaxTry = 100;
  public perfectPlayerMaxTry = 500;
  public lineMaxTry = 100;

  public constructor(nodes: Map<string, GridNode>, gridWidth: number, gridHeight: number) {
    this._nodes = nodes;
    this._gridWidth = gridWidth;
    this._gridHeight = gridHeight;
  }

  public findPath(start: GridNode, target: GridNode, type: PathType): GridNode[] {
    switch (type) {
      case PathType.PathOneStep:
        return this._findPathStep(start, target, this.stepCount);
      case PathType.SimpleMaxNpcTry:
        return this._findPathSimple(start, target, this.simpleMaxTry);
      case PathType.PerfectMaxNpcTry:
        return this._findPathPerfect(start, target, this.perfectNpcMaxTry);
      case PathType.PerfectMaxPlayerTry:
        return this._findPathPerfect(start, target, this.perfectPlayerMaxTry);
      case PathType.PathStraightLine:
        return this._getLinePath(start, target, this.lineMaxTry);
      default:
        return this._findPathPerfect(start, target, this.perfectPlayerMaxTry);
    }
  }

  private _findPathStep(start: GridNode, end: GridNode, stepCount: number): GridNode[] {
    if (start.key === end.key) return [];
    if (end.value === 1) return [];

    const path: GridNode[] = [];
    const visited = new Set<string>();
    path.push(start);

    let current = start;
    let maxTry = 100;

    while (maxTry-- > 0) {
      const dir = this._getDirectionIndex(new Vec2(end.px - current.px, end.py - current.py));
      const neighbors = this._findAllNeighbors(current.dx, current.dy);
      const removeList = this._getObstacleIndexList(neighbors);
      let index = -1;
      const list = [
        dir,
        (dir + 1) % 8,
        (dir + 8 - 1) % 8,
        (dir + 2) % 8,
        (dir + 8 - 2) % 8,
        (dir + 3) % 8,
        (dir + 8 - 3) % 8,
        (dir + 4) % 8,
      ];

      for (let i = 0; i < 8; i++) {
        const dIndex = list[i];
        const p = neighbors[dIndex];
        if (!p) continue;
        const node = this._getNode(p.dx, p.dy);
        if (!node) continue;
        if (removeList.has(dIndex) || node.value === 1 || visited.has(node.key)) continue;
        if (!this._canMoveInDirection(dIndex, this.canMoveDirCount)) continue;
        index = dIndex;
        break;
      }

      if (index === -1) break;
      const nextP = neighbors[index];
      const nextNode = this._getNode(nextP.dx, nextP.dy);
      if (!nextNode) break;

      current = nextNode;
      path.push(current);
      visited.add(current.key);

      if (path.length > stepCount || current.key === end.key) break;
    }

    return path.length < 2 ? [] : path;
  }

  private _findPathSimple(start: GridNode, end: GridNode, maxTry: number): GridNode[] {
    if (start.key === end.key) return [];
    if (end.value === 1) return [];

    const cameFrom = new Map<string, string>();
    const frontier = new MinHeap();
    frontier.push(new HeapNode(start, 0));

    let tryCount = 0;
    while (frontier.size > 0) {
      if (tryCount++ > maxTry) break;
      const current = frontier.pop()!.location;
      if (current.key === end.key) break;
      if (current.value === 1 && current.key !== start.key) continue;

      const neighbors = this._findNeighbors(current.dx, current.dy, this.canMoveDirCount);
      for (const neighbor of neighbors) {
        if (!cameFrom.has(neighbor.key)) {
          const priority = this._tileCost(neighbor, end);
          frontier.push(new HeapNode(neighbor, priority));
          cameFrom.set(neighbor.key, current.key);
        }
      }
    }

    return this._getPath(cameFrom, start, end);
  }

  private _findPathPerfect(start: GridNode, end: GridNode, maxTryCount: number): GridNode[] {
    if (start.key === end.key) return [];
    if (end.value === 1) return [];

    const cameFrom = new Map<string, string>();
    const costSoFar = new Map<string, number>();
    const frontier = new MinHeap();

    frontier.push(new HeapNode(start, 0));
    costSoFar.set(start.key, 0);

    let tryCount = 0;
    while (frontier.size > 0) {
      if (maxTryCount !== -1 && tryCount++ > maxTryCount) break;
      const current = frontier.pop()!.location;
      if (current.key === end.key) break;
      if (current.value === 1 && current.key !== start.key) continue;

      const neighbors = this._findNeighbors(current.dx, current.dy, this.canMoveDirCount);
      for (const next of neighbors) {
        const currentCost = costSoFar.get(current.key) ?? Number.POSITIVE_INFINITY;
        const newCost = currentCost + this._tileCost(current, next);
        const nextCost = costSoFar.get(next.key);
        if (nextCost === undefined || newCost < nextCost) {
          costSoFar.set(next.key, newCost);
          const priority = newCost + this._tileCost(end, next);
          frontier.push(new HeapNode(next, priority));
          cameFrom.set(next.key, current.key);
        }
      }
    }

    return this._getPath(cameFrom, start, end);
  }

  private _getLinePath(start: GridNode, end: GridNode, maxTry: number): GridNode[] {
    if (start.key === end.key) return [];
    const path: GridNode[] = [];
    const frontier = new MinHeap();
    frontier.push(new HeapNode(start, 0));

    while (frontier.size > 0) {
      if (maxTry-- < 0) break;
      const current = frontier.pop()!.location;
      path.push(current);
      if (current.key === end.key) break;
      const neighbors = this._findAllNeighbors(current.dx, current.dy);
      for (const n of neighbors) {
        const node = this._getNode(n.dx, n.dy);
        if (!node) continue;
        frontier.push(new HeapNode(node, this._tileCost(node, end)));
      }
    }

    return path;
  }

  private _getPath(cameFrom: Map<string, string>, start: GridNode, end: GridNode): GridNode[] {
    if (!cameFrom.has(end.key)) return [];
    const path: GridNode[] = [];
    let currentKey: string | null = end.key;
    while (currentKey) {
      const node = this._nodes.get(currentKey);
      if (!node) break;
      path.unshift(node);
      if (currentKey === start.key) break;
      currentKey = cameFrom.get(currentKey) ?? null;
    }
    return path.length < 2 ? [] : path;
  }

  private _findNeighbors(dx: number, dy: number, canMoveDirectionCount: number): GridNode[] {
    const listAll = this._findAllNeighbors(dx, dy);
    const removeList = this._getObstacleIndexList(listAll);
    const out: GridNode[] = [];

    for (let i = 0; i < listAll.length; i++) {
      if (removeList.has(i)) continue;
      if (!this._canMoveInDirection(i, canMoveDirectionCount)) continue;
      const n = listAll[i];
      const node = this._getNode(n.dx, n.dy);
      if (!node) continue;
      if (node.value === 1) continue;
      out.push(node);
    }

    return out;
  }

  private _getObstacleIndexList(neighbors: Array<{ dx: number; dy: number }>): Set<number> {
    const remove = new Set<number>();
    for (let i = 0; i < neighbors.length; i++) {
      const p = neighbors[i];
      const node = this._getNode(p.dx, p.dy);
      if (!node || node.value === 1) {
        remove.add(i);
        switch (i) {
          case 1:
            remove.add(0);
            remove.add(2);
            break;
          case 3:
            remove.add(2);
            remove.add(4);
            break;
          case 5:
            remove.add(4);
            remove.add(6);
            break;
          case 7:
            remove.add(0);
            remove.add(6);
            break;
        }
      }
    }
    return remove;
  }

  private _findAllNeighbors(dx: number, dy: number): Array<{ dx: number; dy: number }> {
    const x = dx;
    const y = dy;
    if ((y & 1) === 0) {
      return [
        { dx: x, dy: y + 2 },
        { dx: x - 1, dy: y + 1 },
        { dx: x - 1, dy: y },
        { dx: x - 1, dy: y - 1 },
        { dx: x, dy: y - 2 },
        { dx: x, dy: y - 1 },
        { dx: x + 1, dy: y },
        { dx: x, dy: y + 1 },
      ];
    }
    return [
      { dx: x, dy: y + 2 },
      { dx: x, dy: y + 1 },
      { dx: x - 1, dy: y },
      { dx: x, dy: y - 1 },
      { dx: x, dy: y - 2 },
      { dx: x + 1, dy: y - 1 },
      { dx: x + 1, dy: y },
      { dx: x + 1, dy: y + 1 },
    ];
  }

  private _canMoveInDirection(direction: number, canMoveDirectionCount: number): boolean {
    switch (canMoveDirectionCount) {
      case 1:
        return direction === 0;
      case 2:
        return direction === 0 || direction === 4;
      case 4:
        return direction === 0 || direction === 2 || direction === 4 || direction === 6;
      default:
        return direction < canMoveDirectionCount;
    }
  }

  private _tileCost(a: GridNode, b: GridNode): number {
    const dx = a.px - b.px;
    const dy = a.py - b.py;
    return Math.hypot(dx, dy);
  }

  private _getNode(dx: number, dy: number): GridNode | null {
    if (dx < 0 || dy < 0 || dx >= this._gridWidth || dy >= this._gridHeight) return null;
    return this._nodes.get(`${dx}_${dy}`) ?? null;
  }

  private _getDirectionIndex(v: Vec2): number {
    if (Math.abs(v.x) < 0.0001 && Math.abs(v.y) < 0.0001) return 0;
    const angle = Math.atan2(-v.x, v.y);
    const twoPi = Math.PI * 2;
    const a = (angle + twoPi) % twoPi;
    const sector = twoPi / 8;
    return (Math.round(a / sector) + 8) % 8;
  }
}

