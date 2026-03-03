import { _decorator, Camera, Canvas, Component, Enum, EventTouch, Input, JsonAsset, Mat4, Node, Size, Sprite, SpriteFrame, UITransform, Vec2, Vec3, input, resources } from "cc";
import { GridNode } from "./GridAStar";
import { JxqyPathFinder, PathType } from "./JxqyPathFinder";
import { FogOfWar } from "./FogOfWar";
import { PlayerMover } from "./PlayerMover";
import { safeGetComponent } from "./ComponentUtils";
import { StaggeredGrid } from "./StaggeredGrid";
import type { TiledImageLayer, TiledMapJson, TiledTileLayer } from "./Tiled2DTypes";
import { MapTiler } from "./MapTiler";
import { CameraFollow } from "./camera/CameraFollow";
import { screenPointToWorldOnZ } from "./utils/ScreenRaycast";
import { PlayerFrameAnimator } from "./player/PlayerFrameAnimator";

const { ccclass, property } = _decorator;

@ccclass("GameEntry")
export class GameEntry extends Component {
  @property({ type: Enum(PathType), tooltip: "寻路算法模式选择。" })
  public pathType: PathType = PathType.PerfectMaxPlayerTry;

  @property({ tooltip: "可移动方向数：4/8 等。影响寻路邻居扩展方式。" })
  public canMoveDirCount = 8;

  @property({ tooltip: "分段寻路每次前进的步数上限（内部寻路参数）。" })
  public stepCount = 10;

  @property({ tooltip: "简单寻路最大尝试次数（内部寻路参数）。" })
  public simpleMaxTry = 100;

  @property({ tooltip: "NPC 完美寻路最大尝试次数（内部寻路参数）。" })
  public perfectNpcMaxTry = 100;

  @property({ tooltip: "玩家完美寻路最大尝试次数（内部寻路参数）。" })
  public perfectPlayerMaxTry = 500;

  @property({ tooltip: "点击节流：两次点击最小间隔（毫秒）。" })
  public minClickIntervalMs = 40;

  @property({ tooltip: "移动中重复点同一目标是否忽略（减少重复寻路）。" })
  public ignoreSameTargetWhileMoving = true;

  @property({ tooltip: "临时关闭一次“玩家完美寻路最大尝试次数限制”（调试用）。" })
  public temporaryDisableRestrictOneShot = false;

  @property({ tooltip: "战争迷雾开关：开启后会在地图上方叠加迷雾并随揭示者挖空。" })
  public fogEnabled = false;

  @property({ tooltip: "默认揭示椭圆半径X（地图像素）。默认由玩家作为揭示者。" })
  public fogRevealRadiusX = 220;

  @property({ tooltip: "默认揭示椭圆半径Y（地图像素）。默认由玩家作为揭示者。" })
  public fogRevealRadiusY = 180;

  @property({ tooltip: "当前视野额外生成多少块地图块（缓冲），默认为0。" })
  public bufferTiles = 0;

  private _mapRoot: Node | null = null;
  private _walkRoot: Node | null = null;
  private _player: Node | null = null;
  private _playerMover: PlayerMover | null = null;
  private _camera: Camera | null = null;
  private _cameraFollow: CameraFollow | null = null;

  private _mapWidth = 0;
  private _mapHeight = 0;

  private _bgWidth = 0;
  private _bgHeight = 0;
  private _bgOffsetX = 0;
  private _bgOffsetY = 0;

  private _grid: StaggeredGrid | null = null;
  private _nodes = new Map<string, GridNode>();
  private _pathFinder: JxqyPathFinder | null = null;

  private _tileWidth = 0;
  private _tileHeight = 0;
  private _gridWidth = 0;
  private _gridHeight = 0;

  private _lastClickAt = 0;
  private _lastTargetKey: string | null = null;
  private _lastStartKey: string | null = null;

  start(): void {
    void this._startAsync();
  }

  onDestroy(): void {
    input.off(Input.EventType.TOUCH_START, this._onTouchStart, this);
  }

  private async _startAsync(): Promise<void> {
    await this._loadAndBuild();
    input.on(Input.EventType.TOUCH_START, this._onTouchStart, this);
    const fog = this.node.getComponent(FogOfWar);
    const testNode = this.node.getChildByName("testNode");
    if (fog && testNode) fog.addRevealer(testNode, 300, 200);
  }

