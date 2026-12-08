import React, { useState } from 'react';
import {
  CheckCircle2,
  CloudOff,
  Database,
  Download,
  FileText,
  RefreshCw,
  ShieldCheck,
  Trees,
  WifiOff,
} from 'lucide-react';
import {
  AdminRegion,
  CHAD_REGIONS,
  CHAD_URBAN_SAMPLES,
  UrbanStationSample,
} from '../../data/chadGeography.ts';
import { ROLE_LABELS, UserRole, useAuth } from '../../context/AuthContext.tsx';
import { LocaleCode, useThemeI18n } from '../../context/ThemeI18nContext.tsx';
import type { GeeCollectionSpec, GeeStatusResponse } from '../../server/geeService.ts';
import {
  exportCsvUtf8,
  exportExcelSpreadsheetXml,
  exportScientificPdfReport,
} from '../../utils/exportTools.ts';

export interface PlantationProjectItem {
  id: string;
  name: string;
  province: string;
  city: string;
  lat: number;
  lng: number;
  areaHa: number;
  species: string;
  seedlingCount: number;
  survivalRatePct: number;
  plantedDate: string;
  partnerOrg: string;
  responsibleName: string;
  status: 'planifie' | 'en_cours' | 'suivi' | 'termine';
  notes?: string;
  offlinePending?: boolean;
}

export interface AnalysisRunItem {
  id: string;
  moduleType: string;
  areaName: string;
  collectionId: string;
  periodLabel: string;
  geeProjectId: string;
  dataMode: string;
  resultSummary: string;
  status: string;
  createdAtLabel: string;
}

interface OperationsProps {
  section: 'projects' | 'tracking' | 'reports' | 'catalog' | 'users' | 'admin';
  projects: PlantationProjectItem[];
  offlineQueueCount: number;
  isOnline: boolean;
  regions?: AdminRegion[];
  stations?: UrbanStationSample[];
  seasonLabel?: string;
  isLiveGee?: boolean;
  onCreateProject: (proj: Omit<PlantationProjectItem, 'id'>) => Promise<void>;
  onUpdateProjectSurvival: (id: string, survivalRatePct: number, status: PlantationProjectItem['status']) => Promise<void>;
  onSyncOfflineQueue: () => Promise<void>;
  analysisRuns: AnalysisRunItem[];
  collections: GeeCollectionSpec[];
  geeStatus: GeeStatusResponse | null;
  onRefreshGeeStatus: () => Promise<void>;
  getMapSnapshot: () => string | null;
}

