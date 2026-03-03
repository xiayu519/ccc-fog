import { Vec2 } from "cc";

export class StaggeredGrid {
  public readonly tileWidth: number;
  public readonly tileHeight: number;
  public readonly rowHeight: number;

  private readonly _staggerOdd: boolean;

  public constructor(tileWidth: number, tileHeight: number, staggerIndex: string | undefined) {
    this.tileWidth = tileWidth;
    this.tileHeight = tileHeight;
    this.rowHeight = this.tileHeight / 2;
    this._staggerOdd = (staggerIndex ?? "odd") === "odd";
  }

  public coordToPixel(dx: number, dy: number): Vec2 {
    const shiftX = this._isShiftedRow(dy) ? this.tileWidth / 2 : 0;
    const x = dx * this.tileWidth + shiftX + this.tileWidth / 2;
    const y = dy * this.rowHeight + this.tileHeight / 2;
    return new Vec2(x, y);
  }

  public pixelToCoord(px: number, py: number): Vec2 {
    const baseDy = Math.round((py - this.tileHeight / 2) / this.rowHeight);
    const shiftX = this._isShiftedRow(baseDy) ? this.tileWidth / 2 : 0;
    const baseDx = Math.round((px - this.tileWidth / 2 - shiftX) / this.tileWidth);

    let bestDx = baseDx;
    let bestDy = baseDy;
    let bestDist = Number.POSITIVE_INFINITY;

    for (let oy = -1; oy <= 1; oy++) {
      for (let ox = -1; ox <= 1; ox++) {
        const dx = baseDx + ox;
        const dy = baseDy + oy;
        const center = this.coordToPixel(dx, dy);
        const ddx = px - center.x;
        const ddy = py - center.y;
        const dist = ddx * ddx + ddy * ddy;
        if (dist < bestDist) {
          bestDist = dist;
          bestDx = dx;
          bestDy = dy;
        }
      }
    }

    return new Vec2(bestDx, bestDy);
  }

  private _isShiftedRow(dy: number): boolean {
    const oddRow = (dy & 1) === 1;
    return this._staggerOdd ? oddRow : !oddRow;
  }
}