  private async _loadAndBuild(): Promise<void> {
    const [mapJsonAsset, walkableSf] = await Promise.all([
      this._loadRes("testmap", JsonAsset),
      this._loadRes("1/spriteFrame", SpriteFrame),
    ]);

    const mapJson = mapJsonAsset.json as TiledMapJson;
    this._tileWidth = mapJson.tilewidth;
    this._tileHeight = mapJson.tileheight;



    const imageLayer = this._findImageLayer(mapJson);
    this._bgWidth = imageLayer?.imagewidth ?? mapJson.width * mapJson.tilewidth;
    this._bgHeight = imageLayer?.imageheight ?? mapJson.height * mapJson.tileheight;
    this._bgOffsetX = imageLayer?.offsetx ?? 0;
    this._bgOffsetY = imageLayer?.offsety ?? 0;
    console.log("this._bgWidth", this._bgWidth);
    console.log("this._bgHeight", this._bgHeight);
    console.log("this._bgOffsetX", this._bgOffsetX);
    console.log("this._bgOffsetY", this._bgOffsetY);
    this._grid = new StaggeredGrid(mapJson.tilewidth, mapJson.tileheight, mapJson.staggerindex);

    this._mapWidth = mapJson.width * mapJson.tilewidth + mapJson.tilewidth / 2;
    this._mapHeight = (mapJson.height - 1) * (mapJson.tileheight / 2) + mapJson.tileheight;

    this._mapRoot = new Node("MapRoot");
    this._mapRoot.parent = this.node;
    this._mapRoot.setPosition(0, 0, 0);

    const canvas = this.node.getComponent(Canvas);
    this._camera = canvas?.cameraComponent ?? null;
    if (!this._camera) {
      const camNode = this.node.getChildByName("Camera");
      this._camera = camNode?.getComponent(Camera) ?? null;
    }

    const tilerNode = new Node("MapTiler");
    tilerNode.parent = this._mapRoot;
    const tilerTransform = safeGetComponent(tilerNode, UITransform);
    tilerTransform.setContentSize(new Size(this._bgWidth, this._bgHeight));
    tilerNode.setPosition(this._mapPixelToLocal(this._bgOffsetX + this._bgWidth / 2, this._bgOffsetY + this._bgHeight / 2));

    const tiler = safeGetComponent(tilerNode, MapTiler);
    // Initialize MapTiler, pass null for target initially as player is not created yet
    tiler.bufferTiles = this.bufferTiles;
    tiler.camera = this._camera;
    tiler.init("maps/map_bg", this._bgWidth, this._bgHeight, null!);

    this._walkRoot = new Node("WalkLayer");
    this._walkRoot.parent = this._mapRoot;
    this._walkRoot.setPosition(0, 0, 0);

    const playerRoot = new Node("PlayerLayer");
    playerRoot.parent = this._mapRoot;
    playerRoot.setPosition(0, 0, 0);

    const tileLayers = this._findAllTileLayers(mapJson);
    const rawWalkLayer = tileLayers.length > 0 ? tileLayers[0] : null;
    if (!rawWalkLayer) return;
    const walkLayer = this._normalizeTileLayer(rawWalkLayer, mapJson.width, mapJson.height);
    const spawnLayer = tileLayers.length > 1 ? this._normalizeTileLayer(tileLayers[1], walkLayer.width, walkLayer.height) : null;
    this._gridWidth = walkLayer.width;
    this._gridHeight = walkLayer.height;

    this._buildNodesFromWalkLayer(walkLayer);
    this._drawObstacleTiles(walkLayer, walkableSf);

    const spawn = this._pickSpawnFromLayer(spawnLayer) ?? this._pickFallbackSpawn();
    this._player = new Node("Player");
    this._player.parent = playerRoot;
    const sp = safeGetComponent(this._player, Sprite);
    sp.sizeMode = Sprite.SizeMode.CUSTOM;
    const pt = safeGetComponent(this._player, UITransform);
    pt.setContentSize(new Size(96, 96));
    pt.setAnchorPoint(new Vec2(0.5, 0.5));
    this._playerMover = safeGetComponent(this._player, PlayerMover);

    if (spawn) {
      this._player.setPosition(this._mapPixelToLocal(spawn.x, spawn.y));
    } else {
      this._player.setPosition(0, 0, 0);
    }

    // Set target for MapTiler now that player is created
    tiler.target = this._player;

    const anim = safeGetComponent(this._player, PlayerFrameAnimator);
    try {
      await anim.loadAll();
    } catch {
      const fallback = await this._loadRes("frame_0000/spriteFrame", SpriteFrame);
      sp.spriteFrame = fallback;
    }

    if (this._camera) {
      const camNode = this._camera.node;
      this._cameraFollow = safeGetComponent(camNode, CameraFollow);
      this._cameraFollow.init({
        camera: this._camera,
        mapRoot: this._mapRoot,
        target: this._player,
        bgWidth: this._bgWidth,
        bgHeight: this._bgHeight,
        bgOffsetX: this._bgOffsetX,
        bgOffsetY: this._bgOffsetY,
        mapWidth: this._mapWidth,
        mapHeight: this._mapHeight,
      });
      this._cameraFollow.snapToTarget();
    }

    if (this.fogEnabled && this._mapRoot) {
      const fog = safeGetComponent(this.node, FogOfWar);
      fog.fogEnabled = true;
      fog.revealRadiusX = this.fogRevealRadiusX;
      fog.revealRadiusY = this.fogRevealRadiusY;
      fog.init(this._mapRoot, this._mapWidth, this._mapHeight);
      fog.addRevealer(this._player, this.fogRevealRadiusX, this.fogRevealRadiusY);
    }

    this._pathFinder = new JxqyPathFinder(this._nodes, this._gridWidth, this._gridHeight);
    this._pathFinder.canMoveDirCount = this.canMoveDirCount;
    this._pathFinder.stepCount = this.stepCount;
    this._pathFinder.simpleMaxTry = this.simpleMaxTry;
    this._pathFinder.perfectNpcMaxTry = this.perfectNpcMaxTry;
    this._pathFinder.perfectPlayerMaxTry = this.perfectPlayerMaxTry;
  }

