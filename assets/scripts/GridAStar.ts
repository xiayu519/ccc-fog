export class GridNode {
  public readonly dx: number;
  public readonly dy: number;
  public readonly px: number;
  public readonly py: number;
  public value: number;

  public g = 0;
  public h = 0;
  public f = 0;
  public parent: GridNode | null = null;
  public cameOx = 0;
  public cameOy = 0;

  public constructor(dx: number, dy: number, px: number, py: number, value: number) {
    this.dx = dx;
    this.dy = dy;
    this.px = px;
    this.py = py;
    this.value = value;
  }

  public get key(): string {
    return `${this.dx}_${this.dy}`;
  }
}

export class GridAStar {
  private readonly _nodes: Map<string, GridNode>;
  private readonly _neighborOffsets: ReadonlyArray<ReadonlyArray<number>> = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
    [1, -1],
    [1, 1],
    [-1, 1],
    [-1, -1],
  ];

  public constructor(nodes: Map<string, GridNode>) {
    this._nodes = nodes;
  }

  public seekPath(start: GridNode, target: GridNode): GridNode[] {
    if (target.value === 1) return [];

    const open: GridNode[] = [];
    const openSet = new Set<string>();
    const closedSet = new Set<string>();
    const touched: GridNode[] = [];

    start.g = 0;
    start.h = this._heuristic(start, target);
    start.f = start.g + start.h;
    start.parent = null;
    start.cameOx = 0;
    start.cameOy = 0;
    open.push(start);
    openSet.add(start.key);
    touched.push(start);

    while (open.length > 0) {
      let bestIndex = 0;
      for (let i = 1; i < open.length; i++) {
        const a = open[i];
        const b = open[bestIndex];
        if (a.f < b.f) {
          bestIndex = i;
          continue;
        }
        if (a.f > b.f) continue;
        if (a.h < b.h) {
          bestIndex = i;
          continue;
        }
        if (a.h > b.h) continue;
        if (a.g > b.g) bestIndex = i;
      }

      const current = open.splice(bestIndex, 1)[0];
      openSet.delete(current.key);
      closedSet.add(current.key);

      if (current.dx === target.dx && current.dy === target.dy) {
        const path = this._smoothPath(this._reconstructPath(current));
        this._resetTouched(touched);
        return path;
      }

      for (const [ox, oy] of this._neighborOffsets) {
        const nx = current.dx + ox;
        const ny = current.dy + oy;
        const neighbor = this._nodes.get(`${nx}_${ny}`);
        if (!neighbor) continue;
        if (neighbor.value === 1) continue;
        if (closedSet.has(neighbor.key)) continue;

        const diagonal = ox !== 0 && oy !== 0;
        if (diagonal && this._isDiagonalBlocked(current.dx, current.dy, nx, ny)) continue;

        const moveCost = diagonal ? 14 : 10;
        const turnPenalty = this._turnPenalty(current.cameOx, current.cameOy, ox, oy);
        const tentativeG = current.g + moveCost + turnPenalty;
        const inOpen = openSet.has(neighbor.key);
        if (!inOpen || tentativeG < neighbor.g) {
          if (!inOpen) {
            open.push(neighbor);
            openSet.add(neighbor.key);
            touched.push(neighbor);
          }
          neighbor.parent = current;
          neighbor.cameOx = ox;
          neighbor.cameOy = oy;
          neighbor.g = tentativeG;
          neighbor.h = this._heuristic(neighbor, target);
          neighbor.f = neighbor.g + neighbor.h;
        }
      }
    }

    this._resetTouched(touched);
    return [];
  }

  private _isDiagonalBlocked(cx: number, cy: number, nx: number, ny: number): boolean {
    const ax = nx;
    const ay = cy;
    const bx = cx;
    const by = ny;

    const a = this._nodes.get(`${ax}_${ay}`);
    const b = this._nodes.get(`${bx}_${by}`);

    if (a && a.value === 1) return true;
    if (b && b.value === 1) return true;
    return false;
  }

  private _heuristic(a: GridNode, b: GridNode): number {
    const dx = Math.abs(a.dx - b.dx);
    const dy = Math.abs(a.dy - b.dy);
    const min = Math.min(dx, dy);
    const max = Math.max(dx, dy);
    return min * 14 + (max - min) * 10;
  }

  private _reconstructPath(end: GridNode): GridNode[] {
    const out: GridNode[] = [];
    let cur: GridNode | null = end;
    while (cur) {
      out.push(cur);
      cur = cur.parent;
    }
    out.reverse();
    return out;
  }

  private _resetTouched(touched: GridNode[]): void {
    for (const n of touched) {
      n.g = 0;
      n.h = 0;
      n.f = 0;
      n.parent = null;
      n.cameOx = 0;
      n.cameOy = 0;
    }
  }

  private _turnPenalty(prevOx: number, prevOy: number, ox: number, oy: number): number {
    if (prevOx === 0 && prevOy === 0) return 0;
    if (prevOx === ox && prevOy === oy) return 0;
    return 0.001;
  }

  private _smoothPath(path: GridNode[]): GridNode[] {
    if (path.length <= 2) return path;

    const goal = path[path.length - 1];
    const out: GridNode[] = [];
    let anchorIndex = 0;
    out.push(path[0]);

    while (anchorIndex < path.length - 1) {
      let chosenIndex = -1;

      for (let j = anchorIndex + 1; j < path.length - 1; j++) {
        if (!this._hasLineOfSight(path[anchorIndex], path[j])) continue;
        if (this._hasLineOfSight(path[j], goal)) {
          chosenIndex = j;
          break;
        }
      }

      if (chosenIndex === -1) {
        chosenIndex = path.length - 1;
        for (; chosenIndex > anchorIndex + 1; chosenIndex--) {
          if (this._hasLineOfSight(path[anchorIndex], path[chosenIndex])) break;
        }
        if (chosenIndex <= anchorIndex) chosenIndex = anchorIndex + 1;
      }

      out.push(path[chosenIndex]);
      anchorIndex = chosenIndex;
    }

    return out;
  }

  private _hasLineOfSight(a: GridNode, b: GridNode): boolean {
    let x0 = a.dx;
    let y0 = a.dy;
    const x1 = b.dx;
    const y1 = b.dy;

    const dx = Math.abs(x1 - x0);
    const dy = Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx - dy;

    while (true) {
      const n = this._nodes.get(`${x0}_${y0}`);
      if (!n || n.value === 1) return false;

      if (x0 === x1 && y0 === y1) return true;

      const e2 = err * 2;
      let nx = x0;
      let ny = y0;
      if (e2 > -dy) {
        err -= dy;
        nx = x0 + sx;
      }
      if (e2 < dx) {
        err += dx;
        ny = y0 + sy;
      }

      if (nx !== x0 && ny !== y0) {
        if (this._isDiagonalBlocked(x0, y0, nx, ny)) return false;
      }

      x0 = nx;
      y0 = ny;
    }
  }
}
