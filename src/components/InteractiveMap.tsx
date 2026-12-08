import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import maplibreWorkerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';

maplibregl.setWorkerUrl(maplibreWorkerUrl);
import {
  Check,
  Compass,
  Download,
  EyeOff,
  Layers,
  MapPin,
  Pencil,
  Ruler,
  Satellite,
  Search,
  Square,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import {
  AdminRegion,
  CHAD_REGIONS,
  CHAD_URBAN_SAMPLES,
  UrbanStationSample,
  buildChadProvincesGeoJson,
  buildHydrographyGeoJson,
} from '../data/chadGeography.ts';
import {
  AcquiredIndexLayerResponse,
  SYMBOLOGY_PALETTES,
  SymbologyPaletteId,
} from '../data/satelliteCatalog.ts';
import { computePrioritySites } from '../utils/climateEngines.ts';
import { exportGeoJsonFile } from '../utils/exportTools.ts';
import { ParsedSpatialZone, parseSpatialZoneFiles } from '../utils/spatialFileImport.ts';

export type BasemapId = 'topo' | 'light' | 'dark' | 'osm' | 'satellite';

export interface LayerState {
  id: string;
  group: 'Thermique' | 'Végétation & Sol' | 'Vulnérabilité & Priorités' | 'Hydrographie & Terrain';
  label: string;
  source: string;
  date: string;
  resolution: string;
  status: string;
  visible: boolean;
  opacity: number;
}

const INITIAL_LAYERS: LayerState[] = [
  {
    id: 'lst_provinces',
    group: 'Thermique',
    label: 'Température de surface (LST MODIS / Landsat)',
    source: 'MODIS/061/MOD11A2 & ERA5-Land',
    date: 'Flux GEE en direct',
    resolution: '1000 m / 11 km',
    status: 'Google Earth Engine',
    visible: true,
    opacity: 0.42,
  },
  {
    id: 'uhi_hotspots',
    group: 'Thermique',
    label: 'Îlots de chaleur urbains (Z-score)',
    source: 'MODIS LST & Sentinel-2',
    date: 'Flux GEE en direct',
    resolution: 'Stations urbaines',
    status: 'Google Earth Engine',
    visible: true,
    opacity: 0.9,
  },
  {
    id: 'ndvi_overlay',
    group: 'Végétation & Sol',
    label: 'Indice de végétation NDVI & Couvert arboré',
    source: 'MOD13Q1 / Sentinel-2 & ESA WorldCover',
    date: 'Flux GEE en direct',
    resolution: '10 m - 250 m',
    status: 'Google Earth Engine',
    visible: false,
    opacity: 0.45,
  },
  {
    id: 'priority_sites',
    group: 'Vulnérabilité & Priorités',
    label: 'Sites prioritaires de plantation (Score 0 à 100)',
    source: 'Moteur multicritère TCHAD COOL',
    date: 'Observations actives',
    resolution: 'Parcelle / îlot',
    status: 'Calculé sur données GEE',
    visible: true,
    opacity: 0.95,
  },
  {
    id: 'hydro_network',
    group: 'Hydrographie & Terrain',
    label: 'Réseau hydrographique (Chari, Logone, Batha)',
    source: 'JRC/GSW1_4 & Référentiel national',
    date: '1984 - 2021',
    resolution: '30 m',
    status: 'Référentiel vectoriel',
    visible: true,
    opacity: 0.85,
  },
  {
    id: 'admin_borders',
    group: 'Hydrographie & Terrain',
    label: 'Limites provinciales & zones d’étude',
    source: 'Référentiel administratif Tchad',
    date: '2026',
    resolution: 'Vecteur',
    status: 'Actif',
    visible: true,
    opacity: 0.9,
  },
];

function buildRasterStyle(basemap: BasemapId): maplibregl.StyleSpecification {
  const tileMap: Record<BasemapId, { tiles: string[]; attribution: string; maxzoom?: number }> = {
    topo: {
      tiles: [
        'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
        'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
        'https://c.tile.opentopomap.org/{z}/{x}/{y}.png',
      ],
      attribution: '© OpenStreetMap · © OpenTopoMap (CC-BY-SA)',
      maxzoom: 17,
    },
    light: {
      tiles: ['https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png'],
      attribution: '© OpenStreetMap · © CARTO',
    },
    dark: {
      tiles: ['https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png'],
      attribution: '© OpenStreetMap · © CARTO',
    },
    osm: {
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      attribution: '© OpenStreetMap contributors',
    },
    satellite: {
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      attribution: '© Esri World Imagery',
    },
  };

  const chosen = tileMap[basemap];
  return {
    version: 8,
    sources: {
      basemap: {
        type: 'raster',
        tiles: chosen.tiles,
        tileSize: 256,
        maxzoom: chosen.maxzoom ?? 19,
        attribution: chosen.attribution,
      },
    },
    layers: [
      {
        id: 'basemap-layer',
        type: 'raster',
        source: 'basemap',
      },
    ],
  };
}

function haversineKm(a: [number, number], b: [number, number]): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const x =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

function computePolygonAreaKm2(coords: [number, number][]): number {
  if (coords.length < 3) return 0;
  const R = 6371;
  let area = 0;
  for (let i = 0; i < coords.length; i++) {
    const [lon1, lat1] = coords[i];
    const [lon2, lat2] = coords[(i + 1) % coords.length];
    area +=
      ((lon2 - lon1) * Math.PI) /
      180 *
      (2 + Math.sin((lat1 * Math.PI) / 180) + Math.sin((lat2 * Math.PI) / 180));
  }
  return Math.abs((area * R * R) / 2);
}

function buildRectangleRing(a: [number, number], b: [number, number]): [number, number][] {
  const minLng = Math.min(a[0], b[0]);
  const maxLng = Math.max(a[0], b[0]);
  const minLat = Math.min(a[1], b[1]);
  const maxLat = Math.max(a[1], b[1]);
  return [
    [minLng, minLat],
    [maxLng, minLat],
    [maxLng, maxLat],
    [minLng, maxLat],
  ];
}

type DrawMode = 'none' | 'distance' | 'polygon' | 'rectangle';

interface InteractiveMapProps {
  selectedProvinceId: string;
  onSelectProvince: (id: string) => void;
  defaultThemeDark?: boolean;
  regions?: AdminRegion[];
  stations?: UrbanStationSample[];
  seasonLabel?: string;
  isLiveGee?: boolean;
  onMapSnapshotReady?: (getter: () => string | null) => void;
  onSaveStudyZone?: (zone: {
    name: string;
    province: string;
    areaKm2: number;
    centerLat: number;
    centerLng: number;
    geojsonText: string;
  }) => Promise<void>;
  computedOverlay?: AcquiredIndexLayerResponse | null;
  onClearComputedOverlay?: () => void;
  onChangeOverlayPalette?: (paletteId: SymbologyPaletteId) => void;
  overlayBusy?: boolean;
  onSendPolygonToWorkbench?: (
    polygon: [number, number][],
    areaKm2: number,
    label?: string
  ) => void;
  onImportedSpatialZone?: (parsed: ParsedSpatialZone) => void;
  highlightedZone?: ParsedSpatialZone | null;
  compact?: boolean;
}

export function InteractiveMap({
  selectedProvinceId,
  onSelectProvince,
  regions = CHAD_REGIONS,
  stations = CHAD_URBAN_SAMPLES,
  seasonLabel = 'Période actuelle',
  isLiveGee = false,
  onMapSnapshotReady,
  onSaveStudyZone,
  computedOverlay = null,
  onClearComputedOverlay,
  onChangeOverlayPalette,
  overlayBusy = false,
  onSendPolygonToWorkbench,
  onImportedSpatialZone,
  highlightedZone = null,
  compact = false,
}: InteractiveMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);

  // OpenTopoMap is the default basemap as requested
  const [basemap, setBasemap] = useState<BasemapId>('topo');
  const [layers, setLayers] = useState<LayerState[]>(INITIAL_LAYERS);
  const [showLayerPanel, setShowLayerPanel] = useState(!compact);
  const [rasterOpacity, setRasterOpacity] = useState<number>(0.88);
  const [searchQuery, setSearchQuery] = useState('');

  // Drawing state
  const [drawMode, setDrawMode] = useState<DrawMode>('none');
  const [drawPoints, setDrawPoints] = useState<[number, number][]>([]);
  const [drawingLocked, setDrawingLocked] = useState<boolean>(false);

  const [importedZone, setImportedZone] = useState<ParsedSpatialZone | null>(highlightedZone);
  const [zoneNameInput, setZoneNameInput] = useState('');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [cursorCoords, setCursorCoords] = useState<{ lat: number; lng: number }>({
    lat: 12.1348,
    lng: 15.0557,
  });
  const [inspectedInfo, setInspectedInfo] = useState<{
    title: string;
    subtitle: string;
    metrics: { label: string; value: string }[];
  } | null>(null);

  // Refs synced for MapLibre native handlers
  const drawModeRef = useRef<DrawMode>(drawMode);
  drawModeRef.current = drawMode;
  const drawPointsRef = useRef<[number, number][]>(drawPoints);
  drawPointsRef.current = drawPoints;
  const drawingLockedRef = useRef<boolean>(drawingLocked);
  drawingLockedRef.current = drawingLocked;
  const hoverCoordRef = useRef<[number, number] | null>(null);

  const computedOverlayRef = useRef<AcquiredIndexLayerResponse | null>(computedOverlay);
  computedOverlayRef.current = computedOverlay;
  const rasterOpacityRef = useRef<number>(rasterOpacity);
  rasterOpacityRef.current = rasterOpacity;
  const importedZoneRef = useRef<ParsedSpatialZone | null>(importedZone);
  importedZoneRef.current = importedZone;

  const tempVals = regions.map((r) => r.lstMeanDryC);
  const tLow = Math.floor(Math.min(...tempVals, 27));
  const tHigh = Math.ceil(Math.max(...tempVals, 35));
  const tMid = Number(((tLow + tHigh) / 2).toFixed(1));

  const priorityScored = computePrioritySites(stations, {
    thermal: 25,
    population: 20,
    vegetationDeficit: 20,
    socialProximity: 15,
    waterAndEcology: 10,
    tenureFeasibility: 10,
  });

  const buildStationsGeo = () => ({
    type: 'FeatureCollection' as const,
    features: priorityScored.map((p) => ({
      type: 'Feature' as const,
      properties: {
        id: p.sample.id,
        name: p.sample.name,
        city: p.sample.city,
        provinceId: p.sample.provinceId,
        lstCelsius: p.sample.lstCelsius,
        ndvi: p.sample.ndvi,
        priorityScore: p.score,
        popDensityKm2: p.sample.popDensityKm2,
        landUse: p.sample.landUse,
      },
      geometry: {
        type: 'Point' as const,
        coordinates: [p.sample.lng, p.sample.lat],
      },
    })),
  });

  const renderDrawGeometryToSource = useCallback(
    (
      map: maplibregl.Map,
      mode: DrawMode,
      pts: [number, number][],
      locked: boolean,
      hover: [number, number] | null
    ) => {
      const solidSrc = map.getSource('measure-source') as maplibregl.GeoJSONSource | undefined;
      const previewSrc = map.getSource('measure-preview-source') as
        | maplibregl.GeoJSONSource
        | undefined;
      if (!solidSrc || !previewSrc) return;

      type GeoFeat = {
        type: 'Feature';
        properties: Record<string, never>;
        geometry:
          | { type: 'Point'; coordinates: [number, number] }
          | { type: 'LineString'; coordinates: [number, number][] }
          | { type: 'Polygon'; coordinates: [number, number][][] };
      };

      const solidFeatures: GeoFeat[] = pts.map((pt) => ({
        type: 'Feature',
        properties: {},
        geometry: { type: 'Point', coordinates: pt },
      }));

      const previewFeatures: GeoFeat[] = [];

      if (mode === 'distance') {
        if (pts.length >= 2) {
          solidFeatures.push({
            type: 'Feature',
            properties: {},
            geometry: { type: 'LineString', coordinates: pts },
          });
        }
        if (!locked && pts.length >= 1 && hover) {
          previewFeatures.push({
            type: 'Feature',
            properties: {},
            geometry: { type: 'LineString', coordinates: [pts[pts.length - 1], hover] },
          });
        }
      } else if (mode === 'polygon') {
        if (pts.length >= 3) {
          solidFeatures.push({
            type: 'Feature',
            properties: {},
            geometry: { type: 'Polygon', coordinates: [[...pts, pts[0]]] },
          });
        } else if (pts.length === 2) {
          solidFeatures.push({
            type: 'Feature',
            properties: {},
            geometry: { type: 'LineString', coordinates: pts },
          });
        }
        if (!locked && pts.length >= 1 && hover) {
          const rubberRing =
            pts.length >= 2 ? [pts[pts.length - 1], hover, pts[0]] : [pts[0], hover];
          previewFeatures.push({
            type: 'Feature',
            properties: {},
            geometry: { type: 'LineString', coordinates: rubberRing },
          });
          if (pts.length >= 2) {
            previewFeatures.push({
              type: 'Feature',
              properties: {},
              geometry: { type: 'Polygon', coordinates: [[...pts, hover, pts[0]]] },
            });
          }
        }
      } else if (mode === 'rectangle') {
        if (pts.length === 4) {
          solidFeatures.push({
            type: 'Feature',
            properties: {},
            geometry: { type: 'Polygon', coordinates: [[...pts, pts[0]]] },
          });
        } else if (pts.length === 1 && hover && !locked) {
          const rectRing = buildRectangleRing(pts[0], hover);
          previewFeatures.push({
            type: 'Feature',
            properties: {},
            geometry: { type: 'Polygon', coordinates: [[...rectRing, rectRing[0]]] },
          });
        }
      }

      solidSrc.setData({ type: 'FeatureCollection', features: solidFeatures });
      previewSrc.setData({ type: 'FeatureCollection', features: previewFeatures });
    },
    []
  );

  const addVectorLayers = (map: maplibregl.Map, currentLayers: LayerState[]) => {
    const provincesGeo = buildChadProvincesGeoJson(regions);
    const hydroGeo = buildHydrographyGeoJson();
    const stationsGeo = buildStationsGeo();

    if (!map.getSource('chad-provinces')) {
      map.addSource('chad-provinces', { type: 'geojson', data: provincesGeo });
    }
    if (!map.getSource('chad-hydro')) {
      map.addSource('chad-hydro', { type: 'geojson', data: hydroGeo });
    }
    if (!map.getSource('chad-stations')) {
      map.addSource('chad-stations', { type: 'geojson', data: stationsGeo });
    }
    if (!map.getSource('measure-source')) {
      map.addSource('measure-source', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }
    if (!map.getSource('measure-preview-source')) {
      map.addSource('measure-preview-source', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }
    if (!map.getSource('imported-zone')) {
      map.addSource('imported-zone', {
        type: 'geojson',
        data: (importedZoneRef.current?.geojson as maplibregl.GeoJSONSourceSpecification['data']) || {
          type: 'FeatureCollection',
          features: [],
        },
      });
    }
    if (!map.getSource('computed-zone-boundary')) {
      map.addSource('computed-zone-boundary', {
        type: 'geojson',
        data: { type: 'FeatureCollection', features: [] },
      });
    }

    const lstLayer = currentLayers.find((l) => l.id === 'lst_provinces');
    const ndviLayer = currentLayers.find((l) => l.id === 'ndvi_overlay');
    const hydroLayer = currentLayers.find((l) => l.id === 'hydro_network');
    const adminLayer = currentLayers.find((l) => l.id === 'admin_borders');
    const uhiLayer = currentLayers.find((l) => l.id === 'uhi_hotspots');
    const prioLayer = currentLayers.find((l) => l.id === 'priority_sites');

    if (!map.getLayer('lst-fill')) {
      map.addLayer({
        id: 'lst-fill',
        type: 'fill',
        source: 'chad-provinces',
        layout: { visibility: lstLayer?.visible ? 'visible' : 'none' },
        paint: {
          'fill-color': [
            'interpolate',
            ['linear'],
            ['get', 'lstMeanDryC'],
            tLow,
            '#83B98A',
            tMid,
            '#F49A38',
            tHigh,
            '#D9534F',
          ],
          'fill-opacity': lstLayer?.opacity ?? 0.42,
        },
      });
    }

    if (!map.getLayer('ndvi-fill')) {
      map.addLayer({
        id: 'ndvi-fill',
        type: 'fill',
        source: 'chad-provinces',
        layout: { visibility: ndviLayer?.visible ? 'visible' : 'none' },
        paint: {
          'fill-color': [
            'interpolate',
            ['linear'],
            ['get', 'ndviMean'],
            0.05,
            '#D9534F',
            0.2,
            '#F49A38',
            0.35,
            '#83B98A',
            0.48,
            '#123D32',
          ],
          'fill-opacity': ndviLayer?.opacity ?? 0.45,
        },
      });
    }

    if (!map.getLayer('admin-outline')) {
      map.addLayer({
        id: 'admin-outline',
        type: 'line',
        source: 'chad-provinces',
        layout: { visibility: adminLayer?.visible ? 'visible' : 'none' },
        paint: {
          'line-color': '#247A58',
          'line-width': 1.4,
          'line-opacity': adminLayer?.opacity ?? 0.9,
        },
      });
    }

    if (!map.getLayer('hydro-lines')) {
      map.addLayer({
        id: 'hydro-lines',
        type: 'line',
        source: 'chad-hydro',
        layout: { visibility: hydroLayer?.visible ? 'visible' : 'none' },
        paint: {
          'line-color': '#3298C7',
          'line-width': 2.4,
          'line-opacity': hydroLayer?.opacity ?? 0.85,
        },
      });
    }

    if (!map.getLayer('uhi-circles')) {
      map.addLayer({
        id: 'uhi-circles',
        type: 'circle',
        source: 'chad-stations',
        layout: { visibility: uhiLayer?.visible ? 'visible' : 'none' },
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['get', 'lstCelsius'], tLow, 7, tHigh, 14],
          'circle-color': [
            'interpolate',
            ['linear'],
            ['get', 'lstCelsius'],
            tLow,
            '#3298C7',
            tMid,
            '#F49A38',
            tHigh,
            '#D9534F',
          ],
          'circle-opacity': uhiLayer?.opacity ?? 0.9,
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#FFFFFF',
        },
      });
    }

    if (!map.getLayer('priority-rings')) {
      map.addLayer({
        id: 'priority-rings',
        type: 'circle',
        source: 'chad-stations',
        layout: { visibility: prioLayer?.visible ? 'visible' : 'none' },
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['get', 'priorityScore'], 55, 10, 90, 18],
          'circle-color': 'rgba(36, 122, 88, 0.14)',
          'circle-stroke-color': '#247A58',
          'circle-stroke-width': 2,
          'circle-opacity': prioLayer?.opacity ?? 0.95,
        },
      });
    }

    if (!map.getLayer('imported-zone-fill')) {
      map.addLayer({
        id: 'imported-zone-fill',
        type: 'fill',
        source: 'imported-zone',
        paint: {
          'fill-color': '#2563EB',
          'fill-opacity': 0.14,
        },
      });
      map.addLayer({
        id: 'imported-zone-line',
        type: 'line',
        source: 'imported-zone',
        paint: {
          'line-color': '#2563EB',
          'line-width': 2.5,
        },
      });
    }

    if (!map.getLayer('computed-zone-outline')) {
      map.addLayer({
        id: 'computed-zone-outline',
        type: 'line',
        source: 'computed-zone-boundary',
        paint: {
          'line-color': '#FFFFFF',
          'line-width': 2.5,
          'line-dasharray': [2, 1.5],
        },
      });
    }

    if (!map.getLayer('measure-preview-fill')) {
      map.addLayer({
        id: 'measure-preview-fill',
        type: 'fill',
        source: 'measure-preview-source',
        paint: {
          'fill-color': '#F49A38',
          'fill-opacity': 0.14,
        },
      });
      map.addLayer({
        id: 'measure-preview-line',
        type: 'line',
        source: 'measure-preview-source',
        paint: {
          'line-color': '#F49A38',
          'line-width': 2,
          'line-dasharray': [2, 2],
        },
      });
    }

    if (!map.getLayer('measure-fill')) {
      map.addLayer({
        id: 'measure-fill',
        type: 'fill',
        source: 'measure-source',
        paint: {
          'fill-color': '#F49A38',
          'fill-opacity': 0.22,
        },
      });
      map.addLayer({
        id: 'measure-line',
        type: 'line',
        source: 'measure-source',
        paint: {
          'line-color': '#F49A38',
          'line-width': 2.6,
        },
      });
      map.addLayer({
        id: 'measure-pts',
        type: 'circle',
        source: 'measure-source',
        filter: ['==', '$type', 'Point'],
        paint: {
          'circle-radius': 5.5,
          'circle-color': '#123D32',
          'circle-stroke-color': '#FFFFFF',
          'circle-stroke-width': 2,
        },
      });
    }

    renderDrawGeometryToSource(
      map,
      drawModeRef.current,
      drawPointsRef.current,
      drawingLockedRef.current,
      hoverCoordRef.current
    );
  };

  const syncComputedOverlayOnMap = (
    map: maplibregl.Map,
    overlay: AcquiredIndexLayerResponse | null,
    opacityValue: number
  ) => {
    if (!map.isStyleLoaded()) return;

    if (map.getLayer('gee-raster-layer')) {
      map.removeLayer('gee-raster-layer');
    }
    if (map.getSource('gee-raster-source')) {
      map.removeSource('gee-raster-source');
    }

    const boundarySrc = map.getSource('computed-zone-boundary') as
      | maplibregl.GeoJSONSource
      | undefined;

    if (!overlay) {
      if (boundarySrc) {
        boundarySrc.setData({ type: 'FeatureCollection', features: [] });
      }
      return;
    }

    const tileOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    map.addSource('gee-raster-source', {
      type: 'raster',
      tiles: [`${tileOrigin}${overlay.tileUrlTemplate}`],
      tileSize: 256,
      minzoom: 3,
      maxzoom: 18,
    });

    const beforeLayerId = map.getLayer('admin-outline') ? 'admin-outline' : undefined;
    map.addLayer(
      {
        id: 'gee-raster-layer',
        type: 'raster',
        source: 'gee-raster-source',
        paint: {
          'raster-opacity': opacityValue,
          'raster-fade-duration': 120,
        },
      },
      beforeLayerId
    );

    if (boundarySrc) {
      const [w, s, e, n] = overlay.bbox;
      const ring: [number, number][] =
        overlay.polygon && overlay.polygon.length >= 3
          ? [...overlay.polygon, overlay.polygon[0]]
          : [
              [w, s],
              [e, s],
              [e, n],
              [w, n],
              [w, s],
            ];
      boundarySrc.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'Polygon',
              coordinates: [ring],
            },
          },
        ],
      });
    }

    const [w, s, e, n] = overlay.bbox;
    if (Number.isFinite(w) && Number.isFinite(s) && Number.isFinite(e) && Number.isFinite(n)) {
      map.fitBounds(
        [
          [w, s],
          [e, n],
        ],
        { padding: 48, duration: 850, maxZoom: 13.5 }
      );
    }
  };

  useEffect(() => {
    if (!containerRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: buildRasterStyle(basemap),
      center: [18.5, 13.8],
      zoom: compact ? 4.4 : 4.9,
      canvasContextAttributes: { preserveDrawingBuffer: true },
    });

    map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');
    map.addControl(new maplibregl.ScaleControl({ maxWidth: 120, unit: 'metric' }), 'bottom-right');

    map.on('load', () => {
      addVectorLayers(map, layers);
      if (computedOverlayRef.current) {
        syncComputedOverlayOnMap(map, computedOverlayRef.current, rasterOpacityRef.current);
      } else if (importedZoneRef.current) {
        const [w, s, e, n] = importedZoneRef.current.bbox;
        map.fitBounds(
          [
            [w, s],
            [e, n],
          ],
          { padding: 48, duration: 850, maxZoom: 13.5 }
        );
      }
    });

    map.on('error', (err) => {
      if (err?.error?.message && !err.error.message.includes('AJAXError')) {
        console.warn('MapLibre notice:', err.error.message);
      }
    });

    map.on('mousemove', (e: maplibregl.MapMouseEvent) => {
      const coord: [number, number] = [
        Number(e.lngLat.lng.toFixed(6)),
        Number(e.lngLat.lat.toFixed(6)),
      ];
      setCursorCoords({
        lat: Number(e.lngLat.lat.toFixed(4)),
        lng: Number(e.lngLat.lng.toFixed(4)),
      });

      if (drawModeRef.current !== 'none' && !drawingLockedRef.current) {
        hoverCoordRef.current = coord;
        renderDrawGeometryToSource(
          map,
          drawModeRef.current,
          drawPointsRef.current,
          false,
          coord
        );
      }
    });

    map.on('dblclick', (e: maplibregl.MapMouseEvent) => {
      if (drawModeRef.current === 'polygon' || drawModeRef.current === 'distance') {
        e.preventDefault();
        if (
          (drawModeRef.current === 'polygon' && drawPointsRef.current.length >= 3) ||
          (drawModeRef.current === 'distance' && drawPointsRef.current.length >= 2)
        ) {
          setDrawingLocked(true);
          hoverCoordRef.current = null;
        }
      }
    });

    map.on('click', (e: maplibregl.MapMouseEvent) => {
      const currentMode = drawModeRef.current;
      if (currentMode !== 'none') {
        if (drawingLockedRef.current) return;
        const pt: [number, number] = [
          Number(e.lngLat.lng.toFixed(6)),
          Number(e.lngLat.lat.toFixed(6)),
        ];

        if (currentMode === 'rectangle') {
          if (drawPointsRef.current.length === 0) {
            setDrawPoints([pt]);
          } else {
            const rectRing = buildRectangleRing(drawPointsRef.current[0], pt);
            setDrawPoints(rectRing);
            setDrawingLocked(true);
            hoverCoordRef.current = null;
          }
          return;
        }

        // Prevent duplicate consecutive clicks (from dblclick)
        const prevPts = drawPointsRef.current;
        const last = prevPts[prevPts.length - 1];
        if (last && Math.abs(last[0] - pt[0]) < 1e-6 && Math.abs(last[1] - pt[1]) < 1e-6) {
          return;
        }
        setDrawPoints((prev) => [...prev, pt]);
        return;
      }

      const stationHits = map.queryRenderedFeatures(e.point, {
        layers: ['uhi-circles', 'priority-rings'],
      });
      if (stationHits.length > 0) {
        const props = stationHits[0].properties as Record<string, string | number>;
        setInspectedInfo({
          title: String(props.name),
          subtitle: `${props.city} · Station urbaine (${isLiveGee ? 'Google Earth Engine' : seasonLabel})`,
          metrics: [
            { label: 'LST surface (MODIS)', value: `${Number(props.lstCelsius).toFixed(1)} °C` },
            { label: 'NDVI moyen (Sentinel-2)', value: Number(props.ndvi).toFixed(3) },
            { label: 'Score de priorité', value: `${Number(props.priorityScore).toFixed(1)} / 100` },
            { label: 'Densité estimée', value: `${Number(props.popDensityKm2).toLocaleString('fr-FR')} hab/km²` },
          ],
        });
        return;
      }

      const provHits = map.queryRenderedFeatures(e.point, { layers: ['lst-fill', 'ndvi-fill'] });
      if (provHits.length > 0) {
        const props = provHits[0].properties as Record<string, string | number>;
        onSelectProvince(String(props.id));
        setInspectedInfo({
          title: String(props.name),
          subtitle: `Chef-lieu : ${props.capital} · Zone ${props.climateZone}`,
          metrics: [
            { label: 'Air 2 m (ERA5-Land)', value: `${Number(props.airTemp2mMeanC).toFixed(1)} °C` },
            { label: 'LST jour (MODIS)', value: `${Number(props.lstMeanDryC).toFixed(1)} °C` },
            { label: 'LST nuit (MODIS)', value: `${Number(props.lstMeanWetC).toFixed(1)} °C` },
            { label: 'NDVI moyen', value: Number(props.ndviMean).toFixed(3) },
            { label: 'Couvert arboré (WorldCover)', value: `${Number(props.treeCoverPct).toFixed(1)} %` },
          ],
        });
      }
    });

    mapRef.current = map;

    if (onMapSnapshotReady) {
      onMapSnapshotReady(() => {
        try {
          return map.getCanvas().toDataURL('image/png');
        } catch {
          return null;
        }
      });
    }

    return () => {
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Toggle doubleClickZoom & cursor cleanly when draw mode changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (drawMode !== 'none' && !drawingLocked) {
      map.doubleClickZoom.disable();
      map.getCanvas().style.cursor = 'crosshair';
    } else {
      map.doubleClickZoom.enable();
      map.getCanvas().style.cursor = '';
    }
  }, [drawMode, drawingLocked]);

  // Switch basemap dynamically and restore vector + GEE raster overlays
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.setStyle(buildRasterStyle(basemap));
    map.once('style.load', () => {
      addVectorLayers(map, layers);
      if (computedOverlayRef.current) {
        syncComputedOverlayOnMap(map, computedOverlayRef.current, rasterOpacityRef.current);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basemap]);

  // Render or clear live GEE clipped raster tile layer
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (map.isStyleLoaded()) {
      syncComputedOverlayOnMap(map, computedOverlay, rasterOpacity);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [computedOverlay]);

  // Sync external highlighted zone (e.g. shapefile imported in Workbench)
  useEffect(() => {
    if (!highlightedZone) return;
    setImportedZone(highlightedZone);
    const map = mapRef.current;
    if (map && map.isStyleLoaded()) {
      const src = map.getSource('imported-zone') as maplibregl.GeoJSONSource | undefined;
      if (src) {
        src.setData(highlightedZone.geojson as maplibregl.GeoJSONSourceSpecification['data']);
      }
      const [w, s, e, n] = highlightedZone.bbox;
      map.fitBounds(
        [
          [w, s],
          [e, n],
        ],
        { padding: 48, duration: 850, maxZoom: 13.5 }
      );
    }
  }, [highlightedZone]);

  // Update raster overlay opacity smoothly
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded() || !map.getLayer('gee-raster-layer')) return;
    map.setPaintProperty('gee-raster-layer', 'raster-opacity', rasterOpacity);
  }, [rasterOpacity]);

  // Sync layer visibility & opacity
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;

    const mapLayerPairs: Array<[string, string, 'fill-opacity' | 'line-opacity' | 'circle-opacity']> = [
      ['lst_provinces', 'lst-fill', 'fill-opacity'],
      ['ndvi_overlay', 'ndvi-fill', 'fill-opacity'],
      ['admin_borders', 'admin-outline', 'line-opacity'],
      ['hydro_network', 'hydro-lines', 'line-opacity'],
      ['uhi_hotspots', 'uhi-circles', 'circle-opacity'],
      ['priority_sites', 'priority-rings', 'circle-opacity'],
    ];

    mapLayerPairs.forEach(([stateId, mapLayerId, opacityProp]) => {
      const st = layers.find((l) => l.id === stateId);
      if (st && map.getLayer(mapLayerId)) {
        map.setLayoutProperty(mapLayerId, 'visibility', st.visible ? 'visible' : 'none');
        map.setPaintProperty(mapLayerId, opacityProp, st.opacity);
      }
    });
  }, [layers]);

  // Update live GEE GeoJSON sources & adaptive color ramps when regions/stations change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    const provSrc = map.getSource('chad-provinces') as maplibregl.GeoJSONSource | undefined;
    if (provSrc) provSrc.setData(buildChadProvincesGeoJson(regions));
    const stSrc = map.getSource('chad-stations') as maplibregl.GeoJSONSource | undefined;
    if (stSrc) stSrc.setData(buildStationsGeo());

    if (map.getLayer('lst-fill')) {
      map.setPaintProperty('lst-fill', 'fill-color', [
        'interpolate',
        ['linear'],
        ['get', 'lstMeanDryC'],
        tLow,
        '#83B98A',
        tMid,
        '#F49A38',
        tHigh,
        '#D9534F',
      ]);
    }
    if (map.getLayer('uhi-circles')) {
      map.setPaintProperty('uhi-circles', 'circle-radius', [
        'interpolate',
        ['linear'],
        ['get', 'lstCelsius'],
        tLow,
        7,
        tHigh,
        14,
      ]);
      map.setPaintProperty('uhi-circles', 'circle-color', [
        'interpolate',
        ['linear'],
        ['get', 'lstCelsius'],
        tLow,
        '#3298C7',
        tMid,
        '#F49A38',
        tHigh,
        '#D9534F',
      ]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regions, stations]);

  // Fly to selected province when no raster/imported zoom overrides it
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (selectedProvinceId === 'all') {
      if (computedOverlayRef.current || importedZoneRef.current) return;
      map.flyTo({ center: [18.5, 14.2], zoom: compact ? 4.4 : 4.9, duration: 700 });
      return;
    }
    const region = regions.find((r) => r.id === selectedProvinceId);
    if (region) {
      map.flyTo({ center: [region.lng, region.lat], zoom: region.zoom, duration: 850 });
    }
  }, [selectedProvinceId, compact, regions]);

  // Update drawn geometry cleanly
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    renderDrawGeometryToSource(map, drawMode, drawPoints, drawingLocked, hoverCoordRef.current);
  }, [drawPoints, drawMode, drawingLocked, renderDrawGeometryToSource]);

  const totalDistanceKm = drawPoints.reduce((acc, pt, idx) => {
    if (idx === 0) return 0;
    return acc + haversineKm(drawPoints[idx - 1], pt);
  }, 0);

  const polygonAreaKm2 = computePolygonAreaKm2(drawPoints);

  const startDrawMode = (nextMode: DrawMode) => {
    setImportError(null);
    setSaveMessage(null);
    if (drawMode === nextMode) {
      setDrawMode('none');
      setDrawPoints([]);
      setDrawingLocked(false);
      hoverCoordRef.current = null;
    } else {
      setDrawMode(nextMode);
      setDrawPoints([]);
      setDrawingLocked(false);
      hoverCoordRef.current = null;
      setInspectedInfo(null);
    }
  };

  const undoLastVertex = () => {
    if (drawPoints.length === 0) return;
    setDrawingLocked(false);
    setDrawPoints((prev) => prev.slice(0, -1));
  };

  const clearDrawing = () => {
    setDrawPoints([]);
    setDrawingLocked(false);
    setDrawMode('none');
    hoverCoordRef.current = null;
    setSaveMessage(null);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q || !mapRef.current) return;

    const coordMatch = q.match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/);
    if (coordMatch) {
      const lat = parseFloat(coordMatch[1]);
      const lng = parseFloat(coordMatch[2]);
      if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
        mapRef.current.flyTo({ center: [lng, lat], zoom: 11, duration: 800 });
        setInspectedInfo({
          title: `Coordonnées ${lat.toFixed(4)}°N, ${lng.toFixed(4)}°E`,
          subtitle: 'Point localisé sur le référentiel WGS 84',
          metrics: [{ label: 'Système', value: 'EPSG:4326' }],
        });
        return;
      }
    }

    const lower = q.toLowerCase();
    const matchedRegion = CHAD_REGIONS.find(
      (r) =>
        r.name.toLowerCase().includes(lower) ||
        r.capital.toLowerCase().includes(lower) ||
        r.communeExample.toLowerCase().includes(lower)
    );
    if (matchedRegion) {
      onSelectProvince(matchedRegion.id);
      return;
    }

    const matchedStation = stations.find(
      (s) => s.name.toLowerCase().includes(lower) || s.city.toLowerCase().includes(lower)
    );
    if (matchedStation) {
      mapRef.current.flyTo({
        center: [matchedStation.lng, matchedStation.lat],
        zoom: 13.5,
        duration: 800,
      });
      setInspectedInfo({
        title: matchedStation.name,
        subtitle: `${matchedStation.city} (${seasonLabel})`,
        metrics: [
          { label: 'LST surface', value: `${matchedStation.lstCelsius.toFixed(1)} °C` },
          { label: 'NDVI', value: matchedStation.ndvi.toFixed(3) },
        ],
      });
    }
  };

  const handleImportSpatialFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setImportError(null);
    setSaveMessage(null);
    try {
      const parsed = await parseSpatialZoneFiles(files);
      setImportedZone(parsed);
      const map = mapRef.current;
      if (map) {
        if (map.getSource('imported-zone')) {
          (map.getSource('imported-zone') as maplibregl.GeoJSONSource).setData(
            parsed.geojson as maplibregl.GeoJSONSourceSpecification['data']
          );
        }
        const [w, s, east, north] = parsed.bbox;
        map.fitBounds(
          [
            [w, s],
            [east, north],
          ],
          { padding: 48, duration: 850, maxZoom: 13.5 }
        );
      }
      if (onImportedSpatialZone) {
        onImportedSpatialZone(parsed);
      }
      setSaveMessage(
        `${parsed.formatLabel} importé : ${parsed.zoneName} (${parsed.areaKm2.toFixed(1)} km²)`
      );
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Erreur lors de la lecture du fichier spatial.'
      );
    } finally {
      e.target.value = '';
    }
  };

  const handleSavePolygonZone = async () => {
    if (drawPoints.length < 3 || !onSaveStudyZone) return;
    const centerLng = drawPoints.reduce((acc, p) => acc + p[0], 0) / drawPoints.length;
    const centerLat = drawPoints.reduce((acc, p) => acc + p[1], 0) / drawPoints.length;
    const geojson = {
      type: 'Feature',
      properties: { name: zoneNameInput || 'Zone d’étude Tchad', areaKm2: polygonAreaKm2 },
      geometry: {
        type: 'Polygon',
        coordinates: [[...drawPoints, drawPoints[0]]],
      },
    };
    const regionObj: AdminRegion | undefined = CHAD_REGIONS.find(
      (r) => r.id === selectedProvinceId
    );
    await onSaveStudyZone({
      name: zoneNameInput.trim() || `Zone ${new Date().toLocaleDateString('fr-FR')}`,
      province: regionObj?.name || 'National',
      areaKm2: Number(polygonAreaKm2.toFixed(2)),
      centerLat: Number(centerLat.toFixed(4)),
      centerLng: Number(centerLng.toFixed(4)),
      geojsonText: JSON.stringify(geojson),
    });
    setSaveMessage('Zone d’étude enregistrée dans le référentiel cloud.');
    setZoneNameInput('');
  };

  const toggleLayer = (id: string) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)));
  };

  const updateOpacity = (id: string, opacity: number) => {
    setLayers((prev) => prev.map((l) => (l.id === id ? { ...l, opacity } : l)));
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Map Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-xl border border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#131F1C]">
        <form onSubmit={handleSearchSubmit} className="flex items-center gap-2 flex-1 min-w-[230px]">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#546B64] dark:text-[#9BB2AA]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Localité, ville ou coord. (12.13, 15.05)"
              className="w-full pl-9 pr-3 py-1.5 text-xs sm:text-sm rounded-lg border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#0E1715] text-[#111C1A] dark:text-[#F5F7F5] focus:outline-none focus:ring-2 focus:ring-[#247A58]"
            />
          </div>
          <button
            type="submit"
            className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#123D32] text-white hover:bg-[#247A58] transition-colors whitespace-nowrap shrink-0"
          >
            Localiser
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          {/* Basemap selector — OpenTopoMap first and default */}
          <select
            aria-label="Fond de carte"
            value={basemap}
            onChange={(e) => setBasemap(e.target.value as BasemapId)}
            className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#0E1715] text-[#111C1A] dark:text-[#F5F7F5]"
          >
            <option value="topo">OpenTopoMap (Relief · Défaut)</option>
            <option value="satellite">Imagerie Satellite</option>
            <option value="osm">OpenStreetMap</option>
            <option value="light">Fond clair épuré</option>
            <option value="dark">Fond sombre</option>
          </select>

          <button
            type="button"
            onClick={() => startDrawMode('distance')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              drawMode === 'distance'
                ? 'bg-[#F49A38] text-white border-[#F49A38]'
                : 'border-[#DCE4DF] dark:border-[#263C36] text-[#111C1A] dark:text-[#F5F7F5] hover:bg-[#F6F8F7] dark:hover:bg-[#1A2B27]'
            }`}
          >
            <Ruler className="w-3.5 h-3.5" />
            Distance
          </button>

          <button
            type="button"
            onClick={() => startDrawMode('polygon')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              drawMode === 'polygon'
                ? 'bg-[#247A58] text-white border-[#247A58]'
                : 'border-[#DCE4DF] dark:border-[#263C36] text-[#111C1A] dark:text-[#F5F7F5] hover:bg-[#F6F8F7] dark:hover:bg-[#1A2B27]'
            }`}
          >
            <Pencil className="w-3.5 h-3.5" />
            Polygone
          </button>

          <button
            type="button"
            onClick={() => startDrawMode('rectangle')}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
              drawMode === 'rectangle'
                ? 'bg-[#247A58] text-white border-[#247A58]'
                : 'border-[#DCE4DF] dark:border-[#263C36] text-[#111C1A] dark:text-[#F5F7F5] hover:bg-[#F6F8F7] dark:hover:bg-[#1A2B27]'
            }`}
          >
            <Square className="w-3.5 h-3.5" />
            Rectangle
          </button>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DCE4DF] dark:border-[#263C36] cursor-pointer hover:bg-[#F6F8F7] dark:hover:bg-[#1A2B27] whitespace-nowrap shrink-0">
            <Upload className="w-3.5 h-3.5" />
            Shapefile / GeoJSON
            <input
              type="file"
              multiple
              accept=".zip,.shp,.dbf,.prj,.cpg,.geojson,.json"
              onChange={handleImportSpatialFiles}
              className="hidden"
            />
          </label>

          <button
            type="button"
            onClick={() => {
              const geo =
                drawPoints.length >= 3
                  ? {
                      type: 'Feature',
                      properties: { areaKm2: Number(polygonAreaKm2.toFixed(2)) },
                      geometry: {
                        type: 'Polygon',
                        coordinates: [[...drawPoints, drawPoints[0]]],
                      },
                    }
                  : importedZone?.geojson || buildChadProvincesGeoJson();
              exportGeoJsonFile('tchad_cool_export_zone.geojson', geo);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DCE4DF] dark:border-[#263C36] hover:bg-[#F6F8F7] dark:hover:bg-[#1A2B27] whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Export GeoJSON
          </button>

          <button
            type="button"
            onClick={() => setShowLayerPanel((v) => !v)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[#123D32] text-white hover:bg-[#247A58] whitespace-nowrap shrink-0"
          >
            <Layers className="w-3.5 h-3.5" />
            Couches ({layers.filter((l) => l.visible).length})
          </button>
        </div>
      </div>

      {importError && (
        <div className="px-3.5 py-2 rounded-lg bg-[#D9534F]/10 border border-[#D9534F]/40 text-xs text-[#D9534F]">
          {importError}
        </div>
      )}

      {/* Main Map + Layer Manager Grid */}
      <div className={`grid gap-3 ${showLayerPanel ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1'}`}>
        <div
          className={`${showLayerPanel ? 'lg:col-span-8 xl:col-span-9' : 'col-span-1'} relative rounded-xl overflow-hidden border border-[#DCE4DF] dark:border-[#21332E] bg-[#E8EFEA] dark:bg-[#0B1311]`}
          style={{ height: compact ? '430px' : '620px' }}
        >
          <div ref={containerRef} className="w-full h-full" />

          {/* Coordinates & Scale HUD */}
          <div className="absolute top-3 left-3 z-10 px-3 py-1.5 rounded-lg bg-white/95 dark:bg-[#0F1A17]/95 backdrop-blur-sm border border-[#DCE4DF] dark:border-[#243834] text-xs font-mono tabular-nums flex items-center gap-3 shadow-sm">
            <span className="inline-flex items-center gap-1 text-[#123D32] dark:text-[#83B98A] font-medium">
              <Compass className="w-3.5 h-3.5" />
              WGS 84
            </span>
            <span>
              {cursorCoords.lat.toFixed(4)}° N · {cursorCoords.lng.toFixed(4)}° E
            </span>
          </div>

          {/* Active Drawing Controls HUD */}
          {drawMode !== 'none' && (
            <div className="absolute bottom-8 left-3 z-10 max-w-sm p-3.5 rounded-xl bg-white/95 dark:bg-[#0F1A17]/95 backdrop-blur-sm border border-[#F49A38]/60 shadow-lg text-xs space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[#111C1A] dark:text-[#F5F7F5]">
                  {drawMode === 'distance'
                    ? `Mesure de distance (${drawPoints.length} points)`
                    : drawMode === 'rectangle'
                      ? drawPoints.length === 4
                        ? 'Rectangle verrouillé'
                        : drawPoints.length === 1
                          ? 'Cliquez le 2e coin du rectangle'
                          : 'Cliquez le 1er coin du rectangle'
                      : drawingLocked
                        ? `Polygone terminé (${drawPoints.length} sommets)`
                        : `Dessin de polygone (${drawPoints.length} sommets)`}
                </span>
                <button
                  type="button"
                  onClick={clearDrawing}
                  className="text-[#546B64] hover:text-[#D9534F] p-0.5"
                  title="Fermer et effacer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="font-mono tabular-nums text-sm font-semibold text-[#123D32] dark:text-[#83B98A]">
                {drawMode === 'distance'
                  ? `${totalDistanceKm.toFixed(2)} km (${Math.round(totalDistanceKm * 1000).toLocaleString('fr-FR')} m)`
                  : drawPoints.length >= 3
                    ? `${polygonAreaKm2.toFixed(2)} km² (${Math.round(polygonAreaKm2 * 100).toLocaleString('fr-FR')} ha)`
                    : 'Cliquez sur la carte pour placer les sommets (double-clic pour terminer)'}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {drawPoints.length > 0 && !drawingLocked && drawMode !== 'rectangle' && (
                  <button
                    type="button"
                    onClick={undoLastVertex}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#DCE4DF] dark:border-[#263C36] hover:bg-[#F6F8F7] dark:hover:bg-[#1A2B27] text-[11px]"
                  >
                    <Undo2 className="w-3 h-3" />
                    Annuler point
                  </button>
                )}
                {!drawingLocked &&
                  ((drawMode === 'polygon' && drawPoints.length >= 3) ||
                    (drawMode === 'distance' && drawPoints.length >= 2)) && (
                    <button
                      type="button"
                      onClick={() => {
                        setDrawingLocked(true);
                        hoverCoordRef.current = null;
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#247A58] text-white hover:bg-[#123D32] text-[11px] font-medium"
                    >
                      <Check className="w-3 h-3" />
                      Terminer
                    </button>
                  )}
                {drawingLocked && (
                  <button
                    type="button"
                    onClick={() => {
                      setDrawPoints([]);
                      setDrawingLocked(false);
                      hoverCoordRef.current = null;
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-[#DCE4DF] dark:border-[#263C36] text-[11px]"
                  >
                    Nouveau tracé
                  </button>
                )}
              </div>

              {(drawMode === 'polygon' || drawMode === 'rectangle') && drawPoints.length >= 3 && (
                <div className="space-y-1.5 pt-1 border-t border-[#DCE4DF] dark:border-[#21332E]">
                  {onSendPolygonToWorkbench && (
                    <button
                      type="button"
                      onClick={() => onSendPolygonToWorkbench(drawPoints, polygonAreaKm2)}
                      className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[#123D32] text-white hover:bg-[#247A58] transition-colors"
                    >
                      <Satellite className="w-3.5 h-3.5" />
                      Calculer les indices sur cette zone
                    </button>
                  )}
                  {onSaveStudyZone && (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={zoneNameInput}
                        onChange={(e) => setZoneNameInput(e.target.value)}
                        placeholder="Nom de la zone d'étude"
                        className="flex-1 px-2 py-1 text-xs rounded border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#131F1C]"
                      />
                      <button
                        type="button"
                        onClick={handleSavePolygonZone}
                        className="px-2.5 py-1 text-xs font-medium rounded bg-[#247A58] text-white hover:bg-[#123D32] whitespace-nowrap"
                      >
                        Enregistrer
                      </button>
                    </div>
                  )}
                </div>
              )}
              {saveMessage && <div className="text-[11px] text-[#247A58]">{saveMessage}</div>}
            </div>
          )}

          {/* Imported Shapefile quick banner when not in draw mode */}
          {drawMode === 'none' && importedZone && saveMessage && (
            <div className="absolute top-12 left-3 z-10 max-w-xs p-2.5 rounded-lg bg-white/95 dark:bg-[#0F1A17]/95 border border-[#2563EB]/40 text-[11px] space-y-1.5 shadow-sm">
              <div className="font-semibold text-[#111C1A] dark:text-[#F5F7F5]">
                {importedZone.zoneName} ({importedZone.areaKm2.toFixed(1)} km²)
              </div>
              <div className="text-[#546B64] dark:text-[#9BB2AA]">
                {importedZone.formatLabel} · {importedZone.featureCount} entité(s)
              </div>
              {onSendPolygonToWorkbench && (
                <button
                  type="button"
                  onClick={() =>
                    onSendPolygonToWorkbench(
                      importedZone.polygon,
                      importedZone.areaKm2,
                      importedZone.zoneName
                    )
                  }
                  className="w-full inline-flex items-center justify-center gap-1.5 px-2.5 py-1 rounded bg-[#123D32] text-white hover:bg-[#247A58] font-medium"
                >
                  <Satellite className="w-3 h-3" />
                  Analyser ce Shapefile
                </button>
              )}
            </div>
          )}

          {/* Click inspection panel */}
          {inspectedInfo && drawMode === 'none' && (
            <div className="absolute bottom-3 left-3 z-10 w-80 p-3.5 rounded-xl bg-white/95 dark:bg-[#0F1A17]/95 backdrop-blur-sm border border-[#DCE4DF] dark:border-[#243834] shadow-lg">
              <div className="flex items-start justify-between gap-2 mb-2">
                <div>
                  <div className="text-xs text-[#546B64] dark:text-[#9BB2AA]">
                    {inspectedInfo.subtitle}
                  </div>
                  <h4 className="text-sm font-semibold text-[#111C1A] dark:text-[#F5F7F5]">
                    {inspectedInfo.title}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setInspectedInfo(null)}
                  className="text-xs text-[#546B64] hover:text-[#D9534F] px-1"
                >
                  ✕
                </button>
              </div>
              <div className="space-y-1.5 border-t border-[#DCE4DF] dark:border-[#243834] pt-2">
                {inspectedInfo.metrics.map((m) => (
                  <div key={m.label} className="flex items-center justify-between text-xs">
                    <span className="text-[#546B64] dark:text-[#9BB2AA]">{m.label}</span>
                    <span className="font-mono tabular-nums font-medium">{m.value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Scientific Symbology & Colorbar Legend HUD */}
          {computedOverlay ? (
            <div className="absolute bottom-8 right-3 z-10 w-72 sm:w-80 p-3.5 rounded-xl bg-white/95 dark:bg-[#0F1A17]/95 backdrop-blur-sm border border-[#247A58]/40 shadow-lg text-[11px] space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-xs text-[#111C1A] dark:text-[#F5F7F5] leading-tight truncate">
                    {computedOverlay.indexName}
                  </div>
                  <div className="text-[10px] font-mono text-[#247A58] dark:text-[#83B98A] mt-0.5 truncate">
                    {computedOverlay.zoneName} · {computedOverlay.stats.sceneCount} scène(s)
                  </div>
                  <div className="text-[10px] text-[#546B64] dark:text-[#9BB2AA] font-mono truncate">
                    {computedOverlay.collectionId} · {computedOverlay.startDate} / {computedOverlay.endDate}
                  </div>
                </div>
                {onClearComputedOverlay && (
                  <button
                    type="button"
                    onClick={onClearComputedOverlay}
                    title="Masquer cette couche satellitaire"
                    className="p-1 rounded border border-[#DCE4DF] dark:border-[#263C36] text-[#546B64] hover:text-[#D9534F] shrink-0"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {computedOverlay.indexId !== 'RGB_TRUE' && computedOverlay.indexId !== 'WORLDCOVER_MAP' && (
                <div className="space-y-1">
                  <div
                    className="h-3 w-full rounded-sm border border-black/10 dark:border-white/10"
                    style={{
                      background: `linear-gradient(to right, ${computedOverlay.paletteColors.join(', ')})`,
                    }}
                  />
                  <div className="flex justify-between font-mono text-[10px] text-[#546B64] dark:text-[#9BB2AA] tabular-nums">
                    <span>{computedOverlay.visMin}</span>
                    <span>
                      {Number(
                        ((computedOverlay.visMin + computedOverlay.visMax) / 2).toFixed(2)
                      )}
                    </span>
                    <span>
                      {computedOverlay.visMax} {computedOverlay.unit === '°C' ? '°C' : ''}
                    </span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-4 gap-1.5 text-center p-1.5 rounded-lg bg-[#F6F8F7] dark:bg-[#131F1C] font-mono tabular-nums">
                <div>
                  <div className="text-[9px] text-[#546B64] dark:text-[#9BB2AA]">Moy.</div>
                  <div className="font-semibold text-[#123D32] dark:text-[#83B98A]">
                    {computedOverlay.stats.mean ?? 'n/d'}
                  </div>
                </div>
                <div>
                  <div className="text-[9px] text-[#546B64] dark:text-[#9BB2AA]">Min</div>
                  <div className="font-semibold">{computedOverlay.stats.min ?? 'n/d'}</div>
                </div>
                <div>
                  <div className="text-[9px] text-[#546B64] dark:text-[#9BB2AA]">Max</div>
                  <div className="font-semibold">{computedOverlay.stats.max ?? 'n/d'}</div>
                </div>
                <div>
                  <div className="text-[9px] text-[#546B64] dark:text-[#9BB2AA]">σ</div>
                  <div className="font-semibold">{computedOverlay.stats.stdDev ?? 'n/d'}</div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                {computedOverlay.classes.map((cls) => (
                  <div key={cls.label} className="flex items-center gap-1.5 truncate">
                    <span
                      className="w-2.5 h-2.5 rounded-xs shrink-0 border border-black/15"
                      style={{ backgroundColor: cls.color }}
                    />
                    <span className="text-[10px] text-[#3D524C] dark:text-[#B5C9C2] truncate">
                      {cls.label} ({cls.range})
                    </span>
                  </div>
                ))}
              </div>

              <div className="pt-1.5 border-t border-[#DCE4DF] dark:border-[#21332E] space-y-1.5">
                {onChangeOverlayPalette &&
                  computedOverlay.indexId !== 'RGB_TRUE' &&
                  computedOverlay.indexId !== 'WORLDCOVER_MAP' && (
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-[#546B64] dark:text-[#9BB2AA] shrink-0">
                        Palette
                      </span>
                      <select
                        disabled={overlayBusy}
                        value={computedOverlay.paletteId}
                        onChange={(e) =>
                          onChangeOverlayPalette(e.target.value as SymbologyPaletteId)
                        }
                        className="flex-1 px-1.5 py-1 text-[10px] rounded border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#131F1C] truncate"
                      >
                        {Object.values(SYMBOLOGY_PALETTES)
                          .filter((p) => p.id !== 'worldcover_official' && p.id !== 'rgb_natural')
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.label}
                            </option>
                          ))}
                      </select>
                    </div>
                  )}
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-[#546B64] dark:text-[#9BB2AA] shrink-0">
                    Opacité
                  </span>
                  <input
                    type="range"
                    min={0.15}
                    max={1}
                    step={0.05}
                    value={rasterOpacity}
                    onChange={(e) => setRasterOpacity(parseFloat(e.target.value))}
                    className="flex-1 accent-[#247A58]"
                  />
                  <span className="font-mono text-[10px] w-7 text-right tabular-nums">
                    {Math.round(rasterOpacity * 100)}%
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <div className="absolute bottom-8 right-3 z-10 hidden md:block w-64 p-3 rounded-xl bg-white/95 dark:bg-[#0F1A17]/95 backdrop-blur-sm border border-[#DCE4DF] dark:border-[#243834] text-[11px] space-y-2 shadow-sm">
              <div className="font-semibold text-[#111C1A] dark:text-[#F5F7F5]">
                Légende ({seasonLabel})
              </div>
              {layers.find((l) => l.id === 'ndvi_overlay')?.visible ? (
                <div className="space-y-1">
                  <div className="text-[10px] text-[#546B64] dark:text-[#9BB2AA]">
                    Indice de végétation NDVI (MOD13Q1 / S2)
                  </div>
                  <div
                    className="h-2.5 w-full rounded-sm"
                    style={{
                      background: 'linear-gradient(to right, #D9534F, #F49A38, #83B98A, #123D32)',
                    }}
                  />
                  <div className="flex justify-between font-mono text-[10px] text-[#546B64] dark:text-[#9BB2AA]">
                    <span>0.05 (Aride)</span>
                    <span>0.25</span>
                    <span>0.48+ (Dense)</span>
                  </div>
                </div>
              ) : (
                <div className="space-y-1">
                  <div className="text-[10px] text-[#546B64] dark:text-[#9BB2AA]">
                    Température radiative de surface (LST jour)
                  </div>
                  <div
                    className="h-2.5 w-full rounded-sm"
                    style={{
                      background: 'linear-gradient(to right, #83B98A, #F49A38, #D9534F)',
                    }}
                  />
                  <div className="flex justify-between font-mono text-[10px] text-[#546B64] dark:text-[#9BB2AA] tabular-nums">
                    <span>{tLow} °C</span>
                    <span>{tMid} °C</span>
                    <span>{tHigh} °C+</span>
                  </div>
                </div>
              )}
              <div className="space-y-1 pt-1 border-t border-[#DCE4DF] dark:border-[#21332E] text-[#546B64] dark:text-[#9BB2AA]">
                <div className="flex items-center gap-2">
                  <span className="w-3 h-0.5 bg-[#3298C7]" />
                  <span>Réseau hydrographique</span>
                </div>
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full border-2 border-[#247A58] bg-[#247A58]/15" />
                  <span>Sites prioritaires de plantation</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Layer Manager Drawer */}
        {showLayerPanel && (
          <div className="lg:col-span-4 xl:col-span-3 rounded-xl border border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#131F1C] p-4 flex flex-col gap-3 max-h-[620px] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[#DCE4DF] dark:border-[#21332E] pb-2.5">
              <div>
                <h3 className="text-sm font-semibold">Gestionnaire de couches</h3>
                <p className="text-xs text-[#546B64] dark:text-[#9BB2AA]">
                  Couches satellitaires &amp; référentiels
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSelectProvince('all')}
                className="text-xs font-medium text-[#247A58] hover:underline inline-flex items-center gap-1"
              >
                <MapPin className="w-3 h-3" />
                Tout le Tchad
              </button>
            </div>

            {(['Thermique', 'Végétation & Sol', 'Vulnérabilité & Priorités', 'Hydrographie & Terrain'] as const).map(
              (groupName) => {
                const groupLayers = layers.filter((l) => l.group === groupName);
                return (
                  <div key={groupName} className="space-y-2">
                    <div className="text-xs font-semibold text-[#123D32] dark:text-[#83B98A]">
                      {groupName}
                    </div>
                    <div className="space-y-2.5">
                      {groupLayers.map((layer) => (
                        <div
                          key={layer.id}
                          className="p-2.5 rounded-lg border border-[#DCE4DF] dark:border-[#21332E] bg-[#F6F8F7]/70 dark:bg-[#0E1715]/70 space-y-1.5"
                        >
                          <label className="flex items-start gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={layer.visible}
                              onChange={() => toggleLayer(layer.id)}
                              className="mt-0.5 accent-[#247A58]"
                            />
                            <span className="text-xs font-medium leading-snug">{layer.label}</span>
                          </label>
                          <div className="text-[11px] text-[#546B64] dark:text-[#9BB2AA] leading-relaxed">
                            {layer.source} · {layer.resolution} · {layer.date}
                          </div>
                          <div className="text-[10px] font-mono text-[#247A58] dark:text-[#83B98A]">
                            Statut : {layer.status}
                          </div>
                          {layer.visible && (
                            <div className="flex items-center gap-2 pt-1">
                              <span className="text-[11px] text-[#546B64] dark:text-[#9BB2AA]">
                                Opacité
                              </span>
                              <input
                                type="range"
                                min={0.1}
                                max={1}
                                step={0.05}
                                value={layer.opacity}
                                onChange={(e) => updateOpacity(layer.id, parseFloat(e.target.value))}
                                className="flex-1 accent-[#247A58]"
                              />
                              <span className="text-[11px] font-mono tabular-nums w-8 text-right">
                                {Math.round(layer.opacity * 100)}%
                              </span>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              }
            )}
          </div>
        )}
      </div>
    </div>
  );
}
