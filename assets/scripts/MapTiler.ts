import { _decorator, Camera, Component, Mat4, Node, Sprite, SpriteFrame, resources, Vec3, UITransform, Texture2D, view } from 'cc';
import { screenPointToWorldOnZ } from './utils/ScreenRaycast';
const { ccclass, property } = _decorator;

@ccclass('MapTiler')
export class MapTiler extends Component {
    @property
    public mapName: string = "";

    @property
    public tileWidth: number = 256;

    @property
    public tileHeight: number = 256;

    @property
    public mapWidth: number = 0;

    @property
    public mapHeight: number = 0;

    @property({ type: Node })
    public target: Node | null = null;

    @property({ type: Camera })
    public camera: Camera | null = null;

    @property({ tooltip: "Extra buffer tiles around the visible area" })
    public bufferTiles: number = 1;

    private _activeTiles: Map<string, Node> = new Map();
    private _freeNodes: Node[] = [];
    private _loadingTiles: Set<string> = new Set();
    private _mapOriginX: number = 0;
    private _mapOriginY: number = 0;
    private _tileNamePrefix: string = "";
    
    // Dynamic loading metrics
    private _visibleCols: number = 0;
    private _visibleRows: number = 0;
    private _initialized: boolean = false;

    public init(mapName: string, mapWidth: number, mapHeight: number, target: Node) {
        this.mapName = mapName;
        this.mapWidth = mapWidth;
        this.mapHeight = mapHeight;
        this.target = target;

        const parts = (this.mapName ?? "").split(/[\\/]/).filter(Boolean);
        const baseName = parts.length > 0 ? parts[parts.length - 1] : "";
        this._tileNamePrefix = baseName ? `l_${baseName}_` : "l_";
        
        this._mapOriginX = -this.mapWidth / 2;
        this._mapOriginY = this.mapHeight / 2;

        this._calculateVisibleGrid();
        this._initialized = true;
    }

    private _calculateVisibleGrid() {
        const visibleSize = view.getVisibleSize();
        const aspect = visibleSize.width / Math.max(1, visibleSize.height);

        let visibleWorldW = visibleSize.width;
        let visibleWorldH = visibleSize.height;
        if (this.camera) {
            visibleWorldH = this.camera.orthoHeight * 2;
            visibleWorldW = visibleWorldH * aspect;
        }

        const halfCols = Math.ceil(visibleWorldW / 2 / this.tileWidth) + this.bufferTiles;
        const halfRows = Math.ceil(visibleWorldH / 2 / this.tileHeight) + this.bufferTiles;

        this._visibleCols = halfCols * 2 + 1;
        this._visibleRows = halfRows * 2 + 1;

        const totalNeeded = this._visibleCols * this._visibleRows;

        this._ensureNodePool(totalNeeded);
    }

    private _ensureNodePool(count: number) {
        const currentCount = this._activeTiles.size + this._freeNodes.length;
        if (currentCount >= count) return;

        const needed = count - currentCount;
        for (let i = 0; i < needed; i++) {
            const node = this._createTileNodeInstance();
            node.active = false;
            this._freeNodes.push(node);
        }
    }

    private _createTileNodeInstance(): Node {
        const node = new Node("MapTile");
        const sprite = node.addComponent(Sprite);
        sprite.sizeMode = Sprite.SizeMode.CUSTOM;
        
        const tf = node.getComponent(UITransform) || node.addComponent(UITransform);
        tf.setContentSize(this.tileWidth, this.tileHeight);
        
        node.parent = this.node;
        return node;
    }

    update(dt: number) {
        if (!this.camera || !this._initialized) return;
        this._updateTiles();
    }

