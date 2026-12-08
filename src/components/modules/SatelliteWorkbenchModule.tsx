import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  FileUp,
  Layers,
  Loader2,
  Maximize2,
  Palette,
  Play,
  Satellite,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { InteractiveMap } from '../InteractiveMap.tsx';
import {
  AdminRegion,
  CHAD_REGIONS,
  CHAD_URBAN_SAMPLES,
  UrbanStationSample,
  getStationBbox,
} from '../../data/chadGeography.ts';
import {
  AcquiredIndexLayerResponse,
  GEE_SENSORS_CATALOG,
  GeeIndexId,
  GeeSensorId,
  SATELLITE_INDEX_CATALOG,
  SYMBOLOGY_PALETTES,
  SymbologyPaletteId,
} from '../../data/satelliteCatalog.ts';
import { ParsedSpatialZone, parseSpatialZoneFiles } from '../../utils/spatialFileImport.ts';

type ZoneSourceMode = 'station' | 'province' | 'shapefile' | 'polygon' | 'bbox';

interface SatelliteWorkbenchProps {
  selectedProvinceId: string;
  onSelectProvince: (id: string) => void;
  defaultThemeDark: boolean;
  regions?: AdminRegion[];
  stations?: UrbanStationSample[];
  seasonLabel?: string;
  isLiveGee?: boolean;
  computedOverlay: AcquiredIndexLayerResponse | null;
  acquiredLayers: AcquiredIndexLayerResponse[];
  overlayBusy: boolean;
  workbenchPolygon: { points: [number, number][]; areaKm2: number; label?: string } | null;
  importedSpatialZone: ParsedSpatialZone | null;
  onImportedSpatialZone: (zone: ParsedSpatialZone | null) => void;
  onReceivePolygon: (points: [number, number][], areaKm2: number, label?: string) => void;
  onAcquireLayer: (params: {
    zoneName: string;
    bbox: [number, number, number, number];
    polygon?: [number, number][];
    sensorId: GeeSensorId;
    indexId: GeeIndexId;
    startDate: string;
    endDate: string;
    maxCloudPct: number;
    paletteId: SymbologyPaletteId;
    visMin: number;
    visMax: number;
  }) => Promise<string | null>;
  onSelectHistoryLayer: (layer: AcquiredIndexLayerResponse) => void;
  onClearOverlay: () => void;
  onChangeOverlayPalette: (paletteId: SymbologyPaletteId) => void;
  onOpenFullMap: () => void;
}

