import { _decorator, Component, JsonAsset, resources, Sprite, SpriteFrame, UITransform, Vec2, Vec3 } from "cc";
import { getDirectionIndex } from "../utils/Direction";

const { ccclass, property } = _decorator;

type AsfMeta = {
  width?: number;
  height?: number;
  frameCounts?: number;
  direction?: number;
  interval?: number;
  offsetX?: number;
  offsetY?: number;
  frames?: string[];
};

type ActionName = "idle" | "walk";

type ActionSet = {
  action: ActionName;
  frames: SpriteFrame[];
  directionCount: number;
  framesPerDirection: number;
  intervalMs: number;
  width?: number;
  height?: number;
  offsetX?: number;
  offsetY?: number;
};

@ccclass("PlayerFrameAnimator")
export class PlayerFrameAnimator extends Component {
  @property
  public basePath = "asf/player";

  @property
  public idleFolder = "idle";

  @property
  public walkFolder = "walk";

  @property
  public defaultDirectionCount = 8;

  @property
  public invertYAxisForLegacyDirection = true;

  private _sprite: Sprite | null = null;
  private _transform: UITransform | null = null;

  private _actions = new Map<ActionName, ActionSet>();
  private _currentAction: ActionName = "idle";
  private _currentDir = 0;
  private _moving = false;
  private _elapsed = 0;
  private _frameOffsetInDir = 0;

  async loadAll(): Promise<void> {
    await Promise.all([this._loadAction("idle"), this._loadAction("walk")]);
    this._applyState(true);
  }

  setMoving(moving: boolean): void {
    if (this._moving === moving) return;
    this._moving = moving;
    this._applyState(true);
  }

  setMoveDirection(dirX: number, dirY: number): void {
    const dirIndex = this._calcDirectionIndex(dirX, dirY);
    if (dirIndex === this._currentDir) return;
    this._currentDir = dirIndex;
    this._applyState(true);
  }

  update(dt: number): void {
    const set = this._actions.get(this._currentAction);
    if (!set || set.frames.length === 0) return;
    if (!this._sprite) this._sprite = this.getComponent(Sprite);
    if (!this._sprite) return;

    this._elapsed += dt * 1000;
    if (set.intervalMs <= 0) return;
    if (this._elapsed < set.intervalMs) return;

    const step = Math.floor(this._elapsed / set.intervalMs);
    this._elapsed = this._elapsed % set.intervalMs;

    this._frameOffsetInDir = (this._frameOffsetInDir + step) % Math.max(1, set.framesPerDirection);
    const frameIndex = this._currentDir * set.framesPerDirection + this._frameOffsetInDir;
    const sf = set.frames[frameIndex];
    if (sf) this._sprite.spriteFrame = sf;
  }

  private _applyState(resetFrame: boolean): void {
    const nextAction: ActionName = this._moving ? "walk" : "idle";
    const changedAction = nextAction !== this._currentAction;
    this._currentAction = nextAction;

    const set = this._actions.get(this._currentAction);
    if (!set || set.frames.length === 0) return;

    if (!this._sprite) this._sprite = this.getComponent(Sprite);
    if (!this._sprite) return;
    if (!this._transform) this._transform = this.getComponent(UITransform);
    if (!this._transform) this._transform = this.addComponent(UITransform);

    if (set.width && set.height) {
      this._transform.setContentSize(set.width, set.height);
    }
    if (set.width && set.height && typeof set.offsetX === "number" && typeof set.offsetY === "number") {
      const ax = set.width > 0 ? set.offsetX / set.width : 0.5;
      const ay = set.height > 0 ? set.offsetY / set.height : 0.5;
      this._transform.setAnchorPoint(new Vec2(0.5, 0.2));
    }

    if (resetFrame || changedAction) {
      this._elapsed = 0;
      this._frameOffsetInDir = 0;
    }

    const frameIndex = this._currentDir * set.framesPerDirection + this._frameOffsetInDir;
    const sf = set.frames[frameIndex];
    if (sf) this._sprite.spriteFrame = sf;
  }

  private _calcDirectionIndex(dirX: number, dirY: number): number {
    const set = this._actions.get(this._currentAction) ?? this._actions.get("idle");
    const dirCount = set?.directionCount ?? this.defaultDirectionCount;
    const y = this.invertYAxisForLegacyDirection ? -dirY : dirY;
    return getDirectionIndex(new Vec2(dirX, y), dirCount);
  }

  private async _loadAction(action: ActionName): Promise<void> {
    const folder = action === "idle" ? this.idleFolder : this.walkFolder;
    const dirPath = `${this.basePath}/${folder}`;

    const [meta, frames] = await Promise.all([this._tryLoadMeta(dirPath), this._loadFrames(dirPath)]);

    const directionCount = Math.max(1, meta?.direction ?? this.defaultDirectionCount);
    const intervalMs = Math.max(1, meta?.interval ?? 100);
    const width = meta?.width;
    const height = meta?.height;
    const offsetX = meta?.offsetX;
    const offsetY = meta?.offsetY;

    const ordered = this._orderFrames(meta, frames);
    const framesPerDirection = Math.max(1, Math.floor(ordered.length / directionCount));
    const total = framesPerDirection * directionCount;
    const clipped = ordered.slice(0, total);

    this._actions.set(action, {
      action,
      frames: clipped,
      directionCount,
      framesPerDirection,
      intervalMs,
      width,
      height,
      offsetX,
      offsetY,
    });
  }

  private async _tryLoadMeta(dirPath: string): Promise<AsfMeta | null> {
    try {
      const meta = await this._loadRes(`${dirPath}/metadata`, JsonAsset);
      return (meta.json ?? null) as any;
    } catch {
      return null;
    }
  }

  private async _loadFrames(dirPath: string): Promise<SpriteFrame[]> {
    return new Promise((resolve, reject) => {
      resources.loadDir(dirPath, SpriteFrame, (err, assets) => {
        if (err) {
          reject(err);
          return;
        }
        resolve((assets ?? []) as SpriteFrame[]);
      });
    });
  }

  private _orderFrames(meta: AsfMeta | null, frames: SpriteFrame[]): SpriteFrame[] {
    const frameMap = new Map<string, SpriteFrame>();
    for (const sf of frames) {
      if (!sf) continue;
      frameMap.set(sf.name, sf);
    }

    const metaFrames = meta?.frames ?? [];
    if (metaFrames.length > 0) {
      const ordered: SpriteFrame[] = [];
      let hit = 0;
      for (const f of metaFrames) {
        const base = f.replace(/\\.[^.]+$/, "");
        let sf = frameMap.get(base);
        if (!sf) {
          for (const [k, v] of frameMap) {
            if (k.endsWith(`_${base}`) || k.includes(base)) {
              sf = v;
              break;
            }
          }
        }
        if (sf) {
          ordered.push(sf);
          hit++;
        }
      }
      if (ordered.length > 0 && hit / metaFrames.length >= 0.6) return ordered;
    }

    const list = frames.slice();
    list.sort((a, b) => this._frameSortKey(a.name) - this._frameSortKey(b.name));
    return list;
  }

  private _frameSortKey(name: string): number {
    const m = name.match(/(\\d+)(?!.*\\d)/);
    if (!m) return Number.MAX_SAFE_INTEGER;
    return parseInt(m[1], 10);
  }

  private _loadRes<T>(path: string, type: new (...args: any[]) => T): Promise<T> {
    return new Promise((resolve, reject) => {
      resources.load(path, type as any, (err, asset) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(asset as T);
      });
    });
  }
}
