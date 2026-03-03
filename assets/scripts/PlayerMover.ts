import { _decorator, Component, Vec3 } from "cc";
import { PlayerFrameAnimator } from "./player/PlayerFrameAnimator";

const { ccclass, property } = _decorator;

@ccclass("PlayerMover")
export class PlayerMover extends Component {
  @property
  public moveSpeed = 240;

  private _path: Vec3[] = [];
  private _pathIndex = 0;
  private _moving = false;
  private _anim: PlayerFrameAnimator | null = null;

  public get isMoving(): boolean {
    return this._moving;
  }

  public dirX = 0;
  public dirY = 0;

  public walkPath(path: Vec3[]): void {
    this._path = path.slice();
    this._pathIndex = 0;
    this._moving = this._path.length > 0;
    this._getAnim()?.setMoving(this._moving);
  }

  public stop(): void {
    this._path = [];
    this._pathIndex = 0;
    this._moving = false;
    this._getAnim()?.setMoving(false);
  }

  update(dt: number): void {
    if (!this._moving) return;
    if (this._pathIndex >= this._path.length) {
      this.stop();
      return;
    }

    const target = this._path[this._pathIndex];
    const pos = this.node.position;
    const dx = target.x - pos.x;
    const dy = target.y - pos.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 0.0001) {
      this.dirX = dx / dist;
      this.dirY = dy / dist;
      const anim = this._getAnim();
      if (anim) {
        anim.setMoving(true);
        anim.setMoveDirection(this.dirX, this.dirY);
      }
    }

    if (dist < 0.1) {
      this.node.setPosition(target);
      this._pathIndex++;
      return;
    }

    const step = this.moveSpeed * dt;
    if (step >= dist) {
      this.node.setPosition(target);
      this._pathIndex++;
      return;
    }

    const nx = pos.x + (dx / dist) * step;
    const ny = pos.y + (dy / dist) * step;
    this.node.setPosition(nx, ny, pos.z);
  }

  private _getAnim(): PlayerFrameAnimator | null {
    if (this._anim) return this._anim;
    this._anim = this.node.getComponent(PlayerFrameAnimator);
    return this._anim;
  }
}
