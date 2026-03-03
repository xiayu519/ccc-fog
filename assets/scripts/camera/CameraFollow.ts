import { _decorator, Camera, Component, Mat4, Node, Vec3, view } from "cc";

const { ccclass, property } = _decorator;

@ccclass("CameraFollow")
export class CameraFollow extends Component {
  @property({ type: Camera })
  public camera: Camera | null = null;

  @property({ type: Node })
  public mapRoot: Node | null = null;

  @property({ type: Node })
  public target: Node | null = null;

  @property
  public smoothSpeed = 6;

  public bgWidth = 0;
  public bgHeight = 0;
  public bgOffsetX = 0;
  public bgOffsetY = 0;
  public mapWidth = 0;
  public mapHeight = 0;

  private _tmpInv = new Mat4();
  private _tmpWorldMat = new Mat4();
  private _tmp0 = new Vec3();
  private _tmp1 = new Vec3();
  private _tmp2 = new Vec3();
  private _tmp3 = new Vec3();

  public init(args: {
    camera: Camera;
    mapRoot: Node;
    target: Node;
    bgWidth: number;
    bgHeight: number;
    bgOffsetX: number;
    bgOffsetY: number;
    mapWidth: number;
    mapHeight: number;
    smoothSpeed?: number;
  }): void {
    this.camera = args.camera;
    this.mapRoot = args.mapRoot;
    this.target = args.target;
    this.bgWidth = args.bgWidth;
    this.bgHeight = args.bgHeight;
    this.bgOffsetX = args.bgOffsetX;
    this.bgOffsetY = args.bgOffsetY;
    this.mapWidth = args.mapWidth;
    this.mapHeight = args.mapHeight;
    if (typeof args.smoothSpeed === "number") this.smoothSpeed = args.smoothSpeed;
  }

  update(dt: number): void {
    if (!this.camera || !this.mapRoot || !this.target) return;
    const camNode = this.camera.node;
    const desired = new Vec3(this.target.worldPosition.x, this.target.worldPosition.y, camNode.worldPosition.z);
    const clamped = this._clampCameraWorld(desired);
    const cur = camNode.worldPosition;
    const t = Math.min(1, dt * this.smoothSpeed);
    camNode.setWorldPosition(cur.x + (clamped.x - cur.x) * t, cur.y + (clamped.y - cur.y) * t, cur.z);
  }

  public snapToTarget(): void {
    if (!this.camera || !this.mapRoot || !this.target) return;
    const camNode = this.camera.node;
    const desired = new Vec3(this.target.worldPosition.x, this.target.worldPosition.y, camNode.worldPosition.z);
    camNode.setWorldPosition(this._clampCameraWorld(desired));
  }

  private _clampCameraWorld(desired: Vec3): Vec3 {
    if (!this.camera || !this.mapRoot) return desired;

    const visible = view.getVisibleSize();
    const aspect = visible.width / Math.max(1, visible.height);
    const halfH = this.camera.orthoHeight;
    const halfW = halfH * aspect;

    const leftLocal = this.bgOffsetX - this.mapWidth / 2;
    const rightLocal = this.bgOffsetX + this.bgWidth - this.mapWidth / 2;
    const topLocal = this.mapHeight / 2 - this.bgOffsetY;
    const bottomLocal = this.mapHeight / 2 - (this.bgOffsetY + this.bgHeight);

    this.mapRoot.getWorldMatrix(this._tmpWorldMat);
    this._tmp0.set(leftLocal, bottomLocal, 0);
    this._tmp1.set(leftLocal, topLocal, 0);
    this._tmp2.set(rightLocal, bottomLocal, 0);
    this._tmp3.set(rightLocal, topLocal, 0);
    Vec3.transformMat4(this._tmp0, this._tmp0, this._tmpWorldMat);
    Vec3.transformMat4(this._tmp1, this._tmp1, this._tmpWorldMat);
    Vec3.transformMat4(this._tmp2, this._tmp2, this._tmpWorldMat);
    Vec3.transformMat4(this._tmp3, this._tmp3, this._tmpWorldMat);

    const minWorldX = Math.min(this._tmp0.x, this._tmp1.x, this._tmp2.x, this._tmp3.x);
    const maxWorldX = Math.max(this._tmp0.x, this._tmp1.x, this._tmp2.x, this._tmp3.x);
    const minWorldY = Math.min(this._tmp0.y, this._tmp1.y, this._tmp2.y, this._tmp3.y);
    const maxWorldY = Math.max(this._tmp0.y, this._tmp1.y, this._tmp2.y, this._tmp3.y);

    let minCamX = minWorldX + halfW;
    let maxCamX = maxWorldX - halfW;
    let minCamY = minWorldY + halfH;
    let maxCamY = maxWorldY - halfH;

    if (minCamX > maxCamX) {
      const mid = (minCamX + maxCamX) / 2;
      minCamX = mid;
      maxCamX = mid;
    }
    if (minCamY > maxCamY) {
      const mid = (minCamY + maxCamY) / 2;
      minCamY = mid;
      maxCamY = mid;
    }

    const x = Math.max(minCamX, Math.min(maxCamX, desired.x));
    const y = Math.max(minCamY, Math.min(maxCamY, desired.y));
    return new Vec3(x, y, desired.z);
  }
}