  private _buildNodesFromWalkLayer(walkLayer: TiledTileLayer): void {
    this._nodes.clear();
    if (!this._grid) return;

    const w = walkLayer.width;
    const h = walkLayer.height;
    const data = walkLayer.data ?? [];
    if (w <= 0 || h <= 0) return;
    if (data.length !== w * h) return;

    for (let i = 0; i < data.length; i++) {
      const dx = i % w;
      const dy = Math.floor(i / w);
      const center = this._grid.coordToPixel(dx, dy);
      const value = this._isObstacleDataValue(data[i]) ? 1 : 0;
      const node = new GridNode(dx, dy, center.x, center.y, value);
      this._nodes.set(node.key, node);
    }
  }

  private _drawObstacleTiles(walkLayer: TiledTileLayer, obstacleSf: SpriteFrame): void {
    if (!this._grid || !this._walkRoot) return;
    const data = walkLayer.data ?? [];
    if (data.length === 0) return;

    this._walkRoot.removeAllChildren();
    for (let i = 0; i < data.length; i++) {
      if (!this._isObstacleDataValue(data[i])) continue;

      const dx = i % walkLayer.width;
      const dy = Math.floor(i / walkLayer.width);
      const center = this._grid.coordToPixel(dx, dy);

      const n = new Node(`o_${dx}_${dy}`);
      n.parent = this._walkRoot;
      const sp = safeGetComponent(n, Sprite);
      sp.spriteFrame = obstacleSf;
      sp.sizeMode = Sprite.SizeMode.CUSTOM;
      const tr = safeGetComponent(n, UITransform);
      tr.setContentSize(new Size(this._tileWidth, this._tileHeight));
      n.setPosition(this._mapPixelToLocal(center.x, center.y));
    }
  }