function getDefaultDates(daysBack = 60): { start: string; end: string } {
  const now = new Date();
  const end = now.toISOString().slice(0, 10);
  const start = new Date(now.getTime() - daysBack * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
  return { start, end };
}

function computePolygonBbox(pts: [number, number][]): [number, number, number, number] {
  const lngs = pts.map((p) => p[0]);
  const lats = pts.map((p) => p[1]);
  return [
    Number(Math.min(...lngs).toFixed(5)),
    Number(Math.min(...lats).toFixed(5)),
    Number(Math.max(...lngs).toFixed(5)),
    Number(Math.max(...lats).toFixed(5)),
  ];
}

export function SatelliteWorkbenchModule({
  selectedProvinceId,
  onSelectProvince,
  defaultThemeDark,
  regions = CHAD_REGIONS,
  stations = CHAD_URBAN_SAMPLES,
  seasonLabel = 'Période actuelle',
  isLiveGee = false,
  computedOverlay,
  acquiredLayers,
  overlayBusy,
  workbenchPolygon,
  importedSpatialZone,
  onImportedSpatialZone,
  onReceivePolygon,
  onAcquireLayer,
  onSelectHistoryLayer,
  onClearOverlay,
  onChangeOverlayPalette,
  onOpenFullMap,
}: SatelliteWorkbenchProps) {
  const initialDates = useMemo(() => getDefaultDates(60), []);

  const [zoneMode, setZoneMode] = useState<ZoneSourceMode>('station');
  const [targetProvinceId, setTargetProvinceId] = useState<string>(
    selectedProvinceId !== 'all' ? selectedProvinceId : regions[0]?.id || 'ndjamena'
  );
  const [targetStationId, setTargetStationId] = useState<string>(stations[0]?.id || 'ndj_centre');
  const [customBbox, setCustomBbox] = useState<[number, number, number, number]>([
    14.98, 12.06, 15.14, 12.18,
  ]);
  const [shapefileBusy, setShapefileBusy] = useState<boolean>(false);

  const [sensorId, setSensorId] = useState<GeeSensorId>('S2_SR');
  const [indexId, setIndexId] = useState<GeeIndexId>('NDVI');
  const [startDate, setStartDate] = useState<string>(initialDates.start);
  const [endDate, setEndDate] = useState<string>(initialDates.end);
  const [maxCloudPct, setMaxCloudPct] = useState<number>(35);

  const initialIndexSpec =
    SATELLITE_INDEX_CATALOG.find((x) => x.id === 'NDVI') || SATELLITE_INDEX_CATALOG[0];
  const [paletteId, setPaletteId] = useState<SymbologyPaletteId>(initialIndexSpec.defaultPalette);
  const [visMin, setVisMin] = useState<number>(initialIndexSpec.defaultMin);
  const [visMax, setVisMax] = useState<number>(initialIndexSpec.defaultMax);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (importedSpatialZone && importedSpatialZone.polygon.length >= 3) {
      setZoneMode('shapefile');
    }
  }, [importedSpatialZone]);

  useEffect(() => {
    if (workbenchPolygon && workbenchPolygon.points.length >= 3 && !workbenchPolygon.label) {
      setZoneMode('polygon');
    }
  }, [workbenchPolygon]);

  const activeSensor = useMemo(
    () => GEE_SENSORS_CATALOG.find((s) => s.id === sensorId) || GEE_SENSORS_CATALOG[0],
    [sensorId]
  );

  const compatibleIndices = useMemo(
    () => SATELLITE_INDEX_CATALOG.filter((item) => item.supportedSensors.includes(sensorId)),
    [sensorId]
  );

  const activeIndexSpec = useMemo(
    () =>
      compatibleIndices.find((item) => item.id === indexId) ||
      compatibleIndices[0] ||
      SATELLITE_INDEX_CATALOG[0],
    [compatibleIndices, indexId]
  );

  const handleSelectSensor = (nextSensor: GeeSensorId) => {
    setSensorId(nextSensor);
    const nextCompatible = SATELLITE_INDEX_CATALOG.filter((item) =>
      item.supportedSensors.includes(nextSensor)
    );
    if (nextCompatible.length > 0 && !nextCompatible.some((x) => x.id === indexId)) {
      const picked = nextCompatible[0];
      setIndexId(picked.id);
      setPaletteId(picked.defaultPalette);
      setVisMin(picked.defaultMin);
      setVisMax(picked.defaultMax);
    }
  };

  const handleSelectIndex = (nextIndexId: GeeIndexId) => {
    setIndexId(nextIndexId);
    const spec = SATELLITE_INDEX_CATALOG.find((x) => x.id === nextIndexId);
    if (spec) {
      setPaletteId(spec.defaultPalette);
      setVisMin(spec.defaultMin);
      setVisMax(spec.defaultMax);
    }
  };

  const applyDatePreset = (preset: '45d' | '90d' | 'hot_dry' | 'wet' | 'year_2025') => {
    const now = new Date();
    const y = now.getUTCFullYear();
    const m = now.getUTCMonth() + 1;
    if (preset === '45d') {
      const d = getDefaultDates(45);
      setStartDate(d.start);
      setEndDate(d.end);
    } else if (preset === '90d') {
      const d = getDefaultDates(90);
      setStartDate(d.start);
      setEndDate(d.end);
    } else if (preset === 'hot_dry') {
      const targetYear = m >= 5 ? y : y - 1;
      setStartDate(`${targetYear}-03-01`);
      setEndDate(`${targetYear}-05-31`);
    } else if (preset === 'wet') {
      const targetYear = m >= 10 ? y : y - 1;
      setStartDate(`${targetYear}-07-01`);
      setEndDate(`${targetYear}-10-31`);
    } else {
      setStartDate('2025-01-01');
      setEndDate('2025-12-31');
    }
  };

  const handleShapefileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    setShapefileBusy(true);
    try {
      const parsed = await parseSpatialZoneFiles(files);
      onImportedSpatialZone(parsed);
      setZoneMode('shapefile');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Impossible de lire le fichier Shapefile / GeoJSON.'
      );
    } finally {
      setShapefileBusy(false);
      e.target.value = '';
    }
  };

  const resolveActiveZone = (): {
    zoneName: string;
    bbox: [number, number, number, number];
    polygon?: [number, number][];
  } => {
    if (zoneMode === 'shapefile' && importedSpatialZone && importedSpatialZone.polygon.length >= 3) {
      return {
        zoneName: `${importedSpatialZone.zoneName} (${importedSpatialZone.formatLabel})`,
        bbox: importedSpatialZone.bbox,
        polygon: importedSpatialZone.polygon,
      };
    }
    if (zoneMode === 'province') {
      const reg = regions.find((r) => r.id === targetProvinceId) || regions[0];
      return {
        zoneName: reg.name,
        bbox: reg.bbox,
      };
    }
    if (zoneMode === 'station') {
      const st = stations.find((s) => s.id === targetStationId) || stations[0];
      return {
        zoneName: `${st.name} (${st.city})`,
        bbox: getStationBbox(st.lat, st.lng, 0.045),
      };
    }
    if (zoneMode === 'polygon' && workbenchPolygon && workbenchPolygon.points.length >= 3) {
      return {
        zoneName:
          workbenchPolygon.label ||
          `Polygone tracé (${workbenchPolygon.areaKm2.toFixed(1)} km²)`,
        bbox: computePolygonBbox(workbenchPolygon.points),
        polygon: workbenchPolygon.points,
      };
    }
    return {
      zoneName: `Emprise [${customBbox[0].toFixed(2)}, ${customBbox[1].toFixed(2)}]`,
      bbox: customBbox,
    };
  };

  const handleRunAcquisition = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (zoneMode === 'shapefile' && (!importedSpatialZone || importedSpatialZone.polygon.length < 3)) {
      setErrorMsg(
        'Importez d’abord un Shapefile (.zip ou .shp + .dbf/.prj) ou un GeoJSON de votre zone d’étude.'
      );
      return;
    }
    if (zoneMode === 'polygon' && (!workbenchPolygon || workbenchPolygon.points.length < 3)) {
      setErrorMsg(
        'Tracez un polygone ou un rectangle sur la carte à droite avant de lancer le calcul.'
      );
      return;
    }

    const zone = resolveActiveZone();
    if (zone.bbox[0] >= zone.bbox[2] || zone.bbox[1] >= zone.bbox[3]) {
      setErrorMsg('Emprise invalide : Ouest doit être inférieur à Est et Sud inférieur à Nord.');
      return;
    }

    const err = await onAcquireLayer({
      zoneName: zone.zoneName,
      bbox: zone.bbox,
      polygon: zone.polygon,
      sensorId,
      indexId: activeIndexSpec.id,
      startDate,
      endDate,
      maxCloudPct,
      paletteId,
      visMin,
      visMax,
    });
    if (err) setErrorMsg(err);
  };

  const handleExportStats = (fmt: 'json' | 'csv') => {
    if (!computedOverlay) return;
    if (fmt === 'json') {
      const blob = new Blob([JSON.stringify(computedOverlay, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tchad_cool_${computedOverlay.indexId.toLowerCase()}_${computedOverlay.startDate}.json`;
      a.click();
      URL.revokeObjectURL(url);
      return;
    }

    const rows = [
      ['zone', 'collection', 'indice', 'debut', 'fin', 'scenes', 'moyenne', 'min', 'max', 'ecart_type', 'unite'],
      [
        `"${computedOverlay.zoneName.replace(/"/g, '""')}"`,
        computedOverlay.collectionId,
        computedOverlay.indexId,
        computedOverlay.startDate,
        computedOverlay.endDate,
        String(computedOverlay.stats.sceneCount),
        String(computedOverlay.stats.mean ?? ''),
        String(computedOverlay.stats.min ?? ''),
        String(computedOverlay.stats.max ?? ''),
        String(computedOverlay.stats.stdDev ?? ''),
        `"${computedOverlay.unit}"`,
      ],
    ];
    const blob = new Blob(['\uFEFF' + rows.map((r) => r.join(',')).join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tchad_cool_${computedOverlay.indexId.toLowerCase()}_${computedOverlay.startDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const selectedPalette = SYMBOLOGY_PALETTES[paletteId] || SYMBOLOGY_PALETTES.vegetation_sahel;

  return (
    <div className="space-y-6">
      {/* Scientific Header Strip */}
      <div className="p-5 rounded-xl border border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#131F1C] flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold tracking-tight text-[#111C1A] dark:text-[#F5F7F5]">
            Atelier d’acquisition satellitaire et calcul d’indices spatiaux
          </h2>
          <p className="text-xs text-[#546B64] dark:text-[#9BB2AA] max-w-3xl">
            Sélectionnez une station, une province, tracez un périmètre ou importez le Shapefile (.zip, .shp) de votre zone d’étude pour calculer et cartographier les indices en direct.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {computedOverlay && (
            <button
              type="button"
              onClick={onOpenFullMap}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#247A58] text-[#123D32] dark:text-[#83B98A] hover:bg-[#247A58]/10 transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" />
              Carte plein écran
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Acquisition & Index Form */}
        <form
          onSubmit={handleRunAcquisition}
          className="xl:col-span-4 p-5 rounded-xl border border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#131F1C] space-y-5 text-xs"
        >
          {/* 1. Geographic Zone */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-2 font-semibold text-[#123D32] dark:text-[#83B98A]">
              <Layers className="w-4 h-4" />
              <span>Zone d’étude</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-2 gap-1.5">
              {(
                [
                  ['station', 'Station urbaine'],
                  ['province', 'Province'],
                  ['shapefile', 'Shapefile / GeoJSON'],
                  ['polygon', 'Dessin carte'],
                  ['bbox', 'Emprise BBox'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setZoneMode(id)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors text-left truncate ${
                    zoneMode === id
                      ? 'bg-[#123D32] text-white border-[#123D32]'
                      : 'border-[#DCE4DF] dark:border-[#263C36] text-[#3D524C] dark:text-[#B5C9C2] hover:bg-[#F6F8F7] dark:hover:bg-[#1A2B27]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {zoneMode === 'shapefile' && (
              <div className="space-y-2">
                <label className="flex flex-col items-center justify-center gap-1.5 p-3.5 rounded-lg border border-dashed border-[#247A58]/60 bg-[#F6F8F7] dark:bg-[#0E1715] cursor-pointer hover:border-[#247A58] transition-colors text-center">
                  <FileUp className="w-5 h-5 text-[#247A58] dark:text-[#83B98A]" />
                  <span className="font-medium text-[#111C1A] dark:text-[#F5F7F5]">
                    {shapefileBusy
                      ? 'Lecture & reprojection WGS 84...'
                      : 'Importer un Shapefile (.zip, .shp + .dbf/.prj) ou GeoJSON'}
                  </span>
                  <span className="text-[11px] text-[#546B64] dark:text-[#9BB2AA]">
                    Reprojection automatique vers EPSG:4326 et découpage satellitaire exact
                  </span>
                  <input
                    type="file"
                    multiple
                    accept=".zip,.shp,.dbf,.prj,.cpg,.geojson,.json"
                    onChange={handleShapefileUpload}
                    className="hidden"
                  />
                </label>

                {importedSpatialZone && (
                  <div className="p-3 rounded-lg bg-[#247A58]/10 border border-[#247A58]/35 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="font-semibold text-[#123D32] dark:text-[#83B98A] truncate">
                        {importedSpatialZone.zoneName}
                      </div>
                      <button
                        type="button"
                        onClick={() => onImportedSpatialZone(null)}
                        title="Retirer ce Shapefile"
                        className="text-[#546B64] hover:text-[#D9534F]"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="text-[11px] font-mono text-[#3D524C] dark:text-[#B5C9C2] tabular-nums">
                      {importedSpatialZone.formatLabel} · {importedSpatialZone.areaKm2.toFixed(2)} km² ·{' '}
                      {importedSpatialZone.featureCount} entité(s) · {importedSpatialZone.polygon.length} sommets
                    </div>
                    <div className="text-[10px] font-mono text-[#546B64] dark:text-[#9BB2AA] tabular-nums">
                      Emprise : [{importedSpatialZone.bbox.join(', ')}]
                    </div>
                  </div>
                )}
              </div>
            )}

            {zoneMode === 'province' && (
              <select
                value={targetProvinceId}
                onChange={(e) => setTargetProvinceId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#0E1715]"
              >
                {regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.capital})
                  </option>
                ))}
              </select>
            )}

            {zoneMode === 'station' && (
              <select
                value={targetStationId}
                onChange={(e) => setTargetStationId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#0E1715]"
              >
                {stations.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.city} · {s.name}
                  </option>
                ))}
              </select>
            )}

            {zoneMode === 'polygon' && (
              <div className="p-3 rounded-lg bg-[#F6F8F7] dark:bg-[#0E1715] border border-[#DCE4DF] dark:border-[#21332E]">
                {workbenchPolygon && workbenchPolygon.points.length >= 3 ? (
                  <div className="space-y-0.5">
                    <div className="font-semibold text-[#247A58] dark:text-[#83B98A]">
                      Périmètre actif : {workbenchPolygon.areaKm2.toFixed(2)} km²
                    </div>
                    <div className="text-[11px] text-[#546B64] dark:text-[#9BB2AA]">
                      {workbenchPolygon.points.length} sommets géométriques prêts pour découpage satellitaire.
                    </div>
                  </div>
                ) : (
                  <div className="text-[11px] text-[#546B64] dark:text-[#9BB2AA] leading-relaxed">
                    Cliquez sur <strong>Polygone</strong> ou <strong>Rectangle</strong> dans la barre d’outils de la carte à droite, tracez votre zone puis cliquez sur <strong>Calculer les indices sur cette zone</strong>.
                  </div>
                )}
              </div>
            )}

            {zoneMode === 'bbox' && (
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    ['Ouest (lng)', 0],
                    ['Est (lng)', 2],
                    ['Sud (lat)', 1],
                    ['Nord (lat)', 3],
                  ] as const
                ).map(([label, idx]) => (
                  <label key={label} className="block">
                    <span className="text-[10px] text-[#546B64] dark:text-[#9BB2AA]">{label}</span>
                    <input
                      type="number"
                      step="0.01"
                      value={customBbox[idx]}
                      onChange={(e) => {
                        const next = [...customBbox] as [number, number, number, number];
                        next[idx] = Number(e.target.value);
                        setCustomBbox(next);
                      }}
                      className="w-full mt-0.5 px-2 py-1.5 rounded border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#0E1715] font-mono tabular-nums"
                    />
                  </label>
                ))}
              </div>
            )}
          </div>

          {/* 2. Sensor & Temporal Window */}
          <div className="pt-4 border-t border-[#DCE4DF] dark:border-[#21332E] space-y-2.5">
            <div className="flex items-center gap-2 font-semibold text-[#123D32] dark:text-[#83B98A]">
              <Satellite className="w-4 h-4" />
              <span>Capteur &amp; fenêtre temporelle</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {GEE_SENSORS_CATALOG.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => handleSelectSensor(s.id)}
                  className={`p-2 rounded-lg border text-left transition-colors ${
                    sensorId === s.id
                      ? 'bg-[#247A58]/12 border-[#247A58] text-[#123D32] dark:text-[#83B98A]'
                      : 'border-[#DCE4DF] dark:border-[#263C36] hover:bg-[#F6F8F7] dark:hover:bg-[#1A2B27]'
                  }`}
                >
                  <div className="font-semibold text-[11px] leading-tight">{s.shortLabel}</div>
                  <div className="text-[10px] text-[#546B64] dark:text-[#9BB2AA] truncate mt-0.5">
                    {s.cadence}
                  </div>
                </button>
              ))}
            </div>

            {activeSensor.supportsDates && (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[10px] text-[#546B64] dark:text-[#9BB2AA]">Début</span>
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="w-full mt-0.5 px-2 py-1.5 rounded-lg border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#0E1715] font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-[#546B64] dark:text-[#9BB2AA]">Fin</span>
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="w-full mt-0.5 px-2 py-1.5 rounded-lg border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#0E1715] font-mono"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      ['45d', '45 jours'],
                      ['90d', '90 jours'],
                      ['hot_dry', 'Sèche chaude'],
                      ['wet', 'Saison pluies'],
                      ['year_2025', 'Année 2025'],
                    ] as const
                  ).map(([presetId, label]) => (
                    <button
                      key={presetId}
                      type="button"
                      onClick={() => applyDatePreset(presetId)}
                      className="px-2 py-1 rounded border border-[#DCE4DF] dark:border-[#263C36] text-[10px] hover:bg-[#F6F8F7] dark:hover:bg-[#1A2B27]"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeSensor.supportsCloudFilter && (
              <div>
                <div className="flex justify-between text-[11px] mb-1">
                  <span className="text-[#546B64] dark:text-[#9BB2AA]">
                    Couverture nuageuse maximale
                  </span>
                  <span className="font-mono font-semibold tabular-nums">{maxCloudPct} %</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={80}
                  step={5}
                  value={maxCloudPct}
                  onChange={(e) => setMaxCloudPct(Number(e.target.value))}
                  className="w-full accent-[#247A58]"
                />
              </div>
            )}
          </div>

          {/* 3. Index & Symbology */}
          <div className="pt-4 border-t border-[#DCE4DF] dark:border-[#21332E] space-y-2.5">
            <div className="flex items-center gap-2 font-semibold text-[#123D32] dark:text-[#83B98A]">
              <SlidersHorizontal className="w-4 h-4" />
              <span>Indice à calculer</span>
            </div>

            <select
              value={activeIndexSpec.id}
              onChange={(e) => handleSelectIndex(e.target.value as GeeIndexId)}
              className="w-full px-3 py-2 rounded-lg border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#0E1715] font-medium"
            >
              {compatibleIndices.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.shortName} · {item.name}
                </option>
              ))}
            </select>

            <div className="p-2.5 rounded-lg bg-[#F6F8F7] dark:bg-[#0E1715] border border-[#DCE4DF] dark:border-[#21332E] space-y-1">
              <div className="font-mono text-[10px] text-[#247A58] dark:text-[#83B98A]">
                {activeIndexSpec.formula}
              </div>
              <p className="text-[11px] text-[#546B64] dark:text-[#9BB2AA] leading-relaxed">
                {activeIndexSpec.description}
              </p>
            </div>

            {activeIndexSpec.id !== 'RGB_TRUE' && activeIndexSpec.id !== 'WORLDCOVER_MAP' && (
              <div className="space-y-2 pt-1">
                <div className="flex items-center gap-1.5 font-medium text-[#123D32] dark:text-[#83B98A]">
                  <Palette className="w-3.5 h-3.5" />
                  <span>Symbologie &amp; étirement</span>
                </div>

                <select
                  value={paletteId}
                  onChange={(e) => setPaletteId(e.target.value as SymbologyPaletteId)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#0E1715] text-xs"
                >
                  {Object.values(SYMBOLOGY_PALETTES)
                    .filter((p) => p.id !== 'worldcover_official' && p.id !== 'rgb_natural')
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                </select>

                <div
                  className="h-2.5 w-full rounded-sm border border-black/10 dark:border-white/10"
                  style={{
                    background: `linear-gradient(to right, ${selectedPalette.colors.join(', ')})`,
                  }}
                />

                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="text-[10px] text-[#546B64] dark:text-[#9BB2AA]">
                      Min ({activeIndexSpec.unit})
                    </span>
                    <input
                      type="number"
                      step="0.05"
                      value={visMin}
                      onChange={(e) => setVisMin(Number(e.target.value))}
                      className="w-full mt-0.5 px-2 py-1 rounded border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#0E1715] font-mono tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] text-[#546B64] dark:text-[#9BB2AA]">
                      Max ({activeIndexSpec.unit})
                    </span>
                    <input
                      type="number"
                      step="0.05"
                      value={visMax}
                      onChange={(e) => setVisMax(Number(e.target.value))}
                      className="w-full mt-0.5 px-2 py-1 rounded border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#0E1715] font-mono tabular-nums"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-lg bg-[#D9534F]/10 border border-[#D9534F]/40 text-[11px] text-[#D9534F]">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={overlayBusy}
            className="w-full py-2.5 px-4 rounded-lg bg-[#123D32] text-white hover:bg-[#247A58] disabled:opacity-60 font-medium inline-flex items-center justify-center gap-2 transition-colors"
          >
            {overlayBusy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Acquisition &amp; calcul satellitaire...
              </>
            ) : (
              <>
                <Play className="w-4 h-4" />
                Acquérir les images &amp; calculer sur la carte
              </>
            )}
          </button>
        </form>

        {/* Right Live Raster Map + Quantitative Results */}
        <div className="xl:col-span-8 space-y-5">
          <InteractiveMap
            selectedProvinceId={selectedProvinceId}
            onSelectProvince={onSelectProvince}
            defaultThemeDark={defaultThemeDark}
            regions={regions}
            stations={stations}
            seasonLabel={seasonLabel}
            isLiveGee={isLiveGee}
            computedOverlay={computedOverlay}
            onClearComputedOverlay={onClearOverlay}
            onChangeOverlayPalette={onChangeOverlayPalette}
            overlayBusy={overlayBusy}
            onSendPolygonToWorkbench={onReceivePolygon}
            onImportedSpatialZone={(parsed) => {
              onImportedSpatialZone(parsed);
              setZoneMode('shapefile');
            }}
            highlightedZone={importedSpatialZone}
          />

          {/* Computed Layer Quantitative Stats & Exports */}
          {computedOverlay && (
            <div className="p-5 rounded-xl border border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#131F1C] space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#111C1A] dark:text-[#F5F7F5]">
                    Résultats zonaux : {computedOverlay.indexName} ({computedOverlay.zoneName})
                  </h3>
                  <p className="text-xs font-mono text-[#546B64] dark:text-[#9BB2AA]">
                    {computedOverlay.collectionId} · {computedOverlay.startDate} au {computedOverlay.endDate}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleExportStats('csv')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCE4DF] dark:border-[#263C36] hover:bg-[#F6F8F7] dark:hover:bg-[#1A2B27]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExportStats('json')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCE4DF] dark:border-[#263C36] hover:bg-[#F6F8F7] dark:hover:bg-[#1A2B27]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    JSON
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                {[
                  {
                    label: 'Scènes acquises',
                    value: String(computedOverlay.stats.sceneCount),
                    accent: 'text-[#247A58] dark:text-[#83B98A]',
                  },
                  {
                    label: 'Minimum zonal',
                    value:
                      computedOverlay.stats.min !== null
                        ? `${computedOverlay.stats.min}${computedOverlay.unit === '°C' ? ' °C' : ''}`
                        : 'n/d',
                    accent: '',
                  },
                  {
                    label: 'Moyenne zonale',
                    value:
                      computedOverlay.stats.mean !== null
                        ? `${computedOverlay.stats.mean}${computedOverlay.unit === '°C' ? ' °C' : ''}`
                        : 'n/d',
                    accent: 'text-[#123D32] dark:text-[#83B98A]',
                  },
                  {
                    label: 'Maximum zonal',
                    value:
                      computedOverlay.stats.max !== null
                        ? `${computedOverlay.stats.max}${computedOverlay.unit === '°C' ? ' °C' : ''}`
                        : 'n/d',
                    accent: '',
                  },
                  {
                    label: 'Écart-type σ',
                    value:
                      computedOverlay.stats.stdDev !== null
                        ? `${computedOverlay.stats.stdDev}${computedOverlay.unit === '°C' ? ' °C' : ''}`
                        : 'n/d',
                    accent: '',
                  },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="p-3 rounded-lg bg-[#F6F8F7] dark:bg-[#0E1715] border border-[#DCE4DF] dark:border-[#21332E]"
                  >
                    <div className="text-[#546B64] dark:text-[#9BB2AA] text-[11px]">{stat.label}</div>
                    <div className={`text-base font-bold font-mono tabular-nums mt-0.5 ${stat.accent}`}>
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Session Layer Stack History */}
          {acquiredLayers.length > 0 && (
            <div className="p-4 rounded-xl border border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#131F1C] space-y-2.5">
              <div className="text-xs font-semibold text-[#123D32] dark:text-[#83B98A]">
                Couches calculées durant la session ({acquiredLayers.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {acquiredLayers.map((layer) => {
                  const isActive = computedOverlay?.tileKey === layer.tileKey;
                  return (
                    <button
                      key={layer.tileKey}
                      type="button"
                      onClick={() => onSelectHistoryLayer(layer)}
                      className={`p-2.5 rounded-lg border text-left transition-colors ${
                        isActive
                          ? 'border-[#247A58] bg-[#247A58]/10'
                          : 'border-[#DCE4DF] dark:border-[#21332E] hover:bg-[#F6F8F7] dark:hover:bg-[#1A2B27]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                        <span className="truncate">{layer.indexName}</span>
                        <span className="font-mono text-[10px] text-[#247A58] shrink-0">
                          {layer.stats.mean ?? 'n/d'}
                          {layer.unit === '°C' ? ' °C' : ''}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#546B64] dark:text-[#9BB2AA] truncate mt-0.5">
                        {layer.zoneName} · {layer.startDate} / {layer.endDate} · {layer.stats.sceneCount} scène(s)
                      </div>
                      <div
                        className="h-1.5 w-full rounded-sm mt-1.5"
                        style={{
                          background: `linear-gradient(to right, ${layer.paletteColors.join(', ')})`,
                        }}
                      />
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
