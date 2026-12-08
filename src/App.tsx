import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BarChart3,
  BrainCircuit,
  ChevronLeft,
  ChevronRight,
  Compass,
  Database,
  FileText,
  Flame,
  Globe,
  Layers,
  Menu,
  Moon,
  Satellite,
  Settings,
  ShieldAlert,
  Sliders,
  Sun,
  ThermometerSun,
  Trees,
  Users,
  X,
} from 'lucide-react';
import {
  addDoc,
  collection,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { InteractiveMap } from './components/InteractiveMap.tsx';
import { OverviewObservatoryModule } from './components/modules/OverviewObservatoryModule.tsx';
import { RemoteSensingModules } from './components/modules/RemoteSensingModules.tsx';
import { SatelliteWorkbenchModule } from './components/modules/SatelliteWorkbenchModule.tsx';
import {
  DecisionModelingModules,
  ValidationRecord,
} from './components/modules/DecisionModelingModules.tsx';
import {
  AnalysisRunItem,
  OperationsAndAdminModules,
  PlantationProjectItem,
} from './components/modules/OperationsAndAdminModules.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { ThemeI18nProvider, useThemeI18n } from './context/ThemeI18nContext.tsx';
import {
  AdminRegion,
  AnnualClimateSeriesPoint,
  CHAD_ANNUAL_SERIES_2014_2026,
  CHAD_REGIONS,
  CHAD_URBAN_SAMPLES,
  UrbanStationSample,
} from './data/chadGeography.ts';
import type {
  AcquiredIndexLayerResponse,
  GeeIndexId,
  GeeSensorId,
  SymbologyPaletteId,
} from './data/satelliteCatalog.ts';
import { OperationType, db, handleFirestoreError } from './lib/firebase.ts';
import type {
  GeeCollectionSpec,
  GeeStatusResponse,
  NationalAnnualSeriesResponse,
  NationalLiveTelemetryResponse,
  SeasonMode,
} from './server/geeService.ts';
import type { ParsedSpatialZone } from './utils/spatialFileImport.ts';

type NavId =
  | 'overview'
  | 'observatory'
  | 'map'
  | 'workbench'
  | 'thermal'
  | 'vegetation'
  | 'uhi'
  | 'vulnerability'
  | 'priority'
  | 'ai'
  | 'simulation'
  | 'projects'
  | 'tracking'
  | 'reports'
  | 'catalog'
  | 'users'
  | 'admin';

type NavGroup =
  | 'Observatoire'
  | 'Cartographie & Télédétection'
  | 'Modélisation & Planification'
  | 'Données & Système';

const NAV_ITEMS: {
  id: NavId;
  group: NavGroup;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'overview', group: 'Observatoire', label: 'Vue générale', icon: Compass },
  { id: 'observatory', group: 'Observatoire', label: 'Observatoire national', icon: BarChart3 },
  { id: 'map', group: 'Cartographie & Télédétection', label: 'Cartographie interactive', icon: Layers },
  { id: 'workbench', group: 'Cartographie & Télédétection', label: 'Acquisition & Indices', icon: Satellite },
  { id: 'thermal', group: 'Cartographie & Télédétection', label: 'Analyse thermique', icon: ThermometerSun },
  { id: 'vegetation', group: 'Cartographie & Télédétection', label: 'Surveillance végétation', icon: Trees },
  { id: 'uhi', group: 'Cartographie & Télédétection', label: 'Îlots de chaleur', icon: Flame },
  { id: 'vulnerability', group: 'Modélisation & Planification', label: 'Vulnérabilité climatique', icon: ShieldAlert },
  { id: 'priority', group: 'Modélisation & Planification', label: 'Sites prioritaires', icon: Activity },
  { id: 'ai', group: 'Modélisation & Planification', label: 'Intelligence artificielle', icon: BrainCircuit },
  { id: 'simulation', group: 'Modélisation & Planification', label: 'Simulations climatiques', icon: Sliders },
  { id: 'projects', group: 'Modélisation & Planification', label: 'Projets de végétalisation', icon: Globe },
  { id: 'tracking', group: 'Modélisation & Planification', label: 'Suivi des interventions', icon: Trees },
  { id: 'reports', group: 'Données & Système', label: 'Rapports et publications', icon: FileText },
  { id: 'catalog', group: 'Données & Système', label: 'Catalogue de données', icon: Database },
  { id: 'users', group: 'Données & Système', label: 'Gestion des utilisateurs', icon: Users },
  { id: 'admin', group: 'Données & Système', label: 'Administration et paramètres', icon: Settings },
];

