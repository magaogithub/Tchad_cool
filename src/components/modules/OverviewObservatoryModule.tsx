import React, { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ArrowRight, Database, Download, Flame, MapPin, ShieldAlert, Trees } from 'lucide-react';
import {
  AdminRegion,
  AnnualClimateSeriesPoint,
  CHAD_ANNUAL_SERIES_2014_2026,
  CHAD_CLIMATE_ZONES,
  CHAD_REGIONS,
  CHAD_URBAN_SAMPLES,
  ClimateZoneId,
  UrbanStationSample,
} from '../../data/chadGeography.ts';
import { exportCsvUtf8, exportExcelSpreadsheetXml } from '../../utils/exportTools.ts';
import type { GeeStatusResponse } from '../../server/geeService.ts';

interface OverviewProps {
  mode: 'overview' | 'observatory';
  selectedProvinceId: string;
  onSelectProvince: (id: string) => void;
  onNavigateModule: (moduleId: string) => void;
  geeStatus: GeeStatusResponse | null;
  regions?: AdminRegion[];
  stations?: UrbanStationSample[];
  annualSeries?: AnnualClimateSeriesPoint[];
  seasonLabel?: string;
  telemetryLoading?: boolean;
  isLiveGee?: boolean;
  plantationStats: {
    projectCount: number;
    totalTrees: number;
    totalAreaHa: number;
    avgSurvivalPct: number;
  };
}

