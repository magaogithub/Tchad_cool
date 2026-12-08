declare module 'shpjs' {
  export interface GeoJsonFeature {
    type: 'Feature';
    properties: Record<string, unknown>;
    geometry: {
      type: string;
      coordinates: unknown;
    } | null;
  }

  export interface GeoJsonFeatureCollection {
    type: 'FeatureCollection';
    fileName?: string;
    features: GeoJsonFeature[];
  }

  export function parseZip(
    buffer: ArrayBuffer | Uint8Array,
    whiteList?: string[]
  ): Promise<GeoJsonFeatureCollection | GeoJsonFeatureCollection[]>;

  export function parseShp(
    shp: ArrayBuffer | Uint8Array | DataView,
    prj?: string | ArrayBuffer | Uint8Array
  ): Array<{ type: string; coordinates: unknown }>;

  export function parseDbf(
    dbf: ArrayBuffer | Uint8Array | DataView,
    cpg?: string | ArrayBuffer | Uint8Array
  ): Array<Record<string, unknown>>;

  export function combine(
    parts: [Array<{ type: string; coordinates: unknown }>, Array<Record<string, unknown>>?]
  ): GeoJsonFeatureCollection;

  export default function shp(
    source:
      | ArrayBuffer
      | Uint8Array
      | {
          shp: ArrayBuffer | Uint8Array | DataView;
          dbf?: ArrayBuffer | Uint8Array | DataView;
          prj?: string | ArrayBuffer | Uint8Array;
          cpg?: string | ArrayBuffer | Uint8Array;
        }
  ): Promise<GeoJsonFeatureCollection | GeoJsonFeatureCollection[]>;
}