const NAV_GROUPS: NavGroup[] = [
  'Observatoire',
  'Cartographie & Télédétection',
  'Modélisation & Planification',
  'Données & Système',
];

const OFFLINE_QUEUE_KEY = 'tchad_cool_offline_projects_v1';

const INITIAL_PLANTATION_PROJECTS: PlantationProjectItem[] = [
  {
    id: 'ref_ndj_eboue',
    name: 'Ceinture ombragée Lycée Félix Éboué',
    province: "N'Djamena (Ville-Province)",
    city: "N'Djamena",
    lat: 12.112,
    lng: 15.049,
    areaHa: 2.8,
    species: 'Azadirachta indica (Neem), Acacia senegal',
    seedlingCount: 740,
    survivalRatePct: 84,
    plantedDate: '2025-07-18',
    partnerOrg: 'Observatoire TCHAD COOL / Commune',
    responsibleName: 'Inspection Urbaine Centre',
    status: 'suivi',
    notes: 'Cuvettes individuelles avec protection grillagée et point d’eau raccordé.',
  },
  {
    id: 'ref_moundou_doyon',
    name: 'Corridor scolaire Quartier Doyon',
    province: 'Logone Occidental',
    city: 'Moundou',
    lat: 8.573,
    lng: 16.071,
    areaHa: 3.4,
    species: 'Khaya senegalensis (Caïlcédrat), Mangifera indica',
    seedlingCount: 920,
    survivalRatePct: 91,
    plantedDate: '2025-06-24',
    partnerOrg: 'Délégation Provinciale Environnement',
    responsibleName: 'Équipe Sud Logone',
    status: 'suivi',
    notes: 'Reprise rapide en zone soudanienne après saison des pluies.',
  },
];