export function OverviewObservatoryModule({
  mode,
  selectedProvinceId,
  onSelectProvince,
  onNavigateModule,
  geeStatus,
  regions = CHAD_REGIONS,
  stations = CHAD_URBAN_SAMPLES,
  annualSeries = CHAD_ANNUAL_SERIES_2014_2026,
  seasonLabel = 'Période actuelle',
  telemetryLoading = false,
  isLiveGee = false,
  plantationStats,
}: OverviewProps) {
  const [yearFilter, setYearFilter] = useState<number>(
    annualSeries[annualSeries.length - 1]?.year || 2026
  );
  const [zoneFilter, setZoneFilter] = useState<'all' | ClimateZoneId>('all');

  const filteredRegions = useMemo(() => {
    return regions.filter((r) => {
      if (selectedProvinceId !== 'all' && r.id !== selectedProvinceId) return false;
      if (zoneFilter !== 'all' && r.climateZone !== zoneFilter) return false;
      return true;
    });
  }, [regions, selectedProvinceId, zoneFilter]);

  const activeRegion = useMemo(
    () => regions.find((r) => r.id === selectedProvinceId) || null,
    [regions, selectedProvinceId]
  );

  const yearPoint =
    annualSeries.find((y) => y.year === yearFilter) || annualSeries[annualSeries.length - 1];

  const metricsSummary = useMemo(() => {
    const list = filteredRegions.length > 0 ? filteredRegions : regions;
    const totalAreaKm2 = list.reduce((a, r) => a + r.areaKm2, 0);
    const totalPop = list.reduce((a, r) => a + r.populationEst, 0);
    const avgAir2m = list.reduce((a, r) => a + r.airTemp2mMeanC, 0) / list.length;
    const avgLstDay = list.reduce((a, r) => a + r.lstMeanDryC, 0) / list.length;
    const avgLstNight = list.reduce((a, r) => a + r.lstMeanWetC, 0) / list.length;
    const maxLst = Math.max(...list.map((r) => r.lstMeanDryC));
    const avgNdvi = list.reduce((a, r) => a + r.ndviMean, 0) / list.length;
    const avgTreeCover = list.reduce((a, r) => a + r.treeCoverPct, 0) / list.length;
    const hotAreaKm2 = list.reduce(
      (a, r) => a + (r.lstMeanDryC >= 35 ? r.areaKm2 * 0.34 : r.areaKm2 * 0.14),
      0
    );
    const exposedPop = Math.round(
      list.reduce((a, r) => a + r.populationEst * (r.urbanPopulationPct / 100) * 0.68, 0)
    );
    const avgTrend = list.reduce((a, r) => a + r.thermalTrendPerDecadeC, 0) / list.length;

    return {
      totalAreaKm2,
      totalPop,
      avgAir2m: Number(avgAir2m.toFixed(1)),
      avgLstDay: Number(avgLstDay.toFixed(1)),
      avgLstNight: Number(avgLstNight.toFixed(1)),
      maxLst: Number(maxLst.toFixed(1)),
      avgNdvi: Number(avgNdvi.toFixed(3)),
      avgTreeCover: Number(avgTreeCover.toFixed(1)),
      hotAreaKm2: Math.round(hotAreaKm2),
      exposedPop,
      avgTrend: Number(avgTrend.toFixed(2)),
    };
  }, [filteredRegions, regions]);

  const handleExportTable = (format: 'csv' | 'excel') => {
    const headers = [
      'Province',
      'Chef-lieu',
      'Zone climatique',
      'Superficie (km2)',
      'Population estimée',
      'Temp air 2m ERA5 (°C)',
      'LST jour MODIS (°C)',
      'LST nuit MODIS (°C)',
      'NDVI moyen',
      'Couvert arboré (%)',
    ];
    const rows = filteredRegions.map((r) => [
      r.name,
      r.capital,
      r.climateZone,
      r.areaKm2,
      r.populationEst,
      r.airTemp2mMeanC,
      r.lstMeanDryC,
      r.lstMeanWetC,
      r.ndviMean,
      r.treeCoverPct,
    ]);
    if (format === 'csv') {
      exportCsvUtf8('tchad_cool_observatoire_national.csv', headers, rows);
    } else {
      exportExcelSpreadsheetXml('tchad_cool_observatoire_national.xls', 'Observatoire', headers, rows);
    }
  };

  const seriesTempMin = Math.floor(
    Math.min(...annualSeries.map((s) => Math.min(s.airTempMeanC, s.lstDryMeanC, s.lstWetMeanC)), 22)
  );
  const seriesTempMax = Math.ceil(
    Math.max(...annualSeries.map((s) => Math.max(s.airTempMeanC, s.lstDryMeanC, s.lstWetMeanC)), 48)
  );

  if (mode === 'overview') {
    return (
      <div className="space-y-6">
        {/* Hero Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          <div className="lg:col-span-7 p-6 sm:p-8 rounded-xl border border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#131F1C] flex flex-col justify-between gap-6">
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[#247A58] dark:text-[#83B98A]">
                <span>République du Tchad</span>
                <span>·</span>
                <span>{isLiveGee ? 'Flux satellitaire actif' : 'Synchronisation satellitaire'}</span>
                <span>·</span>
                <span>{seasonLabel}</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-balance text-[#111C1A] dark:text-[#F5F7F5]">
                Observer la chaleur. Comprendre les territoires. Agir pour le climat.
              </h2>
              <p className="text-sm leading-relaxed text-[#546B64] dark:text-[#A9BEB7] max-w-2xl">
                TCHAD COOL combine les mesures de température de l’air ERA5-Land, la télédétection
                thermique MODIS et Landsat 8/9, les indices spectraux Sentinel-2 et le suivi de
                terrain pour orienter la végétalisation prioritaire des villes tchadiennes.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => onNavigateModule('map')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg bg-[#123D32] text-white hover:bg-[#247A58] transition-colors whitespace-nowrap"
              >
                Cartographie nationale
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => onNavigateModule('workbench')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg border border-[#247A58]/50 text-[#123D32] dark:text-[#83B98A] hover:bg-[#247A58]/10 transition-colors whitespace-nowrap"
              >
                Acquisition &amp; Indices
              </button>
              <button
                type="button"
                onClick={() => onNavigateModule('thermal')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg border border-[#DCE4DF] dark:border-[#263C36] hover:bg-[#F6F8F7] dark:hover:bg-[#1A2B27] transition-colors whitespace-nowrap"
              >
                Analyse thermique
              </button>
              <button
                type="button"
                onClick={() => onNavigateModule('priority')}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-medium rounded-lg border border-[#DCE4DF] dark:border-[#263C36] hover:bg-[#F6F8F7] dark:hover:bg-[#1A2B27] transition-colors whitespace-nowrap"
              >
                Sites prioritaires
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 relative rounded-xl overflow-hidden border border-[#DCE4DF] dark:border-[#21332E] min-h-[250px] bg-[#123D32]">
            <img
              src="/src/assets/images/chad_earth_observation_1796732471467.jpg"
              alt="Observation satellitaire du bassin du Lac Tchad et du delta du Chari-Logone"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#0B1311]/90 via-[#0B1311]/25 to-transparent flex flex-col justify-end p-5 text-white">
              <div className="text-xs font-mono text-[#83B98A]">
                Bassin du Lac Tchad &amp; delta Chari-Logone
              </div>
              <div className="text-sm font-semibold mt-0.5">
                Surveillance multispectrale (10 m à 11 km) sur 12 provinces pilotes
              </div>
            </div>
          </div>
        </section>

        {/* 4-column National KPI Strip */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-xl border border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#131F1C]">
            <div className="text-xs text-[#546B64] dark:text-[#9BB2AA]">
              Température air à 2 m (ERA5-Land)
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span
                className={`text-2xl font-bold font-mono tabular-nums text-[#3298C7] ${
                  telemetryLoading ? 'animate-pulse opacity-60' : ''
                }`}
              >
                {metricsSummary.avgAir2m.toFixed(1)}
              </span>
              <span className="text-xs font-mono text-[#546B64] dark:text-[#9BB2AA]">°C (ambiant)</span>
            </div>
            <div className="mt-1 text-xs text-[#546B64] dark:text-[#9BB2AA]">
              {activeRegion ? activeRegion.name : `${filteredRegions.length} provinces`} · {seasonLabel}
            </div>
          </div>

          <div className="p-4 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623]">
            <div className="text-xs text-[#546B64] dark:text-[#9BB2AA]">
              LST surface jour / nuit (MODIS)
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span
                className={`text-2xl font-bold font-mono tabular-nums text-[#D9534F] ${
                  telemetryLoading ? 'animate-pulse opacity-60' : ''
                }`}
              >
                {metricsSummary.avgLstDay.toFixed(1)}
              </span>
              <span className="text-xs font-mono text-[#546B64] dark:text-[#9BB2AA]">
                °C jour / {metricsSummary.avgLstNight.toFixed(1)} °C nuit
              </span>
            </div>
            <div className="mt-1 text-xs text-[#546B64] dark:text-[#9BB2AA]">
              MODIS/061/MOD11A2 · Max {metricsSummary.maxLst.toFixed(1)} °C
            </div>
          </div>

          <div className="p-4 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623]">
            <div className="text-xs text-[#546B64] dark:text-[#9BB2AA]">
              Végétation &amp; couvert arboré
            </div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span
                className={`text-2xl font-bold font-mono tabular-nums text-[#247A58] dark:text-[#83B98A] ${
                  telemetryLoading ? 'animate-pulse opacity-60' : ''
                }`}
              >
                {metricsSummary.avgNdvi.toFixed(3)}
              </span>
              <span className="text-xs font-mono text-[#546B64] dark:text-[#9BB2AA]">NDVI</span>
            </div>
            <div className="mt-1 text-xs text-[#546B64] dark:text-[#9BB2AA]">
              Couvert arboré {metricsSummary.avgTreeCover.toFixed(1)} % (ESA WorldCover)
            </div>
          </div>

          <div className="p-4 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623]">
            <div className="text-xs text-[#546B64] dark:text-[#9BB2AA]">Plantations enregistrées</div>
            <div className="mt-1.5 flex items-baseline gap-1.5">
              <span className="text-2xl font-bold font-mono tabular-nums text-[#123D32] dark:text-[#83B98A]">
                {plantationStats.totalTrees.toLocaleString('fr-FR')}
              </span>
              <span className="text-xs font-mono text-[#546B64] dark:text-[#9BB2AA]">plants</span>
            </div>
            <div className="mt-1 text-xs text-[#546B64] dark:text-[#9BB2AA]">
              {plantationStats.projectCount} projets · Survie moy. {plantationStats.avgSurvivalPct.toFixed(0)} %
            </div>
          </div>
        </section>

        {/* Architecture & GEE Readiness */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 p-5 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold">
                  Trajectoire climatique nationale (2015 à 2026)
                </h3>
                <p className="text-xs text-[#546B64] dark:text-[#9BB2AA]">
                  Série interannuelle Google Earth Engine (ERA5-Land, MODIS MOD11A2 et MOD13Q1). 2026 est en cours.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateModule('observatory')}
                className="text-xs font-medium text-[#247A58] hover:underline whitespace-nowrap"
              >
                Explorer l’observatoire →
              </button>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={annualSeries}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#DCE4DF" opacity={0.45} />
                  <XAxis dataKey="year" tick={{ fontSize: 11 }} />
                  <YAxis
                    yAxisId="left"
                    domain={[seriesTempMin, seriesTempMax]}
                    tick={{ fontSize: 11 }}
                    unit="°C"
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    domain={[0.1, 0.35]}
                    tick={{ fontSize: 11 }}
                  />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey="lstDryMeanC"
                    name="LST jour sèche (°C)"
                    stroke="#D9534F"
                    fill="#D9534F"
                    fillOpacity={0.14}
                  />
                  <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey="airTempMeanC"
                    name="Air 2 m ERA5 (°C)"
                    stroke="#3298C7"
                    fill="#3298C7"
                    fillOpacity={0.1}
                  />
                  <Area
                    yAxisId="right"
                    type="monotone"
                    dataKey="ndviMean"
                    name="NDVI moyen (MOD13Q1)"
                    stroke="#247A58"
                    fill="#83B98A"
                    fillOpacity={0.18}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 p-5 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] space-y-4">
            <h3 className="text-base font-semibold">Moteur satellitaire Google Earth Engine</h3>
            <div className="p-3.5 rounded-lg border border-[#DCE4DF] dark:border-[#243834] bg-[#F6F8F7] dark:bg-[#0E1715] space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#546B64] dark:text-[#9BB2AA]">Infrastructure</span>
                <span className="font-semibold text-[#123D32] dark:text-[#83B98A]">
                  Observatoire Satellitaire National
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#546B64] dark:text-[#9BB2AA]">Catalogue officiel</span>
                <span
                  className={`font-medium ${
                    geeStatus?.catalogAccessible ? 'text-[#247A58]' : 'text-[#F49A38]'
                  }`}
                >
                  {geeStatus?.catalogAccessible ? 'Connecté (11 collections)' : 'En cours de vérification'}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#546B64] dark:text-[#9BB2AA]">Calculs satellitaires</span>
                <span
                  className={`font-medium ${
                    geeStatus?.computationsAllowed ? 'text-[#247A58]' : 'text-[#F49A38]'
                  }`}
                >
                  {geeStatus?.computationsAllowed ? 'Actif en direct' : 'Initialisation en cours'}
                </span>
              </div>
              <p className="text-[11px] text-[#546B64] dark:text-[#9BB2AA] leading-relaxed pt-1.5 border-t border-[#DCE4DF] dark:border-[#243834]">
                {geeStatus?.message ||
                  'Vérification de la connectivité Google Earth Engine en cours...'}
              </p>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#111C1A] dark:text-[#F5F7F5]">
                Accès direct aux moteurs scientifiques
              </div>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'uhi', label: 'Îlots de chaleur', icon: Flame },
                  { id: 'vegetation', label: 'Indices NDVI / EVI', icon: Trees },
                  { id: 'vulnerability', label: 'Vulnérabilité', icon: ShieldAlert },
                  { id: 'catalog', label: '11 Collections GEE', icon: Database },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onNavigateModule(item.id)}
                      className="flex items-center gap-2 p-2.5 text-left text-xs font-medium rounded-lg border border-[#DCE4DF] dark:border-[#243834] hover:border-[#247A58] transition-colors"
                    >
                      <Icon className="w-4 h-4 text-[#247A58] shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  // Observatoire national
  return (
    <div className="space-y-6">
      {/* Filter Toolbar */}
      <div className="p-4 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Année série interannuelle"
            value={yearFilter}
            onChange={(e) => setYearFilter(Number(e.target.value))}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCE4DF] dark:border-[#2A403B] bg-[#F5F7F5] dark:bg-[#111C1A]"
          >
            {annualSeries.map((y) => (
              <option key={y.year} value={y.year}>
                {y.year} {y.incompleteYear ? '(Année en cours)' : ''}
              </option>
            ))}
          </select>

          <select
            aria-label="Zone climatique"
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value as 'all' | ClimateZoneId)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCE4DF] dark:border-[#2A403B] bg-[#F5F7F5] dark:bg-[#111C1A]"
          >
            <option value="all">Toutes zones climatiques</option>
            <option value="saharien">Zone Saharienne (Nord)</option>
            <option value="sahelien">Zone Sahélienne (Centre)</option>
            <option value="soudanien">Zone Soudanienne (Sud)</option>
          </select>

          <select
            aria-label="Province"
            value={selectedProvinceId}
            onChange={(e) => onSelectProvince(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCE4DF] dark:border-[#2A403B] bg-[#F5F7F5] dark:bg-[#111C1A]"
          >
            <option value="all">Toutes les provinces (12)</option>
            {regions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name} ({r.capital})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleExportTable('csv')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-[#DCE4DF] dark:border-[#2A403B] hover:bg-[#F5F7F5] dark:hover:bg-[#1E312D]"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => handleExportTable('excel')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#123D32] text-white hover:bg-[#247A58]"
          >
            <Download className="w-3.5 h-3.5" />
            Export Excel
          </button>
        </div>
      </div>

      {yearPoint?.incompleteYear && (
        <div className="p-3 rounded-lg border border-[#F49A38]/50 bg-[#F49A38]/10 text-xs text-[#111C1A] dark:text-[#F5F7F5]">
          Note méthodologique : L’année <strong>{yearPoint.year}</strong> étant en cours, les cumuls annuels sont arrêtés à la dernière acquisition satellitaire disponible.
        </div>
      )}

      {/* 14 National Indicators Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
        {[
          { label: 'Superficie analysée', val: `${metricsSummary.totalAreaKm2.toLocaleString('fr-FR')} km²` },
          { label: 'Chefs-lieux couverts', val: `${filteredRegions.length} pôles` },
          { label: 'Air 2 m (ERA5-Land)', val: `${metricsSummary.avgAir2m.toFixed(1)} °C` },
          { label: 'LST jour (MODIS)', val: `${metricsSummary.avgLstDay.toFixed(1)} °C` },
          { label: 'LST nuit (MODIS)', val: `${metricsSummary.avgLstNight.toFixed(1)} °C` },
          { label: 'Tendance décennale', val: `+${metricsSummary.avgTrend.toFixed(2)} °C/10a` },
          { label: 'Pop. urbaine exposée', val: `${metricsSummary.exposedPop.toLocaleString('fr-FR')}` },
          { label: 'Couvert arboré', val: `${metricsSummary.avgTreeCover.toFixed(1)} %` },
          { label: 'NDVI moyen', val: `${metricsSummary.avgNdvi.toFixed(3)}` },
          { label: 'Stations urbaines', val: `${stations.length} sites` },
          {
            label: 'Surface prioritaire',
            val: `${stations.reduce((a, s) => a + s.availableAreaHa, 0).toFixed(1)} ha`,
          },
          { label: 'Surface restaurée', val: `${plantationStats.totalAreaHa.toFixed(1)} ha` },
          { label: 'Arbres plantés', val: `${plantationStats.totalTrees.toLocaleString('fr-FR')}` },
          { label: 'Taux de survie moy.', val: `${plantationStats.avgSurvivalPct.toFixed(1)} %` },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="p-3 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623]"
          >
            <div className="text-[11px] text-[#546B64] dark:text-[#9BB2AA] truncate">{kpi.label}</div>
            <div className="mt-1 text-sm font-bold font-mono tabular-nums">{kpi.val}</div>
          </div>
        ))}
      </div>

      {/* Regional Chart & Climate Zone Calendars */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 p-5 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623]">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-base font-semibold">
                Comparaison provinciale : Air à 2 m vs LST jour et nuit ({seasonLabel})
              </h3>
              <p className="text-xs text-[#546B64] dark:text-[#9BB2AA]">
                Observations GEE : réanalyse atmosphérique ERA5-Land à 2 m et radiométrie MODIS MOD11A2 (jour/nuit).
              </p>
            </div>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={filteredRegions}>
                <CartesianGrid strokeDasharray="3 3" stroke="#DCE4DF" opacity={0.45} />
                <XAxis dataKey="capital" tick={{ fontSize: 11 }} />
                <YAxis unit="°C" domain={[15, 52]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="airTemp2mMeanC" name="Air 2 m ERA5 (°C)" fill="#3298C7" radius={[3, 3, 0, 0]} />
                <Bar dataKey="lstMeanDryC" name="LST jour MODIS (°C)" fill="#D9534F" radius={[3, 3, 0, 0]} />
                <Bar dataKey="lstMeanWetC" name="LST nuit MODIS (°C)" fill="#83B98A" radius={[3, 3, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 p-5 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] space-y-3">
          <h3 className="text-base font-semibold">Calendriers saisonniers par zone</h3>
          <p className="text-xs text-[#546B64] dark:text-[#9BB2AA]">
            {activeRegion
              ? `Focus actif : ${activeRegion.name} (${CHAD_CLIMATE_ZONES[activeRegion.climateZone].name})`
              : 'Le Tchad couvre trois régimes climatiques distincts du nord au sud.'}
          </p>
          <div className="space-y-2.5">
            {Object.values(CHAD_CLIMATE_ZONES).map((cz) => (
              <div
                key={cz.id}
                className={`p-3 rounded-lg border text-xs space-y-1 ${
                  activeRegion?.climateZone === cz.id
                    ? 'border-[#247A58] bg-[#247A58]/10'
                    : 'border-[#DCE4DF] dark:border-[#243834]'
                }`}
              >
                <div className="font-semibold flex items-center justify-between">
                  <span>{cz.name}</span>
                  <span className="font-mono text-[11px] text-[#546B64] dark:text-[#9BB2AA]">
                    {cz.annualRainfallMm}
                  </span>
                </div>
                <div className="text-[11px] text-[#546B64] dark:text-[#9BB2AA]">
                  {cz.seasons.map((s) => `${s.label} (${s.months})`).join(' · ')}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Regional Table */}
      <div className="rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#DCE4DF] dark:border-[#243834] flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">
            Tableau synthétique par province ({filteredRegions.length})
          </h3>
          <span className="text-[11px] font-mono text-[#247A58] dark:text-[#83B98A]">
            {isLiveGee ? `Flux satellitaire GEE · ${seasonLabel}` : seasonLabel}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#F5F7F5] dark:bg-[#111C1A] text-[#546B64] dark:text-[#9BB2AA]">
              <tr>
                <th className="py-2.5 px-4 font-medium">Province / Ville</th>
                <th className="py-2.5 px-4 font-medium">Zone climatique</th>
                <th className="py-2.5 px-4 font-medium text-right">Air 2 m (ERA5)</th>
                <th className="py-2.5 px-4 font-medium text-right">LST jour (MODIS)</th>
                <th className="py-2.5 px-4 font-medium text-right">LST nuit (MODIS)</th>
                <th className="py-2.5 px-4 font-medium text-right">NDVI</th>
                <th className="py-2.5 px-4 font-medium text-right">Arboré</th>
                <th className="py-2.5 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DCE4DF] dark:divide-[#243834]">
              {filteredRegions.map((r) => (
                <tr key={r.id} className="hover:bg-[#F5F7F5]/60 dark:hover:bg-[#1E312D]/40">
                  <td className="py-2.5 px-4 font-medium">
                    {r.name} <span className="text-[#546B64] dark:text-[#9BB2AA]">({r.capital})</span>
                  </td>
                  <td className="py-2.5 px-4 capitalize">{r.climateZone}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#3298C7] font-semibold">
                    {r.airTemp2mMeanC.toFixed(1)} °C
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-[#D9534F] font-semibold">
                    {r.lstMeanDryC.toFixed(1)} °C
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {r.lstMeanWetC.toFixed(1)} °C
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {r.ndviMean.toFixed(3)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {r.treeCoverPct.toFixed(1)} %
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        onSelectProvince(r.id);
                        onNavigateModule('map');
                      }}
                      className="inline-flex items-center gap-1 text-xs font-medium text-[#247A58] hover:underline"
                    >
                      <MapPin className="w-3 h-3" />
                      Zoomer
                    </button>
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