  private _onTouchStart(event: EventTouch): void {
    if (!this._grid || !this._pathFinder || !this._mapRoot || !this._player || !this._playerMover || !this._camera) return;

    const now = Date.now();
    if (this.minClickIntervalMs > 0 && now - this._lastClickAt < this.minClickIntervalMs) return;

    const screenPos = event.getLocation();
    const planeZ = this._mapRoot.worldPosition.z;
    const worldPos = screenPointToWorldOnZ(this._camera, screenPos.x, screenPos.y, planeZ);
    const invWorld = new Mat4();
    Mat4.invert(invWorld, this._mapRoot.getWorldMatrix());
    const mapLocal = new Vec3();
    Vec3.transformMat4(mapLocal, worldPos, invWorld);
    const targetPixel = this._localToMapPixel(mapLocal);
    const targetCoord = this._grid.pixelToCoord(targetPixel.x, targetPixel.y);
    const targetDx = Math.round(targetCoord.x);
    const targetDy = Math.round(targetCoord.y);
    if (!this._inGrid(targetDx, targetDy)) return;
    const targetKey = `${targetDx}_${targetDy}`;
    const targetNode = this._nodes.get(targetKey);
    if (!targetNode) return;

    const playerPixel = this._localToMapPixel(this._player.position);
    const playerCoord = this._grid.pixelToCoord(playerPixel.x, playerPixel.y);
    const startNode =
      this._getNodeByCoord(Math.round(playerCoord.x), Math.round(playerCoord.y)) ?? this._findNearestWalkableNode(playerPixel.x, playerPixel.y);
    if (!startNode || startNode.value === 1) return;
    const startKey = `${startNode.dx}_${startNode.dy}`;

    if (this.ignoreSameTargetWhileMoving && this._playerMover.isMoving && this._lastTargetKey === targetKey) {
      return;
    }
    if (this._lastTargetKey === targetKey && this._lastStartKey === startKey) {
      return;
    }

    const snapped = this._findNearestReachableTarget(startNode, targetNode);
    if (!snapped) return;

    let resetRestrict = false;
    let oldMax = 0;
    if (this.temporaryDisableRestrictOneShot && this.pathType === PathType.PerfectMaxPlayerTry) {
      oldMax = this._pathFinder.perfectPlayerMaxTry;
      this._pathFinder.perfectPlayerMaxTry = -1;
      resetRestrict = true;
    }
    const path = this._pathFinder.findPath(startNode, snapped.target, this.pathType);
    if (resetRestrict) {
      this._pathFinder.perfectPlayerMaxTry = oldMax;
      this.temporaryDisableRestrictOneShot = false;
    }
    if (path.length <= 1) return;

    const positions: Vec3[] = [];
    for (let i = 1; i < path.length; i++) {
      positions.push(this._mapPixelToLocal(path[i].px, path[i].py));
    }
    this._playerMover.walkPath(positions);
    this._lastClickAt = now;
    this._lastTargetKey = `${snapped.target.dx}_${snapped.target.dy}`;
    this._lastStartKey = startKey;
  }

  private _findNearestReachableTarget(start: GridNode, desired: GridNode): { target: GridNode } | null {
    if (!this._pathFinder) return null;

    if (desired.value === 0) {
      const direct = this._pathFinder.findPath(start, desired, this.pathType);
      if (direct.length > 1) return { target: desired };
    }

    const maxVisit = Math.max(1000, this._gridWidth * this._gridHeight);
    const queue: Array<{ dx: number; dy: number }> = [{ dx: desired.dx, dy: desired.dy }];
    const visited = new Set<string>([`${desired.dx}_${desired.dy}`]);

    while (queue.length > 0 && visited.size <= maxVisit) {
      const cur = queue.shift()!;
      const node = this._getNodeByCoord(cur.dx, cur.dy);
      if (node && node.value === 0) {
        const p = this._pathFinder.findPath(start, node, this.pathType);
        if (p.length > 1) return { target: node };
      }

      for (const n of this._findAllNeighborsCoord(cur.dx, cur.dy)) {
        if (!this._inGrid(n.dx, n.dy)) continue;
        const key = `${n.dx}_${n.dy}`;
        if (visited.has(key)) continue;
        visited.add(key);
        queue.push(n);
      }
    }

    return null;
  }