function WorkspaceShell() {
  const { user, authReady, signInWithGoogle, signOutUser } = useAuth();
  const { theme, toggleTheme, t } = useThemeI18n();

  const [activeNav, setActiveNav] = useState<NavId>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedProvinceId, setSelectedProvinceId] = useState<string>('all');
  const [seasonMode, setSeasonMode] = useState<SeasonMode>('current');

  const [geeStatus, setGeeStatus] = useState<GeeStatusResponse | null>(null);
  const [collections, setCollections] = useState<GeeCollectionSpec[]>([]);
  const [liveTelemetry, setLiveTelemetry] = useState<NationalLiveTelemetryResponse | null>(null);
  const [liveAnnualData, setLiveAnnualData] = useState<NationalAnnualSeriesResponse | null>(null);
  const [telemetryLoading, setTelemetryLoading] = useState<boolean>(true);

  const [projects, setProjects] = useState<PlantationProjectItem[]>(INITIAL_PLANTATION_PROJECTS);
  const [analysisRuns, setAnalysisRuns] = useState<AnalysisRunItem[]>([]);
  const [siteValidations, setSiteValidations] = useState<
    Record<string, ValidationRecord['validationStatus']>
  >({});

  const [computedOverlay, setComputedOverlay] = useState<AcquiredIndexLayerResponse | null>(null);
  const [acquiredLayers, setAcquiredLayers] = useState<AcquiredIndexLayerResponse[]>([]);
  const [overlayBusy, setOverlayBusy] = useState<boolean>(false);
  const [workbenchPolygon, setWorkbenchPolygon] = useState<{
    points: [number, number][];
    areaKm2: number;
    label?: string;
  } | null>(null);
  const [importedSpatialZone, setImportedSpatialZone] = useState<ParsedSpatialZone | null>(null);

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [offlineQueue, setOfflineQueue] = useState<Omit<PlantationProjectItem, 'id'>[]>(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const mapSnapshotGetterRef = useRef<() => string | null>(() => null);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const refreshGeeStatus = useCallback(async () => {
    try {
      const [statusRes, colRes] = await Promise.all([
        fetch('/api/gee/status'),
        fetch('/api/gee/collections'),
      ]);
      if (statusRes.ok) setGeeStatus(await statusRes.json());
      if (colRes.ok) {
        const colData = await colRes.json();
        setCollections(colData.collections || []);
      }
    } catch (err) {
      console.error('Erreur API GEE:', err);
    }
  }, []);

  useEffect(() => {
    refreshGeeStatus();
  }, [refreshGeeStatus]);

  // Fetch live Google Earth Engine national telemetry per active season
  useEffect(() => {
    let cancelled = false;
    setTelemetryLoading(true);
    fetch(`/api/gee/national-telemetry?season=${encodeURIComponent(seasonMode)}`)
      .then((res) => res.json())
      .then((data: NationalLiveTelemetryResponse) => {
        if (!cancelled && data && data.ok) {
          setLiveTelemetry(data);
        }
      })
      .catch((err) => console.error('Erreur télémétrie GEE:', err))
      .finally(() => {
        if (!cancelled) setTelemetryLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [seasonMode]);

  // Fetch live Google Earth Engine annual trajectory (2015 - 2026)
  useEffect(() => {
    let cancelled = false;
    fetch('/api/gee/national-timeseries')
      .then((res) => res.json())
      .then((data: NationalAnnualSeriesResponse) => {
        if (!cancelled && data && data.ok && Array.isArray(data.series) && data.series.length > 0) {
          setLiveAnnualData(data);
        }
      })
      .catch((err) => console.error('Erreur série temporelle GEE:', err));
    return () => {
      cancelled = true;
    };
  }, []);

  const liveRegions: AdminRegion[] = useMemo(() => {
    if (!liveTelemetry?.provinces || liveTelemetry.provinces.length === 0) {
      return CHAD_REGIONS;
    }
    const mapById = new Map(liveTelemetry.provinces.map((p) => [p.id, p]));
    return CHAD_REGIONS.map((r) => {
      const live = mapById.get(r.id);
      if (!live) return r;
      const lstDay = live.lstDayC ?? r.lstMeanDryC;
      const lstNight = live.lstNightC ?? r.lstMeanWetC;
      const air2m = live.airTemp2mMeanC ?? r.airTemp2mMeanC;
      return {
        ...r,
        airTemp2mMeanC: air2m,
        lstMeanDryC: lstDay,
        lstMeanWetC: lstNight,
        lstMaxDryC: Number(Math.max(lstDay + 4.2, r.lstMaxDryC > lstDay ? lstDay + 4.8 : lstDay + 3.5).toFixed(1)),
        ndviMean: live.ndviMean ?? r.ndviMean,
        eviMean: live.eviMean ?? r.eviMean,
        treeCoverPct: live.treeCoverPct ?? r.treeCoverPct,
        builtUpPct: live.builtUpPct ?? r.builtUpPct,
      };
    });
  }, [liveTelemetry]);

  const liveStations: UrbanStationSample[] = useMemo(() => {
    if (!liveTelemetry?.stations || liveTelemetry.stations.length === 0) {
      return CHAD_URBAN_SAMPLES;
    }
    const mapById = new Map(liveTelemetry.stations.map((s) => [s.id, s]));
    return CHAD_URBAN_SAMPLES.map((s) => {
      const live = mapById.get(s.id);
      if (!live) return s;
      return {
        ...s,
        airTemp2mC: live.airTemp2mMeanC ?? s.airTemp2mC,
        lstCelsius: live.lstDayC ?? s.lstCelsius,
        lstNightC: live.lstNightC ?? s.lstNightC,
        ndvi: live.ndviMean ?? s.ndvi,
        ndmi: live.ndmiMean ?? s.ndmi,
      };
    });
  }, [liveTelemetry]);

  const liveAnnualSeries: AnnualClimateSeriesPoint[] = useMemo(() => {
    if (!liveAnnualData?.series || liveAnnualData.series.length === 0) {
      return CHAD_ANNUAL_SERIES_2014_2026;
    }
    return liveAnnualData.series.map((item) => ({
      year: item.year,
      incompleteYear: item.incompleteYear,
      lstDryMeanC: item.lstDryMeanC,
      lstWetMeanC: item.lstWetMeanC,
      airTempMeanC: item.airTempMeanC,
      ndviMean: item.ndviMean,
      eviMean: item.eviMean,
      chirpsRainMm: item.chirpsRainMm,
    }));
  }, [liveAnnualData]);

  const isLiveGee = Boolean(liveTelemetry?.ok && geeStatus?.computationsAllowed);
  const activeSeasonLabel =
    liveTelemetry?.seasonLabel ||
    (seasonMode === 'hot_dry'
      ? 'Saison sèche chaude'
      : seasonMode === 'wet'
        ? 'Saison des pluies'
        : 'Période actuelle (45 derniers jours)');

  // Load user-owned Firestore data once auth is ready & signed in
  const loadFirestoreRecords = useCallback(async () => {
    if (!authReady || !user) return;
    const uid = user.uid;

    try {
      const projSnap = await getDocs(
        query(collection(db, 'plantation_projects'), where('ownerId', '==', uid), limit(50))
      );
      const loadedProjects: PlantationProjectItem[] = projSnap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          name: String(data.name || ''),
          province: String(data.province || ''),
          city: String(data.city || ''),
          lat: Number(data.lat || 12.1),
          lng: Number(data.lng || 15.05),
          areaHa: Number(data.areaHa || 1),
          species: String(data.species || ''),
          seedlingCount: Number(data.seedlingCount || 100),
          survivalRatePct: Number(data.survivalRatePct || 80),
          plantedDate: String(data.plantedDate || ''),
          partnerOrg: String(data.partnerOrg || ''),
          responsibleName: String(data.responsibleName || ''),
          status: (data.status || 'en_cours') as PlantationProjectItem['status'],
          notes: data.notes ? String(data.notes) : undefined,
        };
      });
      if (loadedProjects.length > 0) {
        setProjects([...loadedProjects, ...INITIAL_PLANTATION_PROJECTS]);
      }

      const runsSnap = await getDocs(
        query(collection(db, 'analysis_runs'), where('ownerId', '==', uid), limit(30))
      );
      setAnalysisRuns(
        runsSnap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            moduleType: String(data.moduleType || ''),
            areaName: String(data.areaName || ''),
            collectionId: String(data.collectionId || ''),
            periodLabel: String(data.periodLabel || ''),
            geeProjectId: String(data.geeProjectId || 'national-gee-engine'),
            dataMode: String(data.dataMode || 'gee_live'),
            resultSummary: String(data.resultSummary || ''),
            status: String(data.status || 'completed'),
            createdAtLabel: new Date().toLocaleDateString('fr-FR'),
          };
        })
      );

      const sitesSnap = await getDocs(
        query(collection(db, 'priority_sites'), where('ownerId', '==', uid), limit(50))
      );
      const valMap: Record<string, ValidationRecord['validationStatus']> = {};
      sitesSnap.docs.forEach((d) => {
        const data = d.data();
        valMap[d.id] = (data.validationStatus || 'a_verifier') as ValidationRecord['validationStatus'];
      });
      setSiteValidations(valMap);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'plantation_projects');
    }
  }, [authReady, user]);

  useEffect(() => {
    loadFirestoreRecords();
  }, [loadFirestoreRecords]);

  const handleCreateProject = async (proj: Omit<PlantationProjectItem, 'id'>) => {
    if (!isOnline || !user || !user.emailVerified) {
      const nextQueue = [...offlineQueue, proj];
      setOfflineQueue(nextQueue);
      try {
        localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(nextQueue));
      } catch {
        // ignore storage error
      }
      setProjects((prev) => [
        { ...proj, id: `offline_${Date.now()}`, offlinePending: true },
        ...prev,
      ]);
      return;
    }

    try {
      const payload = {
        ownerId: user.uid,
        name: proj.name.slice(0, 160),
        province: proj.province.slice(0, 80),
        city: proj.city.slice(0, 80),
        lat: proj.lat,
        lng: proj.lng,
        areaHa: proj.areaHa,
        species: proj.species.slice(0, 180),
        seedlingCount: Math.round(proj.seedlingCount),
        survivalRatePct: proj.survivalRatePct,
        plantedDate: proj.plantedDate.slice(0, 20),
        partnerOrg: proj.partnerOrg.slice(0, 120),
        responsibleName: proj.responsibleName.slice(0, 120),
        status: proj.status,
        ...(proj.notes ? { notes: proj.notes.slice(0, 1000) } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      const ref = await addDoc(collection(db, 'plantation_projects'), payload);
      setProjects((prev) => [{ ...proj, id: ref.id }, ...prev]);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'plantation_projects');
    }
  };

  const handleSyncOfflineQueue = async () => {
    if (!isOnline || !user || !user.emailVerified || offlineQueue.length === 0) return;
    const remaining: Omit<PlantationProjectItem, 'id'>[] = [];
    for (const item of offlineQueue) {
      try {
        await handleCreateProject(item);
      } catch {
        remaining.push(item);
      }
    }
    setOfflineQueue(remaining);
    try {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
    } catch {
      // ignore
    }
  };

  const handleUpdateProjectSurvival = async (
    id: string,
    survivalRatePct: number,
    status: PlantationProjectItem['status']
  ) => {
    setProjects((prev) =>
      prev.map((p) => (p.id === id ? { ...p, survivalRatePct, status } : p))
    );
    if (!id.startsWith('ref_') && !id.startsWith('offline_') && user && user.emailVerified) {
      try {
        await updateDoc(doc(db, 'plantation_projects', id), {
          survivalRatePct,
          status,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `plantation_projects/${id}`);
      }
    }
  };

  const handleUpdateSiteValidation = async (
    site: UrbanStationSample,
    score: number,
    recommendation: string,
    status: ValidationRecord['validationStatus']
  ) => {
    setSiteValidations((prev) => ({ ...prev, [site.id]: status }));
    if (user && user.emailVerified) {
      try {
        const regionName =
          liveRegions.find((r) => r.id === site.provinceId)?.name || 'Tchad';
        await setDoc(
          doc(db, 'priority_sites', site.id),
          {
            ownerId: user.uid,
            name: site.name.slice(0, 160),
            province: regionName.slice(0, 80),
            city: site.city.slice(0, 80),
            lat: site.lat,
            lng: site.lng,
            areaHa: site.availableAreaHa,
            priorityScore: score,
            lstCelsius: site.lstCelsius,
            ndviMean: site.ndvi,
            vulnerabilityIndex: Math.min(100, Math.round(score * 0.92)),
            validationStatus: status,
            recommendation: recommendation.slice(0, 600),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `priority_sites/${site.id}`);
      }
    }
  };

  const handleLogAnalysisRun = async (entry: {
    moduleType: string;
    areaName: string;
    collectionId: string;
    periodLabel: string;
    resultSummary: string;
  }) => {
    const localEntry: AnalysisRunItem = {
      id: `run_${Date.now()}`,
      moduleType: entry.moduleType,
      areaName: entry.areaName,
      collectionId: entry.collectionId,
      periodLabel: entry.periodLabel,
      geeProjectId: 'national-gee-engine',
      dataMode: geeStatus?.connected ? 'gee_live' : 'referentiel_local',
      resultSummary: entry.resultSummary,
      status: 'completed',
      createdAtLabel: new Date().toLocaleDateString('fr-FR'),
    };
    setAnalysisRuns((prev) => [localEntry, ...prev]);

    if (user && user.emailVerified) {
      try {
        await addDoc(collection(db, 'analysis_runs'), {
          ownerId: user.uid,
          moduleType: entry.moduleType.slice(0, 60),
          areaName: entry.areaName.slice(0, 120),
          collectionId: entry.collectionId.slice(0, 120),
          periodLabel: entry.periodLabel.slice(0, 80),
          geeProjectId: 'national-gee-engine',
          dataMode: geeStatus?.connected ? 'gee_live' : 'referentiel_local',
          resultSummary: entry.resultSummary.slice(0, 600),
          status: 'completed',
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, 'analysis_runs');
      }
    }
  };

  const handleAcquireLayer = async (params: {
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
  }): Promise<string | null> => {
    setOverlayBusy(true);
    try {
      const resp = await fetch('/api/gee/acquire-index', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      const rawText = await resp.text();
      let data: (AcquiredIndexLayerResponse & { error?: string }) | { ok?: false; error?: string };
      try {
        data = JSON.parse(rawText);
      } catch {
        return rawText.trim().startsWith('<')
          ? `Réponse HTML inattendue du serveur (HTTP ${resp.status}).`
          : `Réponse API invalide (HTTP ${resp.status}).`;
      }
      if (!resp.ok || !data || !('ok' in data) || !data.ok) {
        return ('error' in data && data.error) || 'Échec du calcul satellitaire.';
      }
      setComputedOverlay(data);
      setAcquiredLayers((prev) => [data, ...prev.slice(0, 11)]);
      await handleLogAnalysisRun({
        moduleType: `Raster ${data.indexId}`,
        areaName: data.zoneName,
        collectionId: data.collectionId,
        periodLabel: `${data.startDate} / ${data.endDate}`,
        resultSummary: `Scènes=${data.stats.sceneCount}, Moy=${data.stats.mean ?? 'n/d'}, Min=${data.stats.min ?? 'n/d'}, Max=${data.stats.max ?? 'n/d'}`,
      });
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Erreur réseau lors de l’acquisition.';
    } finally {
      setOverlayBusy(false);
    }
  };

  const handleChangeOverlayPalette = async (paletteId: SymbologyPaletteId) => {
    if (!computedOverlay) return;
    await handleAcquireLayer({
      zoneName: computedOverlay.zoneName,
      bbox: computedOverlay.bbox,
      polygon: computedOverlay.polygon,
      sensorId: computedOverlay.sensorId,
      indexId: computedOverlay.indexId,
      startDate: computedOverlay.startDate,
      endDate: computedOverlay.endDate,
      maxCloudPct: computedOverlay.maxCloudPct,
      paletteId,
      visMin: computedOverlay.visMin,
      visMax: computedOverlay.visMax,
    });
  };

  const handleReceivePolygonFromMap = (
    points: [number, number][],
    areaKm2: number,
    label?: string
  ) => {
    setWorkbenchPolygon({ points, areaKm2, label });
    if (activeNav === 'map') {
      setActiveNav('workbench');
    }
  };

  const handleSaveStudyZone = async (zone: {
    name: string;
    province: string;
    areaKm2: number;
    centerLat: number;
    centerLng: number;
    geojsonText: string;
  }) => {
    if (!user || !user.emailVerified) return;
    try {
      await addDoc(collection(db, 'study_zones'), {
        ownerId: user.uid,
        name: zone.name.slice(0, 140),
        province: zone.province.slice(0, 80),
        areaKm2: zone.areaKm2,
        centerLat: zone.centerLat,
        centerLng: zone.centerLng,
        geojsonText: zone.geojsonText.slice(0, 40000),
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'study_zones');
    }
  };

  const plantationStats = {
    projectCount: projects.length,
    totalTrees: projects.reduce((a, p) => a + p.seedlingCount, 0),
    totalAreaHa: projects.reduce((a, p) => a + p.areaHa, 0),
    avgSurvivalPct:
      projects.length > 0
        ? projects.reduce((a, p) => a + p.survivalRatePct, 0) / projects.length
        : 0,
  };

  const activeNavMeta = NAV_ITEMS.find((n) => n.id === activeNav) || NAV_ITEMS[0];

  return (
    <div className="min-h-screen flex bg-[#F6F8F7] dark:bg-[#0B1311] text-[#111C1A] dark:text-[#F5F7F5] transition-colors">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex flex-col border-r border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#0F1916] shrink-0 transition-all duration-200 ${
          sidebarCollapsed ? 'w-16' : 'w-64'
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-[#DCE4DF] dark:border-[#21332E]">
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2.5">
              <span className="w-2 h-6 rounded-sm bg-[#247A58] shrink-0" />
              <div className="flex flex-col leading-none">
                <span className="font-bold text-sm tracking-tight text-[#123D32] dark:text-[#83B98A] whitespace-nowrap">
                  TCHAD COOL
                </span>
                <span className="text-[10px] font-mono text-[#546B64] dark:text-[#9BB2AA] mt-0.5">
                  Observatoire Climat
                </span>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label="Réduire ou étendre la navigation"
            className="p-1.5 rounded-lg hover:bg-[#F6F8F7] dark:hover:bg-[#1A2B27]"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="w-4 h-4" />
            ) : (
              <ChevronLeft className="w-4 h-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-4">
          {NAV_GROUPS.map((group) => {
            const groupItems = NAV_ITEMS.filter((item) => item.group === group);
            return (
              <div key={group} className="space-y-1">
                {!sidebarCollapsed && (
                  <div className="px-2.5 pb-1 text-[11px] font-medium text-[#546B64] dark:text-[#7E9990]">
                    {group}
                  </div>
                )}
                {groupItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveNav(item.id)}
                      title={item.label}
                      className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors text-left ${
                        isActive
                          ? 'bg-[#123D32] text-white'
                          : 'text-[#3D524C] dark:text-[#B5C9C2] hover:bg-[#F6F8F7] dark:hover:bg-[#1A2B27]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] bg-white dark:bg-[#0F1916] h-full flex flex-col border-r border-[#DCE4DF] dark:border-[#21332E]">
            <div className="h-14 px-4 flex items-center justify-between border-b border-[#DCE4DF] dark:border-[#21332E]">
              <span className="font-bold text-base text-[#123D32] dark:text-[#83B98A]">
                TCHAD COOL
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto py-3 px-2.5 space-y-4">
              {NAV_GROUPS.map((group) => {
                const groupItems = NAV_ITEMS.filter((item) => item.group === group);
                return (
                  <div key={group} className="space-y-1">
                    <div className="px-2.5 pb-1 text-[11px] font-medium text-[#546B64] dark:text-[#7E9990]">
                      {group}
                    </div>
                    {groupItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = activeNav === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            setActiveNav(item.id);
                            setMobileMenuOpen(false);
                          }}
                          className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-left ${
                            isActive
                              ? 'bg-[#123D32] text-white'
                              : 'text-[#3D524C] dark:text-[#B5C9C2] hover:bg-[#F6F8F7] dark:hover:bg-[#1A2B27]'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" />
                          <span className="truncate">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Institutional Top Bar */}
        <header className="h-14 px-4 sm:px-6 border-b border-[#DCE4DF] dark:border-[#21332E] bg-white/95 dark:bg-[#0F1916]/95 backdrop-blur-sm flex items-center justify-between gap-3 shrink-0 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Menu"
              className="lg:hidden p-1.5 rounded-lg hover:bg-[#F6F8F7] dark:hover:bg-[#1A2B27]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="font-semibold text-[#123D32] dark:text-[#83B98A] whitespace-nowrap">
                {activeNavMeta.label}
              </span>
              <span className="hidden xl:inline text-[#DCE4DF] dark:text-[#21332E]">/</span>
              <span className="hidden xl:inline text-xs text-[#546B64] dark:text-[#9BB2AA] truncate">
                {t.brandSubtitle}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Période d'observation satellitaire"
              value={seasonMode}
              onChange={(e) => setSeasonMode(e.target.value as SeasonMode)}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-[#DCE4DF] dark:border-[#263C36] bg-[#F6F8F7] dark:bg-[#0E1715] text-[#111C1A] dark:text-[#F5F7F5]"
            >
              <option value="current">Période actuelle</option>
              <option value="hot_dry">Saison sèche chaude</option>
              <option value="wet">Saison des pluies</option>
            </select>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? t.darkMode : t.lightMode}
              className="p-2 rounded-lg border border-[#DCE4DF] dark:border-[#2A403B] hover:bg-[#F5F7F5] dark:hover:bg-[#1E312D] transition-colors"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>

            {user ? (
              <button
                type="button"
                onClick={signOutUser}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg border border-[#DCE4DF] dark:border-[#2A403B] hover:bg-[#F5F7F5] dark:hover:bg-[#1E312D] whitespace-nowrap shrink-0"
              >
                {user.displayName?.split(' ')[0] || 'Compte'} · {t.signOut}
              </button>
            ) : (
              <button
                type="button"
                onClick={signInWithGoogle}
                className="px-3.5 py-1.5 text-xs font-medium rounded-lg bg-[#123D32] text-white hover:bg-[#247A58] transition-colors whitespace-nowrap shrink-0"
              >
                {t.signIn}
              </button>
            )}
          </div>
        </header>

        {/* Active Module Viewport */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {(activeNav === 'overview' || activeNav === 'observatory') && (
            <OverviewObservatoryModule
              mode={activeNav}
              selectedProvinceId={selectedProvinceId}
              onSelectProvince={setSelectedProvinceId}
              onNavigateModule={(id) => setActiveNav(id as NavId)}
              geeStatus={geeStatus}
              regions={liveRegions}
              stations={liveStations}
              annualSeries={liveAnnualSeries}
              seasonLabel={activeSeasonLabel}
              telemetryLoading={telemetryLoading}
              isLiveGee={isLiveGee}
              plantationStats={plantationStats}
            />
          )}

          {activeNav === 'map' && (
            <InteractiveMap
              selectedProvinceId={selectedProvinceId}
              onSelectProvince={setSelectedProvinceId}
              defaultThemeDark={theme === 'dark'}
              regions={liveRegions}
              stations={liveStations}
              seasonLabel={activeSeasonLabel}
              isLiveGee={isLiveGee}
              onMapSnapshotReady={(getter) => {
                mapSnapshotGetterRef.current = getter;
              }}
              onSaveStudyZone={handleSaveStudyZone}
              computedOverlay={computedOverlay}
              onClearComputedOverlay={() => setComputedOverlay(null)}
              onChangeOverlayPalette={handleChangeOverlayPalette}
              overlayBusy={overlayBusy}
              onSendPolygonToWorkbench={handleReceivePolygonFromMap}
              onImportedSpatialZone={setImportedSpatialZone}
              highlightedZone={importedSpatialZone}
            />
          )}

          {activeNav === 'workbench' && (
            <SatelliteWorkbenchModule
              selectedProvinceId={selectedProvinceId}
              onSelectProvince={setSelectedProvinceId}
              defaultThemeDark={theme === 'dark'}
              regions={liveRegions}
              stations={liveStations}
              seasonLabel={activeSeasonLabel}
              isLiveGee={isLiveGee}
              computedOverlay={computedOverlay}
              acquiredLayers={acquiredLayers}
              overlayBusy={overlayBusy}
              workbenchPolygon={workbenchPolygon}
              importedSpatialZone={importedSpatialZone}
              onImportedSpatialZone={setImportedSpatialZone}
              onReceivePolygon={handleReceivePolygonFromMap}
              onAcquireLayer={handleAcquireLayer}
              onSelectHistoryLayer={(layer) => setComputedOverlay(layer)}
              onClearOverlay={() => setComputedOverlay(null)}
              onChangeOverlayPalette={handleChangeOverlayPalette}
              onOpenFullMap={() => setActiveNav('map')}
            />
          )}

          {(activeNav === 'thermal' || activeNav === 'vegetation' || activeNav === 'uhi') && (
            <RemoteSensingModules
              section={activeNav}
              selectedProvinceId={selectedProvinceId}
              onSelectProvince={setSelectedProvinceId}
              defaultThemeDark={theme === 'dark'}
              regions={liveRegions}
              stations={liveStations}
              annualSeries={liveAnnualSeries}
              seasonMode={seasonMode}
              seasonLabel={activeSeasonLabel}
              isLiveGee={isLiveGee}
              computedOverlay={computedOverlay}
              overlayBusy={overlayBusy}
              onAcquireThermalRaster={handleAcquireLayer}
              onClearOverlay={() => setComputedOverlay(null)}
              onChangeOverlayPalette={handleChangeOverlayPalette}
              onLogAnalysisRun={handleLogAnalysisRun}
            />
          )}

          {(activeNav === 'vulnerability' ||
            activeNav === 'priority' ||
            activeNav === 'ai' ||
            activeNav === 'simulation') && (
            <DecisionModelingModules
              section={activeNav}
              selectedProvinceId={selectedProvinceId}
              regions={liveRegions}
              stations={liveStations}
              seasonLabel={activeSeasonLabel}
              isLiveGee={isLiveGee}
              siteValidations={siteValidations}
              onUpdateSiteValidation={handleUpdateSiteValidation}
            />
          )}

          {(activeNav === 'projects' ||
            activeNav === 'tracking' ||
            activeNav === 'reports' ||
            activeNav === 'catalog' ||
            activeNav === 'users' ||
            activeNav === 'admin') && (
            <OperationsAndAdminModules
              section={activeNav}
              projects={projects}
              offlineQueueCount={offlineQueue.length}
              isOnline={isOnline}
              regions={liveRegions}
              stations={liveStations}
              seasonLabel={activeSeasonLabel}
              isLiveGee={isLiveGee}
              onCreateProject={handleCreateProject}
              onUpdateProjectSurvival={handleUpdateProjectSurvival}
              onSyncOfflineQueue={handleSyncOfflineQueue}
              analysisRuns={analysisRuns}
              collections={collections}
              geeStatus={geeStatus}
              onRefreshGeeStatus={refreshGeeStatus}
              getMapSnapshot={() => mapSnapshotGetterRef.current()}
            />
          )}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeI18nProvider>
        <AuthProvider>
          <WorkspaceShell />
        </AuthProvider>
      </ThemeI18nProvider>
    </ErrorBoundary>
  );
}
