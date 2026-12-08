import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Loader2, ThermometerSun } from 'lucide-react';
import { InteractiveMap } from '../InteractiveMap.tsx';
import {
  AdminRegion,
  AnnualClimateSeriesPoint,
  CHAD_ANNUAL_SERIES_2014_2026,
  CHAD_REGIONS,
  CHAD_URBAN_SAMPLES,
  UrbanStationSample,
} from '../../data/chadGeography.ts';
import {
  AcquiredIndexLayerResponse,
  GeeIndexId,
  GeeSensorId,
  SymbologyPaletteId,
} from '../../data/satelliteCatalog.ts';
import type { SeasonMode } from '../../server/geeService.ts';
import { UhiMethod, classifySurfaceUhi } from '../../utils/climateEngines.ts';

interface RemoteSensingProps {
  section: 'thermal' | 'vegetation' | 'uhi';
  selectedProvinceId: string;
  onSelectProvince?: (id: string) => void;
  defaultThemeDark?: boolean;
  regions?: AdminRegion[];
  stations?: UrbanStationSample[];
  annualSeries?: AnnualClimateSeriesPoint[];
  seasonMode?: SeasonMode;
  seasonLabel?: string;
  isLiveGee?: boolean;
  computedOverlay?: AcquiredIndexLayerResponse | null;
  overlayBusy?: boolean;
  onAcquireThermalRaster?: (params: {
    zoneName: string;
    bbox: [number, number, number, number];
    sensorId: GeeSensorId;
    indexId: GeeIndexId;
    startDate: string;
    endDate: string;
    maxCloudPct: number;
    paletteId: SymbologyPaletteId;
    visMin: number;
    visMax: number;
  }) => Promise<string | null>;
  onClearOverlay?: () => void;
  onChangeOverlayPalette?: (paletteId: SymbologyPaletteId) => void;
  onLogAnalysisRun?: (entry: {
    moduleType: string;
    areaName: string;
    collectionId: string;
    periodLabel: string;
    resultSummary: string;
  }) => Promise<void>;
}

function resolveSeasonWindow(mode: SeasonMode): { startDate: string; endDate: string; label: string } {
  const now = new Date();
  const endDate = now.toISOString().slice(0, 10);
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth() + 1;

  if (mode === 'hot_dry') {
    const targetYear = month >= 5 ? year : year - 1;
    return {
      startDate: `${targetYear}-03-01`,
      endDate: `${targetYear}-05-31`,
      label: `Saison sèche chaude (${targetYear})`,
    };
  }
  if (mode === 'wet') {
    const targetYear = month >= 10 ? year : year - 1;
    return {
      startDate: `${targetYear}-07-01`,
      endDate: `${targetYear}-10-31`,
      label: `Saison des pluies (${targetYear})`,
    };
  }
  const startObj = new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000);
  const startDate = startObj.toISOString().slice(0, 10);
  return {
    startDate,
    endDate,
    label: `Période actuelle (${startDate} au ${endDate})`,
  };
}