  private _findAllNeighborsCoord(dx: number, dy: number): Array<{ dx: number; dy: number }> {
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

  private _inGrid(dx: number, dy: number): boolean {
    return dx >= 0 && dx < this._gridWidth && dy >= 0 && dy < this._gridHeight;
  }

  private _getNodeByCoord(dx: number, dy: number): GridNode | null {
    if (!this._inGrid(dx, dy)) return null;
    return this._nodes.get(`${dx}_${dy}`) ?? null;
  }

  private _findNearestWalkableNode(px: number, py: number): GridNode | null {
    if (!this._grid) return null;
    const c = this._grid.pixelToCoord(px, py);
    const baseDx = Math.round(c.x);
    const baseDy = Math.round(c.y);

    let best: GridNode | null = null;
    let bestDist = Number.POSITIVE_INFINITY;

    for (let oy = -2; oy <= 2; oy++) {
      for (let ox = -2; ox <= 2; ox++) {
        const dx = baseDx + ox;
        const dy = baseDy + oy;
        const node = this._getNodeByCoord(dx, dy);
        if (!node || node.value === 1) continue;
        const ddx = px - node.px;
        const ddy = py - node.py;
        const dist = ddx * ddx + ddy * ddy;
        if (dist < bestDist) {
          bestDist = dist;
          best = node;
        }
      }
    }

    return best;
  }

  private _mapPixelToLocal(mapPixelX: number, mapPixelY: number): Vec3 {
    const x = mapPixelX - this._mapWidth / 2;
    const y = this._mapHeight / 2 - mapPixelY;
    return new Vec3(x, y, 0);
  }

  private _localToMapPixel(local: Vec3): Vec2 {
    const x = local.x + this._mapWidth / 2;
    const y = this._mapHeight / 2 - local.y;
    return new Vec2(x, y);
  }

  private _findImageLayer(mapJson: TiledMapJson): TiledImageLayer | null {
    for (const layer of mapJson.layers) {
      if (layer.type === "imagelayer") return layer as TiledImageLayer;
    }
    return null;
  }

  private _pickSpawnFromLayer(spawnLayer: TiledTileLayer | null): Vec2 | null {
    if (!this._grid) return null;
    if (!spawnLayer) return null;
    const data = spawnLayer.data ?? [];
    for (let i = 0; i < data.length; i++) {
      if (data[i] === 0) continue;
      const dx = i % spawnLayer.width;
      const dy = Math.floor(i / spawnLayer.width);
      const p = this._grid.coordToPixel(dx, dy);
      return new Vec2(p.x, p.y);
    }
    return null;
  }

  private _normalizeTileLayer(layer: TiledTileLayer, fallbackW: number, fallbackH: number): TiledTileLayer {
    const w0 = Math.max(0, layer.width ?? 0);
    const h0 = Math.max(0, layer.height ?? 0);
    const data0 = layer.data ?? [];

    let w = w0 > 0 ? w0 : Math.max(0, fallbackW);
    let h = h0 > 0 ? h0 : Math.max(0, fallbackH);

    if (w > 0 && h > 0 && data0.length === w * h) {
      return layer;
    }

    if (fallbackW > 0 && fallbackH > 0 && data0.length === fallbackW * fallbackH) {
      w = fallbackW;
      h = fallbackH;
    } else if (w > 0 && data0.length > 0 && data0.length % w === 0) {
      h = data0.length / w;
    } else if (h > 0 && data0.length > 0 && data0.length % h === 0) {
      w = data0.length / h;
    } else if (data0.length > 0 && w > 0) {
      h = Math.max(1, Math.ceil(data0.length / w));
    } else if (data0.length > 0) {
      w = data0.length;
      h = 1;
    }

    const size = Math.max(0, w * h);
    const data: number[] = new Array(size).fill(0);
    const copy = Math.min(size, data0.length);
    for (let i = 0; i < copy; i++) data[i] = data0[i];

    return { ...layer, width: w, height: h, data };
  }

  private _pickFallbackSpawn(): Vec2 | null {
    for (const n of this._nodes.values()) {
      if (n.value === 0) return new Vec2(n.px, n.py);
    }
    return null;
  }

  private _isObstacleDataValue(v: number): boolean {
    return v !== 0;
  }

  private _findAllTileLayers(mapJson: TiledMapJson): TiledTileLayer[] {
    const out: TiledTileLayer[] = [];
    for (const layer of mapJson.layers) {
      if (layer.type === "tilelayer") out.push(layer as TiledTileLayer);
    }
    return out;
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