export function OperationsAndAdminModules({
  section,
  projects,
  offlineQueueCount,
  isOnline,
  regions = CHAD_REGIONS,
  stations = CHAD_URBAN_SAMPLES,
  seasonLabel = 'Période actuelle',
  isLiveGee = false,
  onCreateProject,
  onUpdateProjectSurvival,
  onSyncOfflineQueue,
  analysisRuns,
  collections,
  geeStatus,
  onRefreshGeeStatus,
  getMapSnapshot,
}: OperationsProps) {
  const { user, profile, isAdmin, signInWithGoogle, signOutUser } = useAuth();
  const { theme, toggleTheme, locale, setLocale } = useThemeI18n();

  // New project form state
  const [name, setName] = useState('');
  const [province, setProvince] = useState(CHAD_REGIONS[0].name);
  const [city, setCity] = useState("N'Djamena");
  const [areaHa, setAreaHa] = useState(2.4);
  const [species, setSpecies] = useState('Azadirachta indica (Neem), Acacia senegal');
  const [seedlingCount, setSeedlingCount] = useState(650);
  const [partnerOrg, setPartnerOrg] = useState('Mairie / ONG Locale');
  const [responsibleName, setResponsibleName] = useState('Équipe Terrain Tchad');
  const [notes, setNotes] = useState('');
  const [projFeedback, setProjFeedback] = useState<string | null>(null);

  // Reports state
  const [reportOrientation, setReportOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [reportZoneId, setReportZoneId] = useState<string>('ndjamena');
  const [reportAuthor, setReportAuthor] = useState('Observatoire National TCHAD COOL');

  // Catalog probe state
  const [probeResult, setProbeResult] = useState<string | null>(null);
  const [verifiedMap, setVerifiedMap] = useState<
    Record<string, { verifiedLive: boolean; updateTime?: string; message: string }>
  >({});
  const [verifyingAll, setVerifyingAll] = useState(false);

  const handleProjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    const region = CHAD_REGIONS.find((r) => r.name === province) || CHAD_REGIONS[0];
    await onCreateProject({
      name: name.trim(),
      province,
      city: city.trim() || region.capital,
      lat: region.lat,
      lng: region.lng,
      areaHa: Number(areaHa),
      species: species.trim(),
      seedlingCount: Number(seedlingCount),
      survivalRatePct: 86,
      plantedDate: new Date().toISOString().slice(0, 10),
      partnerOrg: partnerOrg.trim(),
      responsibleName: responsibleName.trim(),
      status: 'en_cours',
      notes: notes.trim(),
    });
    setName('');
    setNotes('');
    setProjFeedback(
      isOnline && user
        ? 'Projet enregistré dans le référentiel cloud.'
        : 'Projet mis en file d’attente locale hors ligne (synchronisation automatique dès reconnexion).'
    );
  };

  if (section === 'projects' || section === 'tracking') {
    return (
      <div className="space-y-6">
        {/* Offline status & sync banner */}
        <div className="p-3.5 rounded-lg border border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#131F1C] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            {isOnline ? (
              <CheckCircle2 className="w-4 h-4 text-[#247A58]" />
            ) : (
              <WifiOff className="w-4 h-4 text-[#F49A38]" />
            )}
            <span>
              {isOnline
                ? 'Connectivité réseau disponible · Mode terrain compatible hors ligne activé.'
                : 'Mode hors ligne actif · Les saisies de terrain sont stockées localement.'}
            </span>
          </div>
          {offlineQueueCount > 0 && (
            <button
              type="button"
              onClick={onSyncOfflineQueue}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#247A58] text-white font-medium hover:bg-[#123D32]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Synchroniser ({offlineQueueCount} en attente)
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Form / Field Visual */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-lg overflow-hidden border border-[#DCE4DF] dark:border-[#243834] h-44 relative">
              <img
                src="/src/assets/images/sahel_urban_greening_1796732474286.jpg"
                alt="Plantation scolaire d'adaptation climatique à N'Djamena"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#111C1A]/85 via-transparent to-transparent flex items-end p-3 text-white text-xs">
                Protocole terrain : cuvettes de rétention, protection mécanique et suivi de survie à 6/12/24 mois.
              </div>
            </div>

            <form
              onSubmit={handleProjectSubmit}
              className="p-5 rounded-lg border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] space-y-3 text-xs"
            >
              <h3 className="text-sm font-semibold flex items-center gap-2">
                <Trees className="w-4 h-4 text-[#247A58]" />
                Enregistrer un projet de plantation / visite terrain
              </h3>
              <div>
                <label className="block font-medium mb-1">Nom du site / projet</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ex. Cour scolaire Lycée de Chagoua"
                  className="w-full px-3 py-2 rounded-md border border-[#DCE4DF] dark:border-[#2A403B] bg-[#F6F8F7] dark:bg-[#0E1715]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium mb-1">Province</label>
                  <select
                    value={province}
                    onChange={(e) => {
                      setProvince(e.target.value);
                      const found = regions.find((r) => r.name === e.target.value);
                      if (found) setCity(found.capital);
                    }}
                    className="w-full px-2.5 py-2 rounded-md border border-[#DCE4DF] dark:border-[#2A403B] bg-[#F5F7F5] dark:bg-[#111C1A]"
                  >
                    {regions.map((r) => (
                      <option key={r.id} value={r.name}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">Ville / Commune</label>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-md border border-[#DCE4DF] dark:border-[#2A403B] bg-[#F5F7F5] dark:bg-[#111C1A]"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium mb-1">Superficie (ha)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={areaHa}
                    onChange={(e) => setAreaHa(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-md border border-[#DCE4DF] dark:border-[#2A403B] bg-[#F5F7F5] dark:bg-[#111C1A]"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Quantité de plants</label>
                  <input
                    type="number"
                    min="1"
                    value={seedlingCount}
                    onChange={(e) => setSeedlingCount(Number(e.target.value))}
                    className="w-full px-2.5 py-2 rounded-md border border-[#DCE4DF] dark:border-[#2A403B] bg-[#F5F7F5] dark:bg-[#111C1A]"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Espèces plantées</label>
                <input
                  type="text"
                  required
                  value={species}
                  onChange={(e) => setSpecies(e.target.value)}
                  className="w-full px-3 py-2 rounded-md border border-[#DCE4DF] dark:border-[#2A403B] bg-[#F5F7F5] dark:bg-[#111C1A]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-medium mb-1">Partenaire</label>
                  <input
                    type="text"
                    value={partnerOrg}
                    onChange={(e) => setPartnerOrg(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-md border border-[#DCE4DF] dark:border-[#2A403B] bg-[#F5F7F5] dark:bg-[#111C1A]"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">Responsable</label>
                  <input
                    type="text"
                    value={responsibleName}
                    onChange={(e) => setResponsibleName(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-md border border-[#DCE4DF] dark:border-[#2A403B] bg-[#F5F7F5] dark:bg-[#111C1A]"
                  />
                </div>
              </div>
              <div>
                <label className="block font-medium mb-1">Observations terrain</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Disponibilité d'eau, état du sol, clôture..."
                  className="w-full px-3 py-2 rounded-md border border-[#DCE4DF] dark:border-[#2A403B] bg-[#F5F7F5] dark:bg-[#111C1A]"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 px-4 rounded-md bg-[#123D32] text-white font-medium hover:bg-[#247A58]"
              >
                Enregistrer le projet
              </button>
              {projFeedback && <div className="text-[11px] text-[#247A58]">{projFeedback}</div>}
            </form>
          </div>

          {/* Projects & Survival Registry */}
          <div className="lg:col-span-7 p-5 rounded-lg border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold">
                  Registre des interventions &amp; suivi de survie ({projects.length})
                </h3>
                <p className="text-xs text-[#546B64] dark:text-[#9BB2AA]">
                  Comparaison avant/après intervention et taux de survie vérifiés
                </p>
              </div>
            </div>

            {projects.length === 0 ? (
              <div className="p-8 text-center rounded-md border border-dashed border-[#DCE4DF] dark:border-[#2A403B] text-xs text-[#546B64] dark:text-[#9BB2AA]">
                Aucun projet enregistré pour ce compte. Utilisez le formulaire ci-contre pour créer la première fiche de plantation.
              </div>
            ) : (
              <div className="space-y-3">
                {projects.map((p) => (
                  <div
                    key={p.id}
                    className="p-3.5 rounded-md border border-[#DCE4DF] dark:border-[#243834] bg-[#F5F7F5]/60 dark:bg-[#111C1A]/60 space-y-2 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-semibold text-sm">{p.name}</span>
                        <span className="text-[#546B64] dark:text-[#9BB2AA] ml-2">
                          {p.city} ({p.province})
                        </span>
                      </div>
                      <div className="font-mono text-[11px]">
                        {p.offlinePending ? (
                          <span className="inline-flex items-center gap-1 text-[#F49A38]">
                            <CloudOff className="w-3 h-3" /> En attente sync
                          </span>
                        ) : (
                          <span className="text-[#247A58]">{p.status}</span>
                        )}
                      </div>
                    </div>

                    <div className="text-[#546B64] dark:text-[#9BB2AA]">
                      {p.seedlingCount.toLocaleString('fr-FR')} plants · {p.areaHa} ha · {p.species} · Planté le {p.plantedDate}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex items-center gap-2 flex-1 min-w-[180px]">
                        <span className="text-[#546B64] dark:text-[#9BB2AA]">Taux survie :</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={p.survivalRatePct}
                          onChange={(e) =>
                            onUpdateProjectSurvival(p.id, Number(e.target.value), p.status)
                          }
                          className="flex-1 accent-[#247A58]"
                        />
                        <span className="font-mono font-semibold tabular-nums w-10 text-right">
                          {p.survivalRatePct}%
                        </span>
                      </div>
                      <select
                        value={p.status}
                        onChange={(e) =>
                          onUpdateProjectSurvival(
                            p.id,
                            p.survivalRatePct,
                            e.target.value as PlantationProjectItem['status']
                          )
                        }
                        className="px-2 py-1 rounded border border-[#DCE4DF] dark:border-[#2A403B] bg-white dark:bg-[#172623]"
                      >
                        <option value="planifie">Planifié</option>
                        <option value="en_cours">En cours</option>
                        <option value="suivi">En suivi</option>
                        <option value="termine">Terminé</option>
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (section === 'reports') {
    const region = regions.find((r) => r.id === reportZoneId) || regions[0];

    const handleDownloadPdf = () => {
      exportScientificPdfReport({
        title: `Diagnostic Climatique & Planification Végétale : ${region.name}`,
        subtitle: `Chef-lieu : ${region.capital} · Zone climatique : ${region.climateZone}`,
        period: `${seasonLabel} (Série interannuelle 2015 - 2026)`,
        zoneName: region.name,
        authorOrg: reportAuthor,
        sources: [
          'ECMWF/ERA5_LAND/DAILY_AGGR (Température air 2 m)',
          'MODIS/061/MOD11A2 & MOD13Q1',
          'LANDSAT/LC08 & LC09 C2L2 (ST_B10)',
          'COPERNICUS/S2_SR_HARMONIZED',
          'ESA/WorldCover/v200',
          isLiveGee
            ? 'Google Earth Engine (Flux satellitaire en direct)'
            : 'Observatoire National TCHAD COOL',
        ],
        methodology:
          'Température de l’air sous abri extraite de la réanalyse ERA5-Land (2 m). Température radiative de surface dérivée de MODIS MOD11A2 (jour/nuit) et Landsat ST_B10 (100 m natif, rééchantillonné à 30 m) avec masquage QA_PIXEL. Indices de végétation NDVI/EVI/NDMI calculés sur Sentinel-2 et MODIS MOD13Q1.',
        statistics: [
          { label: 'Superficie provinciale de référence', value: `${region.areaKm2.toLocaleString('fr-FR')} km²` },
          { label: 'Population estimée', value: `${region.populationEst.toLocaleString('fr-FR')} hab.` },
          { label: 'Température de l’air à 2 m (ERA5-Land)', value: `${region.airTemp2mMeanC.toFixed(1)} °C` },
          { label: 'LST jour moyenne (MODIS)', value: `${region.lstMeanDryC.toFixed(1)} °C` },
          { label: 'LST nuit moyenne (MODIS)', value: `${region.lstMeanWetC.toFixed(1)} °C` },
          { label: 'NDVI moyen / Couverture arborée', value: `${region.ndviMean.toFixed(3)} / ${region.treeCoverPct.toFixed(1)} %` },
          { label: 'Tendance thermique décennale', value: `+${region.thermalTrendPerDecadeC.toFixed(2)} °C / décennie` },
        ],
        interpretation:
          `Les zones urbaines denses de ${region.capital} présentent un couvert arboré observé de ${region.treeCoverPct.toFixed(1)} % et un NDVI moyen de ${region.ndviMean.toFixed(3)}, accentuant les écarts thermiques de surface diurnes (${region.lstMeanDryC.toFixed(1)} °C) par rapport à l’air ambiant (${region.airTemp2mMeanC.toFixed(1)} °C). Les corridors riverains et enceintes scolaires/sanitaires constituent les leviers d’adaptation les plus accessibles.`,
        limitations:
          'La température de surface radiative (LST MODIS/Landsat) mesure la température de peau des surfaces exposées et se distingue de la température atmosphérique à 2 m (ERA5-Land). Toute emprise détectée comme sol nu par télédétection exige une validation foncière sur le terrain avant plantation.',
        recommendations: [
          'Prioriser la plantation d’ombrage dans les établissements scolaires et sanitaires à fort déficit NDVI.',
          'Sécuriser les points d’arrosage et protections mécaniques durant les 24 premiers mois.',
          'Poursuivre le suivi périodique via les collections Google Earth Engine et les relevés de survie terrain.',
        ],
        orientation: reportOrientation,
        mapCanvasDataUrl: getMapSnapshot(),
      });
    };

    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 p-5 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] space-y-4 text-xs">
            <h3 className="text-base font-semibold flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#247A58]" />
              Générateur de rapports scientifiques &amp; planches cartographiques PDF
            </h3>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-medium mb-1">Zone géographique</label>
                <select
                  value={reportZoneId}
                  onChange={(e) => setReportZoneId(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-[#DCE4DF] dark:border-[#2A403B] bg-[#F5F7F5] dark:bg-[#111C1A]"
                >
                  {regions.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">Mise en page A4</label>
                <select
                  value={reportOrientation}
                  onChange={(e) => setReportOrientation(e.target.value as 'portrait' | 'landscape')}
                  className="w-full px-3 py-2 rounded-md border border-[#DCE4DF] dark:border-[#2A403B] bg-[#F5F7F5] dark:bg-[#111C1A]"
                >
                  <option value="portrait">A4 Portrait (Rapport)</option>
                  <option value="landscape">A4 Paysage (Planche carte)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-medium mb-1">Organisme / Auteur</label>
              <input
                type="text"
                value={reportAuthor}
                onChange={(e) => setReportAuthor(e.target.value)}
                className="w-full px-3 py-2 rounded-md border border-[#DCE4DF] dark:border-[#2A403B] bg-[#F5F7F5] dark:bg-[#111C1A]"
              />
            </div>

            <button
              type="button"
              onClick={handleDownloadPdf}
              className="w-full py-2.5 px-4 rounded-md bg-[#123D32] text-white font-medium hover:bg-[#247A58] inline-flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" />
              Générer &amp; télécharger le rapport PDF ({reportOrientation})
            </button>
          </div>

          <div className="lg:col-span-6 p-5 rounded-lg border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] space-y-4 text-xs">
            <h3 className="text-base font-semibold">Exports tabulaires (CSV &amp; Excel)</h3>
            <p className="text-[#546B64] dark:text-[#9BB2AA]">
              Exportez les séries provinciales et les sites prioritaires avec métadonnées scientifiques et coordonnées WGS 84.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() =>
                  exportCsvUtf8(
                    'tchad_cool_sites_prioritaires.csv',
                    ['Site', 'Ville', 'Lat', 'Lng', 'Surface_ha', 'Air_2m_C', 'LST_jour_C', 'NDVI', 'Pop_km2'],
                    stations.map((s) => [
                      s.name,
                      s.city,
                      s.lat,
                      s.lng,
                      s.availableAreaHa,
                      s.airTemp2mC ?? s.lstCelsius,
                      s.lstCelsius,
                      s.ndvi,
                      s.popDensityKm2,
                    ])
                  )
                }
                className="p-3 rounded-lg border border-[#DCE4DF] dark:border-[#2A403B] hover:bg-[#F5F7F5] dark:hover:bg-[#1E312D] text-left"
              >
                <div className="font-semibold">Sites prioritaires (CSV UTF-8)</div>
                <div className="text-[11px] text-[#546B64] dark:text-[#9BB2AA] mt-0.5">
                  Compatible Excel &amp; QGIS
                </div>
              </button>

              <button
                type="button"
                onClick={() =>
                  exportExcelSpreadsheetXml(
                    'tchad_cool_provinces_climat.xls',
                    'Provinces_Tchad',
                    ['Province', 'Chef_lieu', 'Zone', 'Air_2m_C', 'LST_jour_C', 'LST_nuit_C', 'NDVI', 'Arbore_pct'],
                    regions.map((r) => [
                      r.name,
                      r.capital,
                      r.climateZone,
                      r.airTemp2mMeanC,
                      r.lstMeanDryC,
                      r.lstMeanWetC,
                      r.ndviMean,
                      r.treeCoverPct,
                    ])
                  )
                }
                className="p-3 rounded-md border border-[#DCE4DF] dark:border-[#2A403B] hover:bg-[#F5F7F5] dark:hover:bg-[#1E312D] text-left"
              >
                <div className="font-semibold">Synthèse provinciale (Excel)</div>
                <div className="text-[11px] text-[#546B64] dark:text-[#9BB2AA] mt-0.5">
                  Tableur formaté .xls
                </div>
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (section === 'catalog') {
    const parseJsonSafely = async (resp: Response) => {
      const rawText = await resp.text();
      try {
        return JSON.parse(rawText);
      } catch {
        throw new Error(
          rawText.trim().startsWith('<')
            ? `Réponse HTML du serveur/proxy (HTTP ${resp.status}).`
            : `Réponse invalide (HTTP ${resp.status}).`
        );
      }
    };

    const handleProbe = async (collectionId: string) => {
      setProbeResult('Test de disponibilité en cours...');
      try {
        const resp = await fetch('/api/gee/probe-collection', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ collectionId }),
        });
        const data = await parseJsonSafely(resp);
        setProbeResult(`${data.collectionId || collectionId} : ${data.message || data.error}`);
        if (data.collectionId) {
          setVerifiedMap((prev) => ({
            ...prev,
            [data.collectionId]: {
              verifiedLive: Boolean(data.verifiedLive),
              updateTime: data.updateTime,
              message: data.message,
            },
          }));
        }
      } catch (err) {
        setProbeResult(err instanceof Error ? err.message : 'Erreur lors de la vérification.');
      }
    };

    const handleVerifyAll = async () => {
      setVerifyingAll(true);
      setProbeResult('Vérification en direct des 11 collections sur Google Earth Engine...');
      try {
        const resp = await fetch('/api/gee/verify-all-collections', { method: 'POST' });
        const data = await parseJsonSafely(resp);
        const nextMap: Record<string, { verifiedLive: boolean; updateTime?: string; message: string }> = {};
        (data.results || []).forEach((r: { collectionId: string; verifiedLive: boolean; updateTime?: string; message: string }) => {
          nextMap[r.collectionId] = {
            verifiedLive: r.verifiedLive,
            updateTime: r.updateTime,
            message: r.message,
          };
        });
        setVerifiedMap(nextMap);
        setProbeResult(
          `${data.verifiedCount || 0} / ${collections.length} collections officielles vérifiées en direct sur Google Earth Engine.`
        );
      } catch (err) {
        setProbeResult(err instanceof Error ? err.message : 'Échec de vérification des collections.');
      } finally {
        setVerifyingAll(false);
      }
    };

    return (
      <div className="space-y-6">
        <div className="p-4 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <h3 className="text-base font-semibold">
              Catalogue des {collections.length} collections Google Earth Engine intégrées
            </h3>
            <p className="text-[#546B64] dark:text-[#9BB2AA]">
              Bandes spectrales, facteurs d’échelle physiques et protocoles de contrôle qualité (QA) documentés
            </p>
            {probeResult && <div className="font-mono text-[11px] text-[#247A58] mt-1">{probeResult}</div>}
          </div>
          <button
            type="button"
            onClick={handleVerifyAll}
            disabled={verifyingAll}
            className="px-3.5 py-2 rounded-md bg-[#123D32] text-white font-medium hover:bg-[#247A58] whitespace-nowrap"
          >
            {verifyingAll ? 'Vérification en cours...' : 'Vérifier les 11 collections en direct sur GEE'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {collections.map((c) => {
            const vInfo = verifiedMap[c.id];
            return (
              <div
                key={c.id}
                className="p-4 rounded-lg border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-[11px] text-[#247A58] dark:text-[#83B98A]">
                      {c.id}
                    </div>
                    <h4 className="text-sm font-semibold mt-0.5">{c.name}</h4>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleProbe(c.id)}
                    className="px-2.5 py-1 text-[11px] font-medium rounded border border-[#DCE4DF] dark:border-[#2A403B] hover:bg-[#F5F7F5] dark:hover:bg-[#1E312D] whitespace-nowrap"
                  >
                    Vérifier GEE
                  </button>
                </div>
                {vInfo && (
                  <div className={`text-[11px] font-mono ${vInfo.verifiedLive ? 'text-[#247A58]' : 'text-[#D9534F]'}`}>
                    {vInfo.message}
                  </div>
                )}
                <div className="text-[#546B64] dark:text-[#9BB2AA]">
                  {c.producer} · {c.nativeResolution} · {c.coveragePeriod} · {c.unit}
                </div>
                <div className="font-mono text-[11px] bg-[#F5F7F5] dark:bg-[#111C1A] p-2 rounded">
                  Bandes : {c.primaryBands.join(', ')} · Scale : {c.scaleFactor} · Offset : {c.offsetValue}
                </div>
                <p className="text-[11px] text-[#546B64] dark:text-[#A9BEB7] leading-relaxed">
                  {c.scientificNote}
                </p>
              </div>
            );
          })}
        </div>

        {/* Traceable Analysis History */}
        <div className="p-5 rounded-lg border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] space-y-3">
          <h3 className="text-sm font-semibold">Historique traçable des traitements exécutés</h3>
          {analysisRuns.length === 0 ? (
            <p className="text-xs text-[#546B64] dark:text-[#9BB2AA]">
              Aucun traitement enregistré dans cette session. Lancez un calcul LST ou spectral pour journaliser une exécution.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F5F7F5] dark:bg-[#111C1A] text-[#546B64] dark:text-[#9BB2AA]">
                  <tr>
                    <th className="py-2 px-3">Date</th>
                    <th className="py-2 px-3">Module</th>
                    <th className="py-2 px-3">Zone</th>
                    <th className="py-2 px-3">Collection</th>
                    <th className="py-2 px-3">Résultat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE4DF] dark:divide-[#243834]">
                  {analysisRuns.map((run) => (
                    <tr key={run.id}>
                      <td className="py-2 px-3 font-mono">{run.createdAtLabel}</td>
                      <td className="py-2 px-3 font-medium">{run.moduleType}</td>
                      <td className="py-2 px-3">{run.areaName}</td>
                      <td className="py-2 px-3 font-mono text-[11px]">{run.collectionId}</td>
                      <td className="py-2 px-3">{run.resultSummary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (section === 'users') {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 p-5 rounded-lg border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] space-y-4 text-xs">
            <h3 className="text-base font-semibold flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#247A58]" />
              Session &amp; Gouvernance d’accès (RBAC)
            </h3>
            {user ? (
              <div className="space-y-2.5">
                <div className="p-3 rounded bg-[#F5F7F5] dark:bg-[#111C1A] space-y-1">
                  <div className="font-semibold text-sm">{profile?.displayName || user.displayName}</div>
                  <div className="text-[#546B64] dark:text-[#9BB2AA]">
                    Rôle actif :{' '}
                    <span className="font-semibold text-[#123D32] dark:text-[#83B98A]">
                      {profile ? ROLE_LABELS[profile.role] : 'Analyste SIG'}
                    </span>
                  </div>
                  <div className="text-[#546B64] dark:text-[#9BB2AA]">
                    Privilèges admin : {isAdmin ? 'Activés' : 'Standard'} · Email vérifié :{' '}
                    {user.emailVerified ? 'Oui' : 'Non'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={signOutUser}
                  className="px-4 py-2 rounded-md border border-[#D9534F]/50 text-[#D9534F] hover:bg-[#D9534F]/10 font-medium"
                >
                  Se déconnecter
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-[#546B64] dark:text-[#9BB2AA]">
                  Connectez-vous avec votre compte institutionnel pour enregistrer vos zones d’étude, projets de plantation et journaux d’analyse dans le cloud sécurisé.
                </p>
                <button
                  type="button"
                  onClick={signInWithGoogle}
                  className="px-4 py-2 rounded-md bg-[#123D32] text-white font-medium hover:bg-[#247A58]"
                >
                  Connexion Google sécurisée
                </button>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 p-5 rounded-lg border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] space-y-3 text-xs">
            <h3 className="text-base font-semibold">Matrice des 8 rôles institutionnels</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {(Object.entries(ROLE_LABELS) as [UserRole, string][]).map(([key, label]) => (
                <div
                  key={key}
                  className="p-3 rounded-md border border-[#DCE4DF] dark:border-[#243834] bg-[#F5F7F5]/60 dark:bg-[#111C1A]/60"
                >
                  <div className="font-semibold">{label}</div>
                  <div className="text-[11px] text-[#546B64] dark:text-[#9BB2AA] mt-0.5 font-mono">
                    {key}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // section === 'admin'
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 p-5 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold flex items-center gap-2">
              <Database className="w-4 h-4 text-[#247A58]" />
              Connectivité Google Earth Engine
            </h3>
            <button
              type="button"
              onClick={onRefreshGeeStatus}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCE4DF] dark:border-[#2A403B] hover:bg-[#F5F7F5] dark:hover:bg-[#1E312D]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Tester la connexion GEE
            </button>
          </div>

          <div className="p-3.5 rounded-lg bg-[#F5F7F5] dark:bg-[#111C1A] border border-[#DCE4DF] dark:border-[#243834] space-y-2">
            <div>
              <strong>Moteur satellitaire :</strong>{' '}
              <span className="font-medium text-[#123D32] dark:text-[#83B98A]">
                Observatoire National TCHAD COOL (REST v1)
              </span>
            </div>
            <div>
              <strong>Catalogue officiel GEE :</strong>{' '}
              <span className={geeStatus?.catalogAccessible ? 'text-[#247A58] font-semibold' : 'text-[#D9534F]'}>
                {geeStatus?.catalogAccessible ? 'Accessible en direct' : 'Inaccessible'}
              </span>
            </div>
            <div>
              <strong>Calculs satellitaires &amp; tuiles :</strong>{' '}
              <span className={geeStatus?.computationsAllowed ? 'text-[#247A58] font-semibold' : 'text-[#F49A38] font-semibold'}>
                {geeStatus?.computationsAllowed ? 'Opérationnels en direct' : 'En attente'}
              </span>
            </div>
            <div>
              <strong>Diagnostic détaillé :</strong> {geeStatus?.message}
            </div>
          </div>

          <div className="space-y-1.5 text-[#546B64] dark:text-[#A9BEB7]">
            <div className="font-semibold text-[#111C1A] dark:text-[#F5F7F5]">
              Architecture de sécurité &amp; traitement serveur
            </div>
            <p>1. L’authentification Earth Engine et la signature des requêtes s’exécutent exclusivement côté serveur.</p>
            <p>2. Aucune clé privée ni aucun identifiant d’infrastructure n’est transmis au navigateur.</p>
            <p>3. Les tuiles cartographiques et statistiques zonales sont mises en cache pour optimiser les quotas.</p>
          </div>
        </div>

        <div className="lg:col-span-5 p-5 rounded-lg border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] space-y-4 text-xs">
          <h3 className="text-base font-semibold">Préférences d’interface &amp; multilinguisme</h3>
          <div className="space-y-3">
            <div className="flex items-center justify-between p-3 rounded-md border border-[#DCE4DF] dark:border-[#243834]">
              <div>
                <div className="font-medium">Thème visuel</div>
                <div className="text-[11px] text-[#546B64] dark:text-[#9BB2AA]">
                  Mode institutionnel clair ou mode géospatial sombre
                </div>
              </div>
              <button
                type="button"
                onClick={toggleTheme}
                className="px-3 py-1.5 rounded-md bg-[#123D32] text-white font-medium"
              >
                {theme === 'light' ? 'Passer en Dark Mode' : 'Passer en Light Mode'}
              </button>
            </div>

            <div className="p-3 rounded-md border border-[#DCE4DF] dark:border-[#243834] space-y-2">
              <div className="font-medium">Langue de l’interface (Architecture i18n)</div>
              <div className="flex gap-2">
                {(
                  [
                    ['fr', 'Français'],
                    ['en', 'English'],
                    ['ar', 'العربية'],
                  ] as [LocaleCode, string][]
                ).map(([code, label]) => (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setLocale(code)}
                    className={`px-3 py-1.5 rounded-md border font-medium ${
                      locale === code
                        ? 'bg-[#123D32] text-white border-[#123D32]'
                        : 'border-[#DCE4DF] dark:border-[#2A403B]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