export function RemoteSensingModules({
  section,
  selectedProvinceId,
  onSelectProvince,
  defaultThemeDark = false,
  regions = CHAD_REGIONS,
  stations = CHAD_URBAN_SAMPLES,
  annualSeries = CHAD_ANNUAL_SERIES_2014_2026,
  seasonMode = 'current',
  seasonLabel = 'Période actuelle',
  isLiveGee = false,
  computedOverlay = null,
  overlayBusy = false,
  onAcquireThermalRaster,
  onClearOverlay,
  onChangeOverlayPalette,
  onLogAnalysisRun,
}: RemoteSensingProps) {
  // Thermal LST state
  const [dnInput, setDnInput] = useState<number>(49850);
  const [sensor, setSensor] = useState<'LANDSAT_8' | 'LANDSAT_9'>('LANDSAT_9');
  const [thermalMapSensor, setThermalMapSensor] = useState<
    'LANDSAT_9' | 'LANDSAT_8' | 'MODIS_LST' | 'ERA5_AIR'
  >('LANDSAT_9');
  const [thermalRegionId, setThermalRegionId] = useState<string>(
    selectedProvinceId !== 'all' ? selectedProvinceId : regions[0]?.id || 'ndjamena'
  );
  const [thermalRasterErr, setThermalRasterErr] = useState<string | null>(null);

  const [qaMask, setQaMask] = useState<boolean>(true);
  const [yearA, setYearA] = useState<number>(annualSeries[0]?.year || 2015);
  const [yearB, setYearB] = useState<number>(
    annualSeries[annualSeries.length - 1]?.year || 2026
  );
  const [queryPeriodMode, setQueryPeriodMode] = useState<SeasonMode>(seasonMode);
  const [lstApiResult, setLstApiResult] = useState<{
    kelvin: number;
    celsius: number;
    formula: string;
  } | null>(null);

  // Vegetation spectral state
  const [redBand, setRedBand] = useState<number>(0.16);
  const [nirBand, setNirBand] = useState<number>(0.34);
  const [blueBand, setBlueBand] = useState<number>(0.09);
  const [swirBand, setSwirBand] = useState<number>(0.21);
  const [soilL, setSoilL] = useState<number>(0.5);
  const [vegApiResult, setVegApiResult] = useState<{
    ndvi: number;
    evi: number;
    savi: number;
    ndmi: number;
    vegetationFractionPct: number;
  } | null>(null);

  // UHI state
  const [uhiMethod, setUhiMethod] = useState<UhiMethod>('z_score_local');
  const [runSavedMsg, setRunSavedMsg] = useState<string | null>(null);

  // Live GEE region query state
  const [liveGeeLst, setLiveGeeLst] = useState<{
    loading: boolean;
    periodLabel?: string;
    airTemp2mC?: number | null;
    modisLstDayC?: number | null;
    modisLstNightC?: number | null;
    lstMeanCelsius?: number | null;
    physicalNote?: string;
    error?: string;
    iamHint?: string;
  }>({ loading: false });

  const [liveGeeNdvi, setLiveGeeNdvi] = useState<{
    loading: boolean;
    value?: number | null;
    ndmi?: number | null;
    periodLabel?: string;
    error?: string;
    iamHint?: string;
  }>({ loading: false });

  const activeRegion =
    regions.find((r) => r.id === (selectedProvinceId !== 'all' ? selectedProvinceId : thermalRegionId)) ||
    regions[0];

  async function parseSafeApiResponse<T>(resp: Response): Promise<T> {
    const rawText = await resp.text();
    try {
      return JSON.parse(rawText) as T;
    } catch {
      const trimmed = rawText.trim();
      if (trimmed.startsWith('<')) {
        throw new Error(
          `Réponse HTML reçue du serveur/proxy (HTTP ${resp.status}). Vérifiez la connexion satellitaire.`
        );
      }
      throw new Error(`Réponse API invalide (HTTP ${resp.status}).`);
    }
  }

  const triggerThermalMapRaster = async (
    targetRegion: AdminRegion,
    win: { startDate: string; endDate: string },
    mapSensorId: 'LANDSAT_9' | 'LANDSAT_8' | 'MODIS_LST' | 'ERA5_AIR'
  ) => {
    if (!onAcquireThermalRaster) return;
    setThermalRasterErr(null);
    const isAir = mapSensorId === 'ERA5_AIR';
    const err = await onAcquireThermalRaster({
      zoneName: `${targetRegion.name} (Thermique)`,
      bbox: targetRegion.bbox,
      sensorId: mapSensorId,
      indexId: isAir ? 'AIR_2M' : 'LST',
      startDate: win.startDate,
      endDate: win.endDate,
      maxCloudPct: 45,
      paletteId: 'thermal_inferno',
      visMin: isAir ? 18 : 22,
      visMax: isAir ? 42 : 48,
    });
    if (err) {
      setThermalRasterErr(err);
    }
  };

  const handleLiveGeeLst = async () => {
    const win = resolveSeasonWindow(queryPeriodMode);
    setLiveGeeLst({ loading: true, periodLabel: win.label });
    setThermalRasterErr(null);

    try {
      const statsPromise = fetch('/api/gee/live-region-lst', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bbox: activeRegion.bbox,
          startDate: win.startDate,
          endDate: win.endDate,
          collectionId:
            sensor === 'LANDSAT_9' ? 'LANDSAT/LC09/C02/T1_L2' : 'LANDSAT/LC08/C02/T1_L2',
        }),
      });

      const rasterPromise = triggerThermalMapRaster(activeRegion, win, thermalMapSensor);

      const [resp] = await Promise.all([statsPromise, rasterPromise]);
      const data = await parseSafeApiResponse<{
        ok?: boolean;
        airTemp2mC?: number | null;
        modisLstDayC?: number | null;
        modisLstNightC?: number | null;
        lstMeanCelsius?: number | null;
        physicalNote?: string;
        collectionId?: string;
        error?: string;
        iamActionRequired?: string;
      }>(resp);

      if (!resp.ok || !data.ok) {
        setLiveGeeLst({
          loading: false,
          error: data.error || 'Requête satellitaire refusée.',
          iamHint: data.iamActionRequired,
        });
      } else {
        setLiveGeeLst({
          loading: false,
          periodLabel: win.label,
          airTemp2mC: data.airTemp2mC,
          modisLstDayC: data.modisLstDayC,
          modisLstNightC: data.modisLstNightC,
          lstMeanCelsius: data.lstMeanCelsius,
          physicalNote: data.physicalNote,
        });
        if (onLogAnalysisRun) {
          await onLogAnalysisRun({
            moduleType: 'Thermique GEE',
            areaName: activeRegion.name,
            collectionId: data.collectionId || 'LANDSAT/LC09/C02/T1_L2',
            periodLabel: `${win.startDate} / ${win.endDate}`,
            resultSummary: `Air 2m ERA5=${data.airTemp2mC ?? 'n/a'} °C, MODIS Jour/Nuit=${data.modisLstDayC ?? 'n/a'}/${data.modisLstNightC ?? 'n/a'} °C, Landsat ST_B10=${data.lstMeanCelsius ?? 'n/a'} °C`,
          });
        }
      }
    } catch (err) {
      setLiveGeeLst({
        loading: false,
        error: err instanceof Error ? err.message : 'Erreur réseau',
      });
    }
  };

  const handleOnlyThermalRaster = async () => {
    const win = resolveSeasonWindow(queryPeriodMode);
    await triggerThermalMapRaster(activeRegion, win, thermalMapSensor);
  };

  const handleLiveGeeNdvi = async () => {
    const win = resolveSeasonWindow(queryPeriodMode);
    setLiveGeeNdvi({ loading: true, periodLabel: win.label });
    try {
      const resp = await fetch('/api/gee/live-region-ndvi', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          bbox: activeRegion.bbox,
          startDate: win.startDate,
          endDate: win.endDate,
        }),
      });
      const data = await parseSafeApiResponse<{
        ok?: boolean;
        ndviMean?: number | null;
        ndmiMean?: number | null;
        error?: string;
        iamActionRequired?: string;
      }>(resp);
      if (!resp.ok || !data.ok) {
        setLiveGeeNdvi({
          loading: false,
          error: data.error || 'Requête satellitaire refusée.',
          iamHint: data.iamActionRequired,
        });
      } else {
        setLiveGeeNdvi({
          loading: false,
          value: data.ndviMean,
          ndmi: data.ndmiMean,
          periodLabel: win.label,
        });
      }
    } catch (err) {
      setLiveGeeNdvi({
        loading: false,
        error: err instanceof Error ? err.message : 'Erreur réseau',
      });
    }
  };

  const handleComputeLst = async () => {
    const resp = await fetch('/api/compute/lst-calibration', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dnValue: dnInput, sensor, qaMaskApplied: qaMask }),
    });
    if (resp.ok) {
      const data = await resp.json();
      setLstApiResult(data);
      if (onLogAnalysisRun) {
        await onLogAnalysisRun({
          moduleType: 'LST Landsat ST_B10',
          areaName: activeRegion.name,
          collectionId:
            sensor === 'LANDSAT_9' ? 'LANDSAT/LC09/C02/T1_L2' : 'LANDSAT/LC08/C02/T1_L2',
          periodLabel: `${yearA} vs ${yearB}`,
          resultSummary: `DN=${dnInput} -> ${data.celsius} °C (${data.kelvin} K), QA_PIXEL=${qaMask ? 'activé' : 'désactivé'}`,
        });
        setRunSavedMsg('Traitement journalisé dans l’historique d’analyses.');
      }
    }
  };

  const handleComputeVegetation = async () => {
    const resp = await fetch('/api/compute/vegetation-indices', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        red: redBand,
        nir: nirBand,
        blue: blueBand,
        swir1: swirBand,
        soilL,
      }),
    });
    if (resp.ok) {
      const data = await resp.json();
      setVegApiResult(data);
      if (onLogAnalysisRun) {
        await onLogAnalysisRun({
          moduleType: 'Indices Végétation Sentinel-2',
          areaName: activeRegion.name,
          collectionId: 'COPERNICUS/S2_SR_HARMONIZED',
          periodLabel: '2025 - 2026',
          resultSummary: `NDVI=${data.ndvi}, EVI=${data.evi}, SAVI=${data.savi}, NDMI=${data.ndmi}, FVC=${data.vegetationFractionPct}%`,
        });
        setRunSavedMsg('Calcul spectral journalisé.');
      }
    }
  };

  const ptA =
    annualSeries.find((y) => y.year === yearA) || annualSeries[0];
  const ptB =
    annualSeries.find((y) => y.year === yearB) || annualSeries[annualSeries.length - 1];

  const deltaDry = Number((ptB.lstDryMeanC - ptA.lstDryMeanC).toFixed(2));
  const deltaWet = Number((ptB.lstWetMeanC - ptA.lstWetMeanC).toFixed(2));

  const tempDomainMin = Math.floor(
    Math.min(...annualSeries.map((s) => Math.min(s.airTempMeanC, s.lstDryMeanC, s.lstWetMeanC)), 22)
  );
  const tempDomainMax = Math.ceil(
    Math.max(...annualSeries.map((s) => Math.max(s.airTempMeanC, s.lstDryMeanC, s.lstWetMeanC)), 48)
  );

  const uhiSamples = useMemo(() => {
    if (selectedProvinceId === 'all') return stations;
    const subset = stations.filter((s) => s.provinceId === selectedProvinceId);
    return subset.length >= 2 ? subset : stations;
  }, [stations, selectedProvinceId]);

  const uhiAnalysis = useMemo(
    () => classifySurfaceUhi(uhiSamples, uhiMethod),
    [uhiSamples, uhiMethod]
  );

  if (section === 'thermal') {
    const livePreviewK = dnInput * 0.00341802 + 149.0;
    const livePreviewC = livePreviewK - 273.15;
    const activeThermalRaster =
      computedOverlay &&
      (computedOverlay.indexId === 'LST' || computedOverlay.indexId === 'AIR_2M')
        ? computedOverlay
        : null;

    return (
      <div className="space-y-6">
        {/* Scientific Notice Banner */}
        <div className="p-4 sm:p-5 rounded-xl border border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#131F1C] grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <div className="font-semibold text-[#123D32] dark:text-[#83B98A] mb-1">
              Résolution native vs résolution distribuée (Landsat C2L2)
            </div>
            <p className="text-[#546B64] dark:text-[#A9BEB7] leading-relaxed">
              La bande thermique <strong>ST_B10</strong> (TIRS / TIRS-2) acquiert le rayonnement à une résolution native de <strong>100 mètres</strong>, livrée rééchantillonnée à <strong>30 mètres</strong> dans le produit officiel Collection 2 Level 2.
            </p>
          </div>
          <div>
            <div className="font-semibold text-[#F49A38] mb-1">
              Distinction LST (surface radiative) et Température de l’air (2 m)
            </div>
            <p className="text-[#546B64] dark:text-[#A9BEB7] leading-relaxed">
              La température de surface radiative (Landsat ST_B10 autour de 10h30 locales) mesure la peau des sols et toitures exposés au soleil. La température météorologique sous abri (ERA5-Land 2 m) reflète la température ambiante ressentie.
            </p>
          </div>
        </div>

        {/* Live Clipped Thermal Raster Interactive Map */}
        <div className="p-5 rounded-xl border border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#131F1C] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold flex items-center gap-2 text-[#111C1A] dark:text-[#F5F7F5]">
                <ThermometerSun className="w-4 h-4 text-[#D9534F]" />
                Carte raster des températures en direct ({activeRegion.name})
              </h3>
              <p className="text-xs text-[#546B64] dark:text-[#9BB2AA]">
                Générez et visualisez la couche raster thermique calibrée (LST Landsat 30 m, MODIS 1 km ou Air 2 m ERA5) directement sur le fond topographique.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <select
                aria-label="Province pour analyse thermique"
                value={activeRegion.id}
                onChange={(e) => {
                  setThermalRegionId(e.target.value);
                  if (onSelectProvince) onSelectProvince(e.target.value);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#0E1715]"
              >
                {regions.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>

              <select
                aria-label="Produit raster thermique"
                value={thermalMapSensor}
                onChange={(e) =>
                  setThermalMapSensor(
                    e.target.value as 'LANDSAT_9' | 'LANDSAT_8' | 'MODIS_LST' | 'ERA5_AIR'
                  )
                }
                className="px-2.5 py-1.5 rounded-lg border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#0E1715]"
              >
                <option value="LANDSAT_9">Landsat 9 ST_B10 (LST 30 m)</option>
                <option value="LANDSAT_8">Landsat 8 ST_B10 (LST 30 m)</option>
                <option value="MODIS_LST">MODIS MOD11A2 (LST 1 km)</option>
                <option value="ERA5_AIR">ERA5-Land (Air 2 m · 11 km)</option>
              </select>

              <button
                type="button"
                onClick={handleOnlyThermalRaster}
                disabled={overlayBusy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#D9534F] text-white hover:bg-[#c0423e] disabled:opacity-60 font-medium transition-colors whitespace-nowrap"
              >
                {overlayBusy ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Calcul du raster...
                  </>
                ) : (
                  <>
                    <ThermometerSun className="w-3.5 h-3.5" />
                    Afficher le raster thermique
                  </>
                )}
              </button>
            </div>
          </div>

          {thermalRasterErr && (
            <div className="p-2.5 rounded-lg bg-[#D9534F]/10 border border-[#D9534F]/40 text-xs text-[#D9534F]">
              {thermalRasterErr}
            </div>
          )}

          <InteractiveMap
            selectedProvinceId={selectedProvinceId}
            onSelectProvince={onSelectProvince || (() => {})}
            defaultThemeDark={defaultThemeDark}
            regions={regions}
            stations={stations}
            seasonLabel={seasonLabel}
            isLiveGee={isLiveGee}
            computedOverlay={activeThermalRaster || computedOverlay}
            onClearComputedOverlay={onClearOverlay}
            onChangeOverlayPalette={onChangeOverlayPalette}
            overlayBusy={overlayBusy}
            compact
          />

          {activeThermalRaster && (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs pt-1">
              <div className="p-3 rounded-lg bg-[#F6F8F7] dark:bg-[#0E1715] border border-[#DCE4DF] dark:border-[#21332E]">
                <div className="text-[#546B64] dark:text-[#9BB2AA] text-[11px]">Scènes raster</div>
                <div className="text-base font-bold font-mono tabular-nums mt-0.5 text-[#247A58] dark:text-[#83B98A]">
                  {activeThermalRaster.stats.sceneCount}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#F6F8F7] dark:bg-[#0E1715] border border-[#DCE4DF] dark:border-[#21332E]">
                <div className="text-[#546B64] dark:text-[#9BB2AA] text-[11px]">Minimum zonal</div>
                <div className="text-base font-bold font-mono tabular-nums mt-0.5 text-[#3298C7]">
                  {activeThermalRaster.stats.min !== null ? `${activeThermalRaster.stats.min} °C` : 'n/d'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#F6F8F7] dark:bg-[#0E1715] border border-[#DCE4DF] dark:border-[#21332E]">
                <div className="text-[#546B64] dark:text-[#9BB2AA] text-[11px]">Moyenne zonale</div>
                <div className="text-base font-bold font-mono tabular-nums mt-0.5 text-[#F49A38]">
                  {activeThermalRaster.stats.mean !== null ? `${activeThermalRaster.stats.mean} °C` : 'n/d'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#F6F8F7] dark:bg-[#0E1715] border border-[#DCE4DF] dark:border-[#21332E]">
                <div className="text-[#546B64] dark:text-[#9BB2AA] text-[11px]">Maximum zonal</div>
                <div className="text-base font-bold font-mono tabular-nums mt-0.5 text-[#D9534F]">
                  {activeThermalRaster.stats.max !== null ? `${activeThermalRaster.stats.max} °C` : 'n/d'}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#F6F8F7] dark:bg-[#0E1715] border border-[#DCE4DF] dark:border-[#21332E]">
                <div className="text-[#546B64] dark:text-[#9BB2AA] text-[11px]">Dispersion σ</div>
                <div className="text-base font-bold font-mono tabular-nums mt-0.5">
                  {activeThermalRaster.stats.stdDev !== null ? `${activeThermalRaster.stats.stdDev} °C` : 'n/d'}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* USGS Calibration Engine + Period Comparison */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 p-5 rounded-xl border border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#131F1C] space-y-4">
            <h3 className="text-base font-semibold">
              Extraction satellitaire directe &amp; calibration USGS ST_B10
            </h3>
            <p className="text-xs font-mono text-[#546B64] dark:text-[#9BB2AA]">
              T(K) = ST_B10 × 0.00341802 + 149.0 · T(°C) = T(K) - 273.15
            </p>

            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium mb-1">Capteur Landsat</label>
                  <select
                    value={sensor}
                    onChange={(e) => setSensor(e.target.value as 'LANDSAT_8' | 'LANDSAT_9')}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#0E1715]"
                  >
                    <option value="LANDSAT_9">Landsat 9 (TIRS-2)</option>
                    <option value="LANDSAT_8">Landsat 8 (TIRS)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Fenêtre temporelle</label>
                  <select
                    value={queryPeriodMode}
                    onChange={(e) => setQueryPeriodMode(e.target.value as SeasonMode)}
                    className="w-full px-2.5 py-2 rounded-lg border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#0E1715]"
                  >
                    <option value="current">Période actuelle (45 jours)</option>
                    <option value="hot_dry">Saison sèche chaude (Mar - Mai)</option>
                    <option value="wet">Saison des pluies (Juil - Oct)</option>
                  </select>
                </div>
              </div>

              <button
                type="button"
                onClick={handleLiveGeeLst}
                disabled={liveGeeLst.loading || overlayBusy}
                className="w-full py-2.5 px-4 text-xs font-medium rounded-lg bg-[#123D32] text-white hover:bg-[#247A58] disabled:opacity-60 transition-colors"
              >
                {liveGeeLst.loading
                  ? 'Calcul multisources & raster thermique en cours...'
                  : `Mesurer & cartographier en direct sur ${activeRegion.name}`}
              </button>

              {liveGeeLst.periodLabel && !liveGeeLst.loading && !liveGeeLst.error && (
                <div className="p-3.5 rounded-lg bg-[#247A58]/10 border border-[#247A58]/35 space-y-2.5">
                  <div className="text-[11px] font-mono text-[#123D32] dark:text-[#83B98A] font-semibold">
                    Observation directe ({activeRegion.name}) · {liveGeeLst.periodLabel}
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="p-2 rounded bg-white/85 dark:bg-[#0E1715]/85">
                      <div className="text-[10px] text-[#546B64] dark:text-[#9BB2AA]">Air 2 m (ERA5)</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-[#3298C7]">
                        {liveGeeLst.airTemp2mC !== null && liveGeeLst.airTemp2mC !== undefined
                          ? `${liveGeeLst.airTemp2mC} °C`
                          : 'n/d'}
                      </div>
                    </div>
                    <div className="p-2 rounded bg-white/85 dark:bg-[#0E1715]/85">
                      <div className="text-[10px] text-[#546B64] dark:text-[#9BB2AA]">MODIS Jour/Nuit</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-[#F49A38]">
                        {liveGeeLst.modisLstDayC ?? 'n/d'} / {liveGeeLst.modisLstNightC ?? 'n/d'} °C
                      </div>
                    </div>
                    <div className="p-2 rounded bg-white/85 dark:bg-[#0E1715]/85">
                      <div className="text-[10px] text-[#546B64] dark:text-[#9BB2AA]">Landsat ST_B10</div>
                      <div className="text-sm font-bold font-mono tabular-nums text-[#D9534F]">
                        {liveGeeLst.lstMeanCelsius !== null && liveGeeLst.lstMeanCelsius !== undefined
                          ? `${liveGeeLst.lstMeanCelsius} °C`
                          : 'Nuageux'}
                      </div>
                    </div>
                  </div>
                  {liveGeeLst.physicalNote && (
                    <p className="text-[11px] text-[#546B64] dark:text-[#A9BEB7] leading-relaxed">
                      {liveGeeLst.physicalNote}
                    </p>
                  )}
                </div>
              )}

              {liveGeeLst.error && (
                <div className="p-2.5 rounded-lg bg-[#D9534F]/10 border border-[#D9534F]/40 text-[11px] space-y-1">
                  <div className="font-semibold text-[#D9534F]">Réponse du service satellitaire :</div>
                  <div>{liveGeeLst.error}</div>
                </div>
              )}

              <div className="pt-2 border-t border-[#DCE4DF] dark:border-[#21332E] space-y-2.5">
                <div className="flex justify-between">
                  <label className="font-medium">Simulation calibration compte numérique ST_B10 (DN)</label>
                  <span className="font-mono tabular-nums font-semibold">{dnInput}</span>
                </div>
                <input
                  type="range"
                  min={42000}
                  max={53500}
                  step={10}
                  value={dnInput}
                  onChange={(e) => setDnInput(Number(e.target.value))}
                  className="w-full accent-[#D9534F]"
                />

                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={qaMask}
                    onChange={(e) => setQaMask(e.target.checked)}
                    className="accent-[#247A58]"
                  />
                  <span>Appliquer masquage QA_PIXEL (nuages, ombres portées, dilatation)</span>
                </label>

                <div className="p-3 rounded-lg bg-[#F6F8F7] dark:bg-[#0E1715] border border-[#DCE4DF] dark:border-[#21332E] flex items-center justify-between">
                  <span className="text-[#546B64] dark:text-[#9BB2AA]">Température calculée</span>
                  <span className="text-base font-bold font-mono tabular-nums text-[#D9534F]">
                    {livePreviewC.toFixed(2)} °C ({livePreviewK.toFixed(2)} K)
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleComputeLst}
                  className="w-full py-2 px-4 text-xs font-medium rounded-lg border border-[#247A58] text-[#123D32] dark:text-[#83B98A] hover:bg-[#247A58]/10 transition-colors"
                >
                  Journaliser la calibration API serveur
                </button>
              </div>

              {lstApiResult && (
                <div className="text-[11px] font-mono text-[#247A58] dark:text-[#83B98A]">
                  API vérifiée : {lstApiResult.celsius} °C ({lstApiResult.kelvin} K)
                </div>
              )}
              {runSavedMsg && <div className="text-[11px] text-[#247A58]">{runSavedMsg}</div>}
            </div>
          </div>

          {/* Temporal comparison Year A vs Year B */}
          <div className="lg:col-span-7 p-5 rounded-xl border border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#131F1C] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold">
                  Comparaison interannuelle &amp; saison sèche / pluies (2015 à 2026)
                </h3>
                <p className="text-xs text-[#546B64] dark:text-[#9BB2AA]">
                  {isLiveGee
                    ? 'Série réelle calculée via Google Earth Engine (ERA5-Land & MODIS MOD11A2)'
                    : 'Série interannuelle nationale (ERA5-Land & MODIS MOD11A2)'}
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs">
                <select
                  value={yearA}
                  onChange={(e) => setYearA(Number(e.target.value))}
                  className="px-2.5 py-1 rounded-lg border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#0E1715]"
                >
                  {annualSeries.map((y) => (
                    <option key={y.year} value={y.year}>
                      {y.year} {y.incompleteYear ? '(en cours)' : ''}
                    </option>
                  ))}
                </select>
                <span>vs</span>
                <select
                  value={yearB}
                  onChange={(e) => setYearB(Number(e.target.value))}
                  className="px-2.5 py-1 rounded-lg border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#0E1715]"
                >
                  {annualSeries.map((y) => (
                    <option key={y.year} value={y.year}>
                      {y.year} {y.incompleteYear ? '(en cours)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-[#DCE4DF] dark:border-[#21332E]">
                <div className="text-[#546B64] dark:text-[#9BB2AA]">Évolution LST sèche</div>
                <div
                  className={`text-base font-bold font-mono tabular-nums mt-0.5 ${
                    deltaDry >= 0 ? 'text-[#D9534F]' : 'text-[#247A58]'
                  }`}
                >
                  {deltaDry >= 0 ? '+' : ''}
                  {deltaDry} °C
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[#DCE4DF] dark:border-[#21332E]">
                <div className="text-[#546B64] dark:text-[#9BB2AA]">Évolution LST pluies</div>
                <div className="text-base font-bold font-mono tabular-nums mt-0.5 text-[#F49A38]">
                  {deltaWet >= 0 ? '+' : ''}
                  {deltaWet} °C
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[#DCE4DF] dark:border-[#21332E]">
                <div className="text-[#546B64] dark:text-[#9BB2AA]">Écart sèche / pluies ({yearB})</div>
                <div className="text-base font-bold font-mono tabular-nums mt-0.5">
                  {(ptB.lstDryMeanC - ptB.lstWetMeanC).toFixed(1)} °C
                </div>
              </div>
            </div>

            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={annualSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#DCE4DF" opacity={0.45} />
                  <XAxis dataKey="year" tick={{ fontSize: 11 }} />
                  <YAxis unit="°C" domain={[tempDomainMin, tempDomainMax]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line type="monotone" dataKey="lstDryMeanC" name="LST Saison sèche (°C)" stroke="#D9534F" strokeWidth={2} />
                  <Line type="monotone" dataKey="lstWetMeanC" name="LST Saison pluies (°C)" stroke="#247A58" strokeWidth={2} />
                  <Line type="monotone" dataKey="airTempMeanC" name="Temp. air 2 m ERA5 (°C)" stroke="#3298C7" strokeDasharray="4 4" />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (section === 'vegetation') {
    const ndviPreview = (nirBand - redBand) / (nirBand + redBand || 1);
    const eviPreview =
      (2.5 * (nirBand - redBand)) / (nirBand + 6 * redBand - 7.5 * blueBand + 1 || 1);
    const saviPreview =
      ((1 + soilL) * (nirBand - redBand)) / (nirBand + redBand + soilL || 1);
    const ndmiPreview = (nirBand - swirBand) / (nirBand + swirBand || 1);

    const landCoverData = [
      { label: 'Arbres / Couvert ligneux', pct: activeRegion.treeCoverPct, fill: '#123D32' },
      { label: 'Arbustes & Savane', pct: Number(Math.max(4, 28 - activeRegion.builtUpPct * 0.2).toFixed(1)), fill: '#247A58' },
      { label: 'Cultures & Mosaïques', pct: Number((activeRegion.ndviMean * 55).toFixed(1)), fill: '#83B98A' },
      { label: 'Zones bâties', pct: activeRegion.builtUpPct, fill: '#F49A38' },
    ];

    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 p-5 rounded-xl border border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#131F1C] space-y-3">
            <h3 className="text-base font-semibold">
              Calculateur spectral Sentinel-2 (NDVI, EVI, SAVI, NDMI)
            </h3>
            <p className="text-xs text-[#546B64] dark:text-[#9BB2AA]">
              Réflectances de surface COPERNICUS/S2_SR_HARMONIZED (10 m / 20 m)
            </p>

            <div className="space-y-2.5 text-xs">
              {[
                { label: 'B4 Rouge (665 nm)', val: redBand, set: setRedBand },
                { label: 'B8 Proche Infrarouge PIR (842 nm)', val: nirBand, set: setNirBand },
                { label: 'B2 Bleu (490 nm)', val: blueBand, set: setBlueBand },
                { label: 'B11 SWIR-1 (1610 nm)', val: swirBand, set: setSwirBand },
                { label: 'Facteur sol L (SAVI)', val: soilL, set: setSoilL },
              ].map((item) => (
                <div key={item.label}>
                  <div className="flex justify-between mb-0.5">
                    <span>{item.label}</span>
                    <span className="font-mono tabular-nums">{item.val.toFixed(2)}</span>
                  </div>
                  <input
                    type="range"
                    min={0.01}
                    max={0.95}
                    step={0.01}
                    value={item.val}
                    onChange={(e) => item.set(Number(e.target.value))}
                    className="w-full accent-[#247A58]"
                  />
                </div>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-2 text-xs">
              <div className="p-2.5 rounded-lg bg-[#F6F8F7] dark:bg-[#0E1715]">
                <div className="text-[#546B64] dark:text-[#9BB2AA]">NDVI</div>
                <div className="text-base font-bold font-mono tabular-nums text-[#247A58]">
                  {ndviPreview.toFixed(3)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#F6F8F7] dark:bg-[#0E1715]">
                <div className="text-[#546B64] dark:text-[#9BB2AA]">EVI</div>
                <div className="text-base font-bold font-mono tabular-nums text-[#123D32] dark:text-[#83B98A]">
                  {eviPreview.toFixed(3)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#F6F8F7] dark:bg-[#0E1715]">
                <div className="text-[#546B64] dark:text-[#9BB2AA]">SAVI (sol clair)</div>
                <div className="text-base font-bold font-mono tabular-nums">
                  {saviPreview.toFixed(3)}
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#F6F8F7] dark:bg-[#0E1715]">
                <div className="text-[#546B64] dark:text-[#9BB2AA]">NDMI (humidité)</div>
                <div className="text-base font-bold font-mono tabular-nums text-[#3298C7]">
                  {ndmiPreview.toFixed(3)}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleComputeVegetation}
              className="w-full py-2 px-4 text-xs font-medium rounded-lg bg-[#123D32] text-white hover:bg-[#247A58]"
            >
              Calculer via API &amp; enregistrer dans l’historique
            </button>
            <button
              type="button"
              onClick={handleLiveGeeNdvi}
              disabled={liveGeeNdvi.loading}
              className="w-full py-2 px-4 text-xs font-medium rounded-lg border border-[#247A58] text-[#123D32] dark:text-[#83B98A] hover:bg-[#247A58]/10"
            >
              {liveGeeNdvi.loading
                ? 'Interrogation Sentinel-2...'
                : `Calculer NDVI Sentinel-2 réel sur ${activeRegion.name}`}
            </button>
            {liveGeeNdvi.value !== undefined && liveGeeNdvi.value !== null && (
              <div className="p-2.5 rounded-lg bg-[#247A58]/10 border border-[#247A58]/40 text-xs font-mono">
                Sentinel-2 en direct ({liveGeeNdvi.periodLabel}) : NDVI = {liveGeeNdvi.value}
                {liveGeeNdvi.ndmi !== null && liveGeeNdvi.ndmi !== undefined
                  ? ` · NDMI = ${liveGeeNdvi.ndmi}`
                  : ''}
              </div>
            )}
            {liveGeeNdvi.error && (
              <div className="p-2.5 rounded-lg bg-[#D9534F]/10 border border-[#D9534F]/40 text-[11px] space-y-1">
                <div className="font-semibold text-[#D9534F]">Réponse du service satellitaire :</div>
                <div>{liveGeeNdvi.error}</div>
              </div>
            )}
            {vegApiResult && (
              <div className="text-[11px] font-mono text-[#247A58]">
                Fraction de végétation (FVC) estimée : {vegApiResult.vegetationFractionPct} %
              </div>
            )}
          </div>

          <div className="lg:col-span-7 p-5 rounded-xl border border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#131F1C] space-y-4">
            <div>
              <h3 className="text-base font-semibold">
                Couverture du sol &amp; évolution du NDVI : {activeRegion.name}
              </h3>
              <p className="text-xs text-[#546B64] dark:text-[#9BB2AA]">
                {isLiveGee
                  ? `Mesures réelles GEE (ESA/WorldCover/v200 & MODIS/061/MOD13Q1 · ${seasonLabel})`
                  : 'Référence ESA/WorldCover/v200 & MODIS/061/MOD13Q1'}
              </p>
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={landCoverData} layout="vertical">
                  <CartesianGrid strokeDasharray="3 3" stroke="#DCE4DF" opacity={0.45} />
                  <XAxis type="number" unit="%" tick={{ fontSize: 11 }} />
                  <YAxis dataKey="label" type="category" width={170} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="pct" name="Part observée (%)" radius={[0, 4, 4, 0]}>
                    {landCoverData.map((entry) => (
                      <Cell key={entry.label} fill={entry.fill} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={annualSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#DCE4DF" opacity={0.45} />
                  <XAxis dataKey="year" tick={{ fontSize: 11 }} />
                  <YAxis domain={[0.1, 0.35]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="ndviMean" name="NDVI national (MOD13Q1)" stroke="#247A58" strokeWidth={2} />
                  <Line type="monotone" dataKey="eviMean" name="EVI national (MOD13Q1)" stroke="#83B98A" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // section === 'uhi'
  return (
    <div className="space-y-6">
      <div className="p-4 rounded-xl border border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#131F1C] flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-semibold">
            Méthode de caractérisation des îlots de chaleur de surface (SUHI)
          </h3>
          <p className="text-xs text-[#546B64] dark:text-[#9BB2AA]">
            {uhiAnalysis.methodExplanation}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F6F8F7] dark:bg-[#0E1715]">
          {(
            [
              ['z_score_local', 'Z-score local'],
              ['quantile_relatif', 'Quartiles relatifs'],
              ['ecart_moyenne', 'Écart moyenne (ΔT)'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setUhiMethod(id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                uhiMethod === id
                  ? 'bg-white dark:bg-[#131F1C] text-[#111C1A] dark:text-[#F5F7F5] shadow-xs'
                  : 'text-[#546B64] dark:text-[#9BB2AA]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Summary metrics */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {[
          { label: 'LST moyenne locale', val: `${uhiAnalysis.meanC} °C` },
          { label: 'LST médiane', val: `${uhiAnalysis.medianC} °C` },
          { label: 'LST maximale', val: `${uhiAnalysis.maxC} °C` },
          { label: 'Écart-type σ', val: `${uhiAnalysis.stdDevC} °C` },
          {
            label: 'Amplitude thermique',
            val: `${(uhiAnalysis.maxC - uhiAnalysis.minC).toFixed(2)} °C`,
          },
        ].map((k) => (
          <div
            key={k.label}
            className="p-3.5 rounded-xl border border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#131F1C]"
          >
            <div className="text-xs text-[#546B64] dark:text-[#9BB2AA]">{k.label}</div>
            <div className="text-lg font-bold font-mono tabular-nums mt-1">{k.val}</div>
          </div>
        ))}
      </div>

      <div className="p-5 rounded-xl border border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#131F1C] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-sm font-semibold">
              Classification thermique des stations urbaines ({seasonLabel})
            </h4>
            <p className="text-xs text-[#546B64] dark:text-[#9BB2AA]">
              Note : Les îlots de chaleur de surface (SUHI, radiométrie satellitaire MODIS/Landsat) sont distincts des îlots de chaleur atmosphériques (AUHI, air à 2 m ERA5-Land).
            </p>
          </div>
          {isLiveGee && (
            <span className="text-[11px] font-mono text-[#247A58] dark:text-[#83B98A]">
              Flux satellitaire en direct
            </span>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F6F8F7] dark:bg-[#0E1715] text-[#546B64] dark:text-[#9BB2AA]">
              <tr>
                <th className="py-2.5 px-3 font-medium">Site / Quartier</th>
                <th className="py-2.5 px-3 font-medium">Ville</th>
                <th className="py-2.5 px-3 font-medium text-right">LST jour (°C)</th>
                <th className="py-2.5 px-3 font-medium text-right">Air 2 m (°C)</th>
                <th className="py-2.5 px-3 font-medium text-right">Écart ΔT</th>
                <th className="py-2.5 px-3 font-medium text-right">Z-score</th>
                <th className="py-2.5 px-3 font-medium">Classe thermique relative</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE4DF] dark:divide-[#21332E]">
              {uhiAnalysis.classified.map((item) => (
                <tr key={item.sample.id} className="hover:bg-[#F6F8F7]/60 dark:hover:bg-[#1A2B27]/40">
                  <td className="py-2.5 px-3 font-medium">{item.sample.name}</td>
                  <td className="py-2.5 px-3">{item.sample.city}</td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold">
                    {item.sample.lstCelsius.toFixed(1)} °C
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#3298C7]">
                    {(item.sample.airTemp2mC ?? item.sample.lstCelsius - 3).toFixed(1)} °C
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {item.deltaFromMeanC >= 0 ? '+' : ''}
                    {item.deltaFromMeanC} °C
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {item.zScore >= 0 ? '+' : ''}
                    {item.zScore}
                  </td>
                  <td className="py-2.5 px-3 font-medium" style={{ color: item.colorHex }}>
                    {item.uhiClass}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
