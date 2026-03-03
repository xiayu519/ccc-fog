export type TiledLayer = TiledImageLayer | TiledTileLayer;

export interface TiledMapJson {
  width: number;
  height: number;
  tilewidth: number;
  tileheight: number;
  hexsidelength?: number;
  orientation?: string;
  staggeraxis?: string;
  staggerindex?: string;
  layers: TiledLayer[];
}

export interface TiledImageLayer {
  type: "imagelayer";
  name: string;
  image: string;
  imagewidth: number;
  imageheight: number;
  offsetx?: number;
  offsety?: number;
  x?: number;
  y?: number;
  visible?: boolean;
  opacity?: number;
}

export interface TiledTileLayer {
  type: "tilelayer";
  name: string;
  width: number;
  height: number;
  data: number[];
  offsetx?: number;
  offsety?: number;
  visible?: boolean;
  opacity?: number;
}