    private _updateTiles() {
        if (!this.camera) return;

        const visibleSize = view.getVisibleSize();
        const sw = visibleSize.width;
        const sh = visibleSize.height;

        const planeZ = this.node.worldPosition.z;
        const w0 = screenPointToWorldOnZ(this.camera, 0, 0, planeZ);
        const w1 = screenPointToWorldOnZ(this.camera, sw, 0, planeZ);
        const w2 = screenPointToWorldOnZ(this.camera, 0, sh, planeZ);
        const w3 = screenPointToWorldOnZ(this.camera, sw, sh, planeZ);

        const invWorld = new Mat4();
        Mat4.invert(invWorld, this.node.getWorldMatrix());
        const l0 = new Vec3();
        const l1 = new Vec3();
        const l2 = new Vec3();
        const l3 = new Vec3();
        Vec3.transformMat4(l0, w0, invWorld);
        Vec3.transformMat4(l1, w1, invWorld);
        Vec3.transformMat4(l2, w2, invWorld);
        Vec3.transformMat4(l3, w3, invWorld);

        const minLocalX = Math.min(l0.x, l1.x, l2.x, l3.x);
        const maxLocalX = Math.max(l0.x, l1.x, l2.x, l3.x);
        const minLocalY = Math.min(l0.y, l1.y, l2.y, l3.y);
        const maxLocalY = Math.max(l0.y, l1.y, l2.y, l3.y);

        const pX1 = minLocalX + this.mapWidth / 2;
        const pX2 = maxLocalX + this.mapWidth / 2;
        const minPx = Math.min(pX1, pX2);
        const maxPx = Math.max(pX1, pX2);

        const pY1 = this.mapHeight / 2 - minLocalY;
        const pY2 = this.mapHeight / 2 - maxLocalY;
        const minPy = Math.min(pY1, pY2);
        const maxPy = Math.max(pY1, pY2);

        // Convert to Grid Indices
        // minCol: Floor to include the tile containing the start pixel
        const baseMinCol = Math.floor(minPx / this.tileWidth);
        // maxCol: Ceil-1 to include the tile containing the end pixel, but exclude the tile starting exactly at the boundary
        // e.g. if maxPx = 256 (tileWidth 256), ceil(1) - 1 = 0. We only need tile 0.
        // e.g. if maxPx = 256.1, ceil(1.004) - 1 = 1. We need tile 0 and 1.
        const baseMaxCol = Math.ceil(maxPx / this.tileWidth) - 1;

        const baseMinRow = Math.floor(minPy / this.tileHeight);
        const baseMaxRow = Math.ceil(maxPy / this.tileHeight) - 1;

        // Apply buffer
        const minCol = baseMinCol - this.bufferTiles;
        const maxCol = baseMaxCol + this.bufferTiles;
        const minRow = baseMinRow - this.bufferTiles;
        const maxRow = baseMaxRow + this.bufferTiles;

        // Clamp to map bounds
        const mapMaxCols = Math.ceil(this.mapWidth / this.tileWidth);
        const mapMaxRows = Math.ceil(this.mapHeight / this.tileHeight);

        const clampedMinCol = Math.max(0, minCol);
        const clampedMaxCol = Math.min(mapMaxCols - 1, maxCol);
        const clampedMinRow = Math.max(0, minRow);
        const clampedMaxRow = Math.min(mapMaxRows - 1, maxRow);

        const neededTiles = new Set<string>();

        // 1. Identify needed tiles
        for (let r = clampedMinRow; r <= clampedMaxRow; r++) {
            for (let c = clampedMinCol; c <= clampedMaxCol; c++) {
                neededTiles.add(`${r}_${c}`);
            }
        }

        // 2. Recycle unused tiles
        for (const [key, node] of this._activeTiles) {
            if (!neededTiles.has(key)) {
                this._activeTiles.delete(key);
                this._recycleNode(node);
            }
        }

        // 3. Load/Assign new tiles
        for (const key of neededTiles) {
            if (!this._activeTiles.has(key)) {
                // Check if already loading
                if (this._loadingTiles.has(key)) continue;

                // Get a free node
                let node = this._freeNodes.pop();
                if (!node) {
                    node = this._createTileNodeInstance();
                }

                this._setupTile(node, key);
            }
        }
    }


    private _recycleNode(node: Node) {
        node.active = false;
        const sprite = node.getComponent(Sprite);
        if (sprite) {
            sprite.spriteFrame = null;
        }
        this._freeNodes.push(node);
    }

    private _setupTile(node: Node, key: string) {
        const parts = key.split('_');
        const row = parseInt(parts[0]);
        const col = parseInt(parts[1]);

        // Position
        const tileCenterX = col * this.tileWidth + this.tileWidth / 2;
        const tileCenterY = row * this.tileHeight + this.tileHeight / 2;
        const localX = tileCenterX + this._mapOriginX;
        const localY = this._mapOriginY - tileCenterY;
        
        node.setPosition(localX, localY, 0);
        node.name = `Tile_${key}`;
        
        // Add to active map immediately to reserve the node
        this._activeTiles.set(key, node);
        
        // Load content
        this._loadTileContent(node, key, row, col);
    }

    private _loadTileContent(node: Node, key: string, row: number, col: number) {
        this._loadingTiles.add(key);
        const newPath = `${this.mapName}/${this._tileNamePrefix}${key}`;
        const legacyPath = `${this.mapName}/${key}`;

        const loadAt = (path: string, onFail: () => void) => {
            resources.load(path, Texture2D, (err, texture) => {
                if (err) {
                    resources.load(path + "/spriteFrame", SpriteFrame, (err2, sf) => {
                        if (!err2 && sf) {
                            if (this._activeTiles.get(key) !== node) return;
                            const sprite = node.getComponent(Sprite);
                            if (sprite) {
                                sprite.spriteFrame = sf;
                                node.active = true;
                            }
                            this._loadingTiles.delete(key);
                            return;
                        }
                        onFail();
                    });
                    return;
                }

                if (this._activeTiles.get(key) !== node) return;
                const spriteFrame = new SpriteFrame();
                spriteFrame.texture = texture;
                const sprite = node.getComponent(Sprite);
                if (sprite) {
                    sprite.spriteFrame = spriteFrame;
                    node.active = true;
                }
                this._loadingTiles.delete(key);
            });
        };

        loadAt(newPath, () => {
            loadAt(legacyPath, () => {
                this._loadingTiles.delete(key);
                if (this._activeTiles.get(key) !== node) return;
                node.active = false;
            });
        });
    }
}
