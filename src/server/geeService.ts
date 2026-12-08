import { JWT } from 'google-auth-library';
import {
  CHAD_NATIONAL_BBOX,
  CHAD_REGIONS,
  CHAD_URBAN_SAMPLES,
  getStationBbox,
} from '../data/chadGeography.ts';
import {
  type AcquiredIndexLayerResponse,
  type AcquireIndexRequest,
  type GeeIndexId,
  type GeeSensorId,
  type IndexCatalogItem,
  SATELLITE_INDEX_CATALOG,
  SYMBOLOGY_PALETTES,
  type SymbologyPaletteId,
  type SymbologyPaletteSpec,
} from '../data/satelliteCatalog.ts';

export type {
  AcquiredIndexLayerResponse,
  AcquireIndexRequest,
  GeeIndexId,
  GeeSensorId,
  IndexCatalogItem,
  SymbologyPaletteId,
  SymbologyPaletteSpec,
};
export { SATELLITE_INDEX_CATALOG, SYMBOLOGY_PALETTES };

export type SeasonMode = 'current' | 'hot_dry' | 'wet';

export interface GeeCollectionSpec {
  id: string;
  name: string;
  producer: string;
  category: 'thermique' | 'vegetation' | 'climat' | 'occupation_sol' | 'hydrologie';
  nativeResolution: string;
  deliveredResolution: string;
  temporalCadence: string;
  coveragePeriod: string;
  primaryBands: string[];
  scaleFactor: string;
  offsetValue: string;
  unit: string;
  crs: string;
  qaMethod: string;
  license: string;
  scientificNote: string;
}

export const GEE_OFFICIAL_COLLECTIONS: GeeCollectionSpec[] = [
  {
    id: 'LANDSAT/LC08/C02/T1_L2',
    name: 'Landsat 8 OLI/TIRS Collection 2 Level-2',
    producer: 'USGS / NASA',
    category: 'thermique',
    nativeResolution: '100 m (TIRS B10 thermique) / 30 m (OLI)',
    deliveredResolution: '30 m (rééchantillonné par convolution cubique)',
    temporalCadence: '16 jours (8 jours combiné avec L9)',
    coveragePeriod: '2013-04 à présent',
    primaryBands: ['ST_B10', 'SR_B4', 'SR_B5', 'QA_PIXEL', 'ST_QA'],
    scaleFactor: '0.00341802',
    offsetValue: '149.0 K (-273.15 pour °C)',
    unit: '°C (LST)',
    crs: 'WGS 84 / UTM Zones 33N-35N (EPSG:32633-32635)',
    qaMethod: 'Masquage bitmask QA_PIXEL (nuages bits 3, ombres bit 4, dilatation bit 1) + ST_QA',
    license: 'Domaine public USGS / NASA',
    scientificNote:
      'La bande thermique native TIRS possède une résolution de 100 m bien que distribuée à 30 m. Mesure la température radiative de surface autour de 10h30 locales, distincte de la température de l’air à 2 m.',
  },
  {
    id: 'LANDSAT/LC09/C02/T1_L2',
    name: 'Landsat 9 OLI-2/TIRS-2 Collection 2 Level-2',
    producer: 'USGS / NASA',
    category: 'thermique',
    nativeResolution: '100 m (TIRS-2 B10) / 30 m (OLI-2)',
    deliveredResolution: '30 m (rééchantillonné)',
    temporalCadence: '16 jours',
    coveragePeriod: '2021-10 à présent',
    primaryBands: ['ST_B10', 'SR_B4', 'SR_B5', 'QA_PIXEL', 'ST_QA'],
    scaleFactor: '0.00341802',
    offsetValue: '149.0 K (-273.15 pour °C)',
    unit: '°C (LST)',
    crs: 'WGS 84 / UTM Zones 33N-35N',
    qaMethod: 'Masquage QA_PIXEL + contrôle qualité radiométrique 14-bit',
    license: 'Domaine public USGS / NASA',
    scientificNote:
      'Étalonnage TIRS-2 amélioré réduisant les artefacts de lumière parasite. Formule USGS : ST_B10 x 0.00341802 + 149.0 - 273.15.',
  },
  {
    id: 'COPERNICUS/S2_SR_HARMONIZED',
    name: 'Sentinel-2 MSI Surface Reflectance Harmonized',
    producer: 'ESA / Copernicus',
    category: 'vegetation',
    nativeResolution: '10 m (B2, B3, B4, B8) / 20 m (B11, B12)',
    deliveredResolution: '10 m / 20 m',
    temporalCadence: '5 jours',
    coveragePeriod: '2017-03 à présent',
    primaryBands: ['B2', 'B3', 'B4', 'B8', 'B11', 'SCL'],
    scaleFactor: '0.0001',
    offsetValue: '0.0',
    unit: 'Sans dimension (NDVI, EVI, SAVI, NDMI)',
    crs: 'WGS 84 / UTM',
    qaMethod: 'Classification de scène SCL (exclusion classes 3, 8, 9, 10) + QA60',
    license: 'Copernicus Open Data (libre)',
    scientificNote:
      'Référence haute résolution pour le suivi détaillé de la végétation urbaine, des parcs scolaires et des corridors riverains au Tchad.',
  },
  {
    id: 'MODIS/061/MOD11A2',
    name: 'MODIS Terra LST & Emissivity 8-Day Global',
    producer: 'NASA LP DAAC',
    category: 'thermique',
    nativeResolution: '1000 m',
    deliveredResolution: '1000 m',
    temporalCadence: '8 jours',
    coveragePeriod: '2000-02 à présent',
    primaryBands: ['LST_Day_1km', 'LST_Night_1km', 'QC_Day', 'QC_Night'],
    scaleFactor: '0.02',
    offsetValue: '0.0 K (-273.15 pour °C)',
    unit: '°C (LST diurne & nocturne)',
    crs: 'Sinusoidal / reprojection EPSG:4326',
    qaMethod: 'Bitmask QC_Day / QC_Night (erreur LST <= 2 K)',
    license: 'NASA EOSDIS Open',
    scientificNote:
      'Permet le suivi cohérent de la température de surface diurne et nocturne à l’échelle nationale et des îlots de chaleur urbains.',
  },
  {
    id: 'MODIS/061/MOD13Q1',
    name: 'MODIS Terra Vegetation Indices 16-Day',
    producer: 'NASA LP DAAC',
    category: 'vegetation',
    nativeResolution: '250 m',
    deliveredResolution: '250 m',
    temporalCadence: '16 jours',
    coveragePeriod: '2000-02 à présent',
    primaryBands: ['NDVI', 'EVI', 'SummaryQA'],
    scaleFactor: '0.0001',
    offsetValue: '0.0',
    unit: 'Indice [-1, +1]',
    crs: 'Sinusoidal / EPSG:4326',
    qaMethod: 'SummaryQA (pixels fiables 0 et 1)',
    license: 'NASA EOSDIS Open',
    scientificNote:
      'Série phénologique robuste pour comparer les dynamiques interannuelles sahéliennes et soudaniennes.',
  },
  {
    id: 'NASA/GPM_L3/IMERG_V07',
    name: 'GPM IMERG Final Precipitation V07',
    producer: 'NASA / JAXA',
    category: 'climat',
    nativeResolution: '0.1° (~11 km)',
    deliveredResolution: '11132 m',
    temporalCadence: '30 min / agrégation mensuelle',
    coveragePeriod: '2000-06 à présent',
    primaryBands: ['precipitation', 'randomError'],
    scaleFactor: '1.0',
    offsetValue: '0.0',
    unit: 'mm/h',
    crs: 'EPSG:4326',
    qaMethod: 'Indice d’erreur aléatoire IMERG V07',
    license: 'NASA Open',
    scientificNote:
      'Sert à évaluer la disponibilité pluviométrique pour la survie des jeunes plants en zone sahélienne.',
  },
  {
    id: 'UCSB-CHG/CHIRPS/DAILY',
    name: 'CHIRPS Daily Climate Hazards Precipitation',
    producer: 'UCSB Climate Hazards Center',
    category: 'climat',
    nativeResolution: '0.05° (~5.5 km)',
    deliveredResolution: '5566 m',
    temporalCadence: 'Quotidien',
    coveragePeriod: '1981-01 à présent',
    primaryBands: ['precipitation'],
    scaleFactor: '1.0',
    offsetValue: '0.0',
    unit: 'mm/jour',
    crs: 'EPSG:4326',
    qaMethod: 'Fusion stations synoptiques + infrarouge froid',
    license: 'Domaine public UCSB',
    scientificNote:
      'Permet de définir les calendriers saisonniers différenciés Nord-Sahara / Sahel / Zone Soudanienne.',
  },
  {
    id: 'ECMWF/ERA5_LAND/DAILY_AGGR',
    name: 'ERA5-Land Daily Aggregated Reanalysis',
    producer: 'ECMWF / Copernicus C3S',
    category: 'climat',
    nativeResolution: '0.1° (~11 km)',
    deliveredResolution: '11132 m',
    temporalCadence: 'Quotidien',
    coveragePeriod: '1950-01 à présent (latence ~5 j)',
    primaryBands: ['temperature_2m', 'skin_temperature', 'volumetric_soil_water_layer_1'],
    scaleFactor: '1.0',
    offsetValue: '-273.15 K -> °C',
    unit: '°C (Air 2 m) / m3/m3',
    crs: 'EPSG:4326',
    qaMethod: 'Réanalyse physique assimilée ECMWF',
    license: 'Copernicus C3S License',
    scientificNote:
      'Fournit la température atmosphérique de référence à 2 m sous abri, directement comparable aux relevés météorologiques des stations nationales.',
  },
  {
    id: 'ESA/WorldCover/v200',
    name: 'ESA WorldCover 10m v200 (2021)',
    producer: 'ESA',
    category: 'occupation_sol',
    nativeResolution: '10 m',
    deliveredResolution: '10 m',
    temporalCadence: 'Annuel (référence 2021)',
    coveragePeriod: '2021',
    primaryBands: ['Map'],
    scaleFactor: '1.0',
    offsetValue: '0.0',
    unit: 'Classes discrètes (10-100)',
    crs: 'EPSG:4326',
    qaMethod: 'Validation globale indépendante (~76.7 % précision)',
    license: 'CC-BY 4.0',
    scientificNote:
      'Distingue couvert arboré (10), zones arbustives (20), prairies (30), cultures (40), bâti (50) et sols nus (60). Les sols nus exigent une vérification foncière terrain.',
  },
  {
    id: 'GOOGLE/DYNAMICWORLD/V1',
    name: 'Dynamic World 10m Near-Real-Time Land Cover',
    producer: 'Google / WRI',
    category: 'occupation_sol',
    nativeResolution: '10 m',
    deliveredResolution: '10 m',
    temporalCadence: 'Continue (liée à Sentinel-2)',
    coveragePeriod: '2015-06 à présent',
    primaryBands: ['trees', 'grass', 'shrub_and_scrub', 'crops', 'built', 'bare', 'water', 'label'],
    scaleFactor: '1.0',
    offsetValue: '0.0',
    unit: 'Probabilités [0, 1] & classe dominante',
    crs: 'EPSG:4326',
    qaMethod: 'Masquage nuageux S2 + probabilité softmax',
    license: 'CC-BY 4.0',
    scientificNote:
      'Suivi fin de l’étalement urbain et de la régression du couvert arboré périurbain à N’Djamena, Moundou et Sarh.',
  },
  {
    id: 'JRC/GSW1_4/GlobalSurfaceWater',
    name: 'JRC Global Surface Water Mapping Layers v1.4',
    producer: 'EC Joint Research Centre',
    category: 'hydrologie',
    nativeResolution: '30 m',
    deliveredResolution: '30 m',
    temporalCadence: 'Synthèse multi-décennale 1984-2021',
    coveragePeriod: '1984 à 2021',
    primaryBands: ['occurrence', 'seasonality', 'transition'],
    scaleFactor: '1.0',
    offsetValue: '0.0',
    unit: '% occurrence / mois d’eau',
    crs: 'EPSG:4326',
    qaMethod: 'Système expert Landsat multispectral',
    license: 'Copernicus / JRC Open',
    scientificNote:
      'Cartographie les plaines inondables du Chari, du Logone et du Lac Tchad pour évaluer la disponibilité hydrique proche des sites.',
  },
];

export interface GeeStatusResponse {
  connected: boolean;
  catalogAccessible: boolean;
  computationsAllowed: boolean;
  authMode: 'service_account' | 'unconfigured';
  projectAccessible: boolean;
  message: string;
  checkedAt: string;
  catalogSampleUpdateTime?: string;
  quotaNote: string;
}

export interface LiveProvinceTelemetry {
  id: string;
  airTemp2mMeanC: number | null;
  lstDayC: number | null;
  lstNightC: number | null;
  ndviMean: number | null;
  eviMean: number | null;
  treeCoverPct: number | null;
  builtUpPct: number | null;
}

export interface LiveStationTelemetry {
  id: string;
  airTemp2mMeanC: number | null;
  lstDayC: number | null;
  lstNightC: number | null;
  ndviMean: number | null;
  ndmiMean: number | null;
}

export interface NationalLiveTelemetryResponse {
  ok: boolean;
  season: SeasonMode;
  seasonLabel: string;
  startDate: string;
  endDate: string;
  fetchedAt: string;
  provinces: LiveProvinceTelemetry[];
  stations: LiveStationTelemetry[];
}

export interface LiveAnnualSeriesItem {
  year: number;
  incompleteYear?: boolean;
  airTempMeanC: number;
  lstDryMeanC: number;
  lstWetMeanC: number;
  ndviMean: number;
  eviMean: number;
  chirpsRainMm: number;
}

export interface NationalAnnualSeriesResponse {
  ok: boolean;
  fetchedAt: string;
  series: LiveAnnualSeriesItem[];
}

const telemetryCache = new Map<
  SeasonMode,
  { expiresAt: number; payload: NationalLiveTelemetryResponse }
>();
const telemetryInFlight = new Map<SeasonMode, Promise<NationalLiveTelemetryResponse>>();

let worldCoverCache: Map<string, { treeCoverPct: number; builtUpPct: number }> | null = null;
let annualSeriesCache: { expiresAt: number; payload: NationalAnnualSeriesResponse } | null = null;
let annualSeriesInFlight: Promise<NationalAnnualSeriesResponse> | null = null;

function getNormalizedPrivateKey(): string | null {
  const raw = process.env.GEE_PRIVATE_KEY;
  if (!raw || raw.trim().length < 20) return null;
  return raw.replace(/\\n/g, '\n');
}

async function getGeeAccessToken(): Promise<{
  token: string;
  projectId: string;
  serviceAccount: string;
} | null> {
  const projectId = (process.env.GEE_PROJECT_ID || 'ee-magaoee2021').trim();
  const serviceAccount = process.env.GEE_SERVICE_ACCOUNT?.trim() || '';
  const privateKey = getNormalizedPrivateKey();

  if (!serviceAccount || !privateKey) return null;

  const client = new JWT({
    email: serviceAccount,
    key: privateKey,
    scopes: ['https://www.googleapis.com/auth/earthengine'],
  });
  const tokenRes = await client.getAccessToken();
  if (!tokenRes.token) {
    throw new Error('Jeton OAuth2 Earth Engine vide.');
  }
  return { token: tokenRes.token, projectId, serviceAccount };
}

export function getSeasonDateRange(season: SeasonMode): {
  season: SeasonMode;
  label: string;
  startDate: string;
  endDate: string;
} {
  const now = new Date();
  const endDate = now.toISOString().slice(0, 10);
  const currentYear = now.getUTCFullYear();
  const currentMonth = now.getUTCMonth() + 1;

  if (season === 'hot_dry') {
    const targetYear = currentMonth >= 5 ? currentYear : currentYear - 1;
    return {
      season,
      label: `Saison sèche chaude (Mar - Mai ${targetYear})`,
      startDate: `${targetYear}-03-01`,
      endDate: `${targetYear}-05-31`,
    };
  }
  if (season === 'wet') {
    const targetYear = currentMonth >= 10 ? currentYear : currentYear - 1;
    return {
      season,
      label: `Saison des pluies (Juil - Oct ${targetYear})`,
      startDate: `${targetYear}-07-01`,
      endDate: `${targetYear}-10-31`,
    };
  }
  const startObj = new Date(now.getTime() - 45 * 24 * 60 * 60 * 1000);
  const startDate = startObj.toISOString().slice(0, 10);
  return {
    season: 'current',
    label: `Période actuelle (${startDate} au ${endDate})`,
    startDate,
    endDate,
  };
}

function buildGeeBboxExpr(bbox: [number, number, number, number]) {
  const [west, south, east, north] = bbox;
  return {
    functionInvocationValue: {
      functionName: 'GeometryConstructors.BBox',
      arguments: {
        west: { constantValue: west },
        south: { constantValue: south },
        east: { constantValue: east },
        north: { constantValue: north },
      },
    },
  };
}

function buildGeeFilteredCollectionExpr(params: {
  collectionId: string;
  bbox: [number, number, number, number];
  startDate: string;
  endDate: string;
  cloudProperty?: string;
  maxCloudPct?: number;
}) {
  const bboxExpr = buildGeeBboxExpr(params.bbox);
  const filters: unknown[] = [
    {
      functionInvocationValue: {
        functionName: 'Filter.intersects',
        arguments: {
          leftField: { constantValue: '.geo' },
          rightValue: bboxExpr,
        },
      },
    },
    {
      functionInvocationValue: {
        functionName: 'Filter.dateRangeContains',
        arguments: {
          leftValue: {
            functionInvocationValue: {
              functionName: 'DateRange',
              arguments: {
                start: { constantValue: params.startDate },
                end: { constantValue: params.endDate },
              },
            },
          },
          rightField: { constantValue: 'system:time_start' },
        },
      },
    },
  ];

  if (params.cloudProperty && typeof params.maxCloudPct === 'number') {
    filters.push({
      functionInvocationValue: {
        functionName: 'Filter.lt',
        arguments: {
          leftField: { constantValue: params.cloudProperty },
          rightValue: { constantValue: params.maxCloudPct },
        },
      },
    });
  }

  return {
    functionInvocationValue: {
      functionName: 'Collection.filter',
      arguments: {
        collection: {
          functionInvocationValue: {
            functionName: 'ImageCollection.load',
            arguments: { id: { constantValue: params.collectionId } },
          },
        },
        filter: {
          functionInvocationValue: {
            functionName: 'Filter.and',
            arguments: {
              filters: { arrayValue: { values: filters } },
            },
          },
        },
      },
    },
  };
}

function buildFeatureCollectionExpr(
  items: Array<{ id: string; bbox: [number, number, number, number] }>
) {
  return {
    functionInvocationValue: {
      functionName: 'Collection',
      arguments: {
        features: {
          arrayValue: {
            values: items.map((item) => ({
              functionInvocationValue: {
                functionName: 'Feature',
                arguments: {
                  geometry: buildGeeBboxExpr(item.bbox),
                  metadata: { constantValue: { id: item.id } },
                },
              },
            })),
          },
        },
      },
    },
  };
}

const MAX_GEE_CONCURRENT = 6;
let activeGeeRequests = 0;
const geeWaitQueue: Array<() => void> = [];

async function acquireGeeSlot(): Promise<void> {
  if (activeGeeRequests < MAX_GEE_CONCURRENT) {
    activeGeeRequests += 1;
    return;
  }
  await new Promise<void>((resolve) => {
    geeWaitQueue.push(() => {
      activeGeeRequests += 1;
      resolve();
    });
  });
}

function releaseGeeSlot(): void {
  activeGeeRequests = Math.max(0, activeGeeRequests - 1);
  const next = geeWaitQueue.shift();
  if (next) next();
}

async function runValueCompute<T>(
  authData: { token: string; projectId: string },
  expression: unknown,
  attempt = 0
): Promise<T> {
  await acquireGeeSlot();
  let resp: Response;
  let text: string;
  try {
    resp = await fetch(
      `https://earthengine.googleapis.com/v1/projects/${encodeURIComponent(authData.projectId)}/value:compute`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authData.token}`,
          'Content-Type': 'application/json',
          'x-goog-user-project': authData.projectId,
        },
        body: JSON.stringify(expression),
      }
    );
    text = await resp.text();
  } finally {
    releaseGeeSlot();
  }

  if (resp.status === 429 && attempt < 4) {
    const backoffMs = 450 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
    await new Promise((r) => setTimeout(r, backoffMs));
    return runValueCompute<T>(authData, expression, attempt + 1);
  }

  if (!resp.ok) {
    let msg = text.slice(0, 300);
    try {
      const parsed = JSON.parse(text) as { error?: { message?: string } };
      if (parsed.error?.message) msg = parsed.error.message;
    } catch {
      // ignore
    }
    throw new Error(`HTTP ${resp.status}: ${msg}`);
  }
  const parsed = JSON.parse(text) as { result: T };
  return parsed.result;
}

export async function checkGeeStatus(): Promise<GeeStatusResponse> {
  const projectId = (process.env.GEE_PROJECT_ID || '').trim();
  const serviceAccount = process.env.GEE_SERVICE_ACCOUNT?.trim() || '';
  const privateKey = getNormalizedPrivateKey();
  const checkedAt = new Date().toISOString();

  if (!projectId || !serviceAccount || !privateKey) {
    return {
      connected: false,
      catalogAccessible: false,
      computationsAllowed: false,
      authMode: 'unconfigured',
      projectAccessible: false,
      message: 'Connecteur satellitaire serveur en attente de configuration.',
      checkedAt,
      quotaNote: 'Service d’acquisition satellitaire non configuré.',
    };
  }

  try {
    const authData = await getGeeAccessToken();
    if (!authData) throw new Error('Identifiants manquants.');

    const catalogUrl = `https://earthengine.googleapis.com/v1/projects/earthengine-public/assets/LANDSAT/LC09/C02/T1_L2`;
    const catalogResp = await fetch(catalogUrl, {
      headers: {
        Authorization: `Bearer ${authData.token}`,
        'x-goog-user-project': projectId,
      },
    });

    const catalogOk = catalogResp.ok;
    let catalogUpdateTime: string | undefined;
    if (catalogOk) {
      const catJson = (await catalogResp.json()) as { updateTime?: string };
      catalogUpdateTime = catJson.updateTime;
    }

    const computeUrl = `https://earthengine.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/value:compute`;
    const computeResp = await fetch(computeUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authData.token}`,
        'Content-Type': 'application/json',
        'x-goog-user-project': projectId,
      },
      body: JSON.stringify({
        expression: {
          result: '0',
          values: { '0': { constantValue: 1 } },
        },
      }),
    });

    if (computeResp.ok) {
      return {
        connected: true,
        catalogAccessible: catalogOk,
        computationsAllowed: true,
        authMode: 'service_account',
        projectAccessible: true,
        message: 'Moteur satellitaire Google Earth Engine actif en direct (catalogue et calculs spatiaux opérationnels).',
        checkedAt,
        catalogSampleUpdateTime: catalogUpdateTime,
        quotaNote: 'Flux satellitaire en direct actif.',
      };
    }

    return {
      connected: catalogOk,
      catalogAccessible: catalogOk,
      computationsAllowed: false,
      authMode: 'service_account',
      projectAccessible: catalogOk,
      message: `Catalogue accessible, calculs temporairement indisponibles (HTTP ${computeResp.status}).`,
      checkedAt,
      catalogSampleUpdateTime: catalogUpdateTime,
      quotaNote: 'Droits de calcul en attente côté serveur.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erreur réseau GEE';
    return {
      connected: false,
      catalogAccessible: false,
      computationsAllowed: false,
      authMode: 'service_account',
      projectAccessible: false,
      message: `Échec de vérification Earth Engine : ${msg}`,
      checkedAt,
      quotaNote: 'Vérifiez la connectivité serveur Earth Engine.',
    };
  }
}

export async function probePublicCollectionAsset(collectionId: string): Promise<{
  collectionId: string;
  verifiedLive: boolean;
  message: string;
  assetType?: string;
  updateTime?: string;
}> {
  try {
    const authData = await getGeeAccessToken();
    if (!authData) {
      return {
        collectionId,
        verifiedLive: false,
        message: 'Service GEE serveur non configuré.',
      };
    }

    const url = `https://earthengine.googleapis.com/v1/projects/earthengine-public/assets/${collectionId}`;
    const resp = await fetch(url, {
      headers: {
        Authorization: `Bearer ${authData.token}`,
        'x-goog-user-project': authData.projectId,
      },
    });
    if (!resp.ok) {
      return {
        collectionId,
        verifiedLive: false,
        message: `Collection inaccessible via l'API GEE (HTTP ${resp.status}).`,
      };
    }
    const data = (await resp.json()) as { type?: string; updateTime?: string };
    return {
      collectionId,
      verifiedLive: true,
      assetType: data.type || 'IMAGE_COLLECTION',
      updateTime: data.updateTime,
      message: `Collection vérifiée en direct (màj : ${data.updateTime ? data.updateTime.slice(0, 10) : 'N/D'}).`,
    };
  } catch (err) {
    return {
      collectionId,
      verifiedLive: false,
      message: err instanceof Error ? err.message : 'Erreur de vérification',
    };
  }
}

export async function verifyAllOfficialCollections() {
  const results = await Promise.all(
    GEE_OFFICIAL_COLLECTIONS.map((col) => probePublicCollectionAsset(col.id))
  );
  return results;
}

function buildEra5AirTempImageExpr(
  bbox: [number, number, number, number],
  startDate: string,
  endDate: string
) {
  return {
    functionInvocationValue: {
      functionName: 'Image.subtract',
      arguments: {
        image1: {
          functionInvocationValue: {
            functionName: 'Image.select',
            arguments: {
              input: {
                functionInvocationValue: {
                  functionName: 'ImageCollection.reduce',
                  arguments: {
                    collection: buildGeeFilteredCollectionExpr({
                      collectionId: 'ECMWF/ERA5_LAND/DAILY_AGGR',
                      bbox,
                      startDate,
                      endDate,
                    }),
                    reducer: {
                      functionInvocationValue: { functionName: 'Reducer.mean', arguments: {} },
                    },
                  },
                },
              },
              bandSelectors: { constantValue: ['temperature_2m_mean'] },
            },
          },
        },
        image2: {
          functionInvocationValue: {
            functionName: 'Image.constant',
            arguments: { value: { constantValue: 273.15 } },
          },
        },
      },
    },
  };
}

function buildModisLstDayNightImageExpr(
  bbox: [number, number, number, number],
  startDate: string,
  endDate: string
) {
  return {
    functionInvocationValue: {
      functionName: 'Image.subtract',
      arguments: {
        image1: {
          functionInvocationValue: {
            functionName: 'Image.multiply',
            arguments: {
              image1: {
                functionInvocationValue: {
                  functionName: 'Image.select',
                  arguments: {
                    input: {
                      functionInvocationValue: {
                        functionName: 'ImageCollection.reduce',
                        arguments: {
                          collection: buildGeeFilteredCollectionExpr({
                            collectionId: 'MODIS/061/MOD11A2',
                            bbox,
                            startDate,
                            endDate,
                          }),
                          reducer: {
                            functionInvocationValue: {
                              functionName: 'Reducer.mean',
                              arguments: {},
                            },
                          },
                        },
                      },
                    },
                    bandSelectors: { constantValue: ['LST_Day_1km_mean', 'LST_Night_1km_mean'] },
                  },
                },
              },
              image2: {
                functionInvocationValue: {
                  functionName: 'Image.constant',
                  arguments: { value: { constantValue: 0.02 } },
                },
              },
            },
          },
        },
        image2: {
          functionInvocationValue: {
            functionName: 'Image.constant',
            arguments: { value: { constantValue: 273.15 } },
          },
        },
      },
    },
  };
}

function buildModisNdviEviImageExpr(
  bbox: [number, number, number, number],
  startDate: string,
  endDate: string
) {
  return {
    functionInvocationValue: {
      functionName: 'Image.multiply',
      arguments: {
        image1: {
          functionInvocationValue: {
            functionName: 'Image.select',
            arguments: {
              input: {
                functionInvocationValue: {
                  functionName: 'ImageCollection.reduce',
                  arguments: {
                    collection: buildGeeFilteredCollectionExpr({
                      collectionId: 'MODIS/061/MOD13Q1',
                      bbox,
                      startDate,
                      endDate,
                    }),
                    reducer: {
                      functionInvocationValue: { functionName: 'Reducer.mean', arguments: {} },
                    },
                  },
                },
              },
              bandSelectors: { constantValue: ['NDVI_mean', 'EVI_mean'] },
            },
          },
        },
        image2: {
          functionInvocationValue: {
            functionName: 'Image.constant',
            arguments: { value: { constantValue: 0.0001 } },
          },
        },
      },
    },
  };
}

function buildS2NdviNdmiImageExpr(
  bbox: [number, number, number, number],
  startDate: string,
  endDate: string
) {
  const s2Median = {
    functionInvocationValue: {
      functionName: 'ImageCollection.reduce',
      arguments: {
        collection: buildGeeFilteredCollectionExpr({
          collectionId: 'COPERNICUS/S2_SR_HARMONIZED',
          bbox,
          startDate,
          endDate,
          cloudProperty: 'CLOUDY_PIXEL_PERCENTAGE',
          maxCloudPct: 35,
        }),
        reducer: { functionInvocationValue: { functionName: 'Reducer.median', arguments: {} } },
      },
    },
  };
  return {
    functionInvocationValue: {
      functionName: 'Image.addBands',
      arguments: {
        dstImg: {
          functionInvocationValue: {
            functionName: 'Image.normalizedDifference',
            arguments: {
              input: s2Median,
              bandNames: { constantValue: ['B8_median', 'B4_median'] },
            },
          },
        },
        srcImg: {
          functionInvocationValue: {
            functionName: 'Image.normalizedDifference',
            arguments: {
              input: s2Median,
              bandNames: { constantValue: ['B8_median', 'B11_median'] },
            },
          },
        },
      },
    },
  };
}

export async function fetchNationalLiveTelemetry(
  season: SeasonMode
): Promise<NationalLiveTelemetryResponse> {
  const cached = telemetryCache.get(season);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload;
  }
  const existingFlight = telemetryInFlight.get(season);
  if (existingFlight) return existingFlight;

  const task = (async (): Promise<NationalLiveTelemetryResponse> => {
    const authData = await getGeeAccessToken();
    if (!authData) {
      throw new Error('Identifiants Earth Engine serveur non configurés.');
    }

    const { label: seasonLabel, startDate, endDate } = getSeasonDateRange(season);
    const provinceFc = buildFeatureCollectionExpr(
      CHAD_REGIONS.map((r) => ({ id: r.id, bbox: r.bbox }))
    );
    const stationFc = buildFeatureCollectionExpr(
      CHAD_URBAN_SAMPLES.map((s) => ({
        id: s.id,
        bbox: getStationBbox(s.lat, s.lng, 0.025),
      }))
    );

    const wcTask = worldCoverCache
      ? Promise.resolve(worldCoverCache)
      : runValueCompute<{
          features: Array<{ properties: { id: string; Map?: number; Map_1?: number } }>;
        }>(authData, {
          expression: {
            result: '0',
            values: {
              '0': {
                functionInvocationValue: {
                  functionName: 'Image.reduceRegions',
                  arguments: {
                    image: {
                      functionInvocationValue: {
                        functionName: 'Image.multiply',
                        arguments: {
                          image1: {
                            functionInvocationValue: {
                              functionName: 'Image.addBands',
                              arguments: {
                                dstImg: {
                                  functionInvocationValue: {
                                    functionName: 'Image.eq',
                                    arguments: {
                                      image1: {
                                        functionInvocationValue: {
                                          functionName: 'Image.select',
                                          arguments: {
                                            input: {
                                              functionInvocationValue: {
                                                functionName: 'ImageCollection.mosaic',
                                                arguments: {
                                                  collection: {
                                                    functionInvocationValue: {
                                                      functionName: 'ImageCollection.load',
                                                      arguments: {
                                                        id: {
                                                          constantValue: 'ESA/WorldCover/v200',
                                                        },
                                                      },
                                                    },
                                                  },
                                                },
                                              },
                                            },
                                            bandSelectors: { constantValue: ['Map'] },
                                          },
                                        },
                                      },
                                      image2: {
                                        functionInvocationValue: {
                                          functionName: 'Image.constant',
                                          arguments: { value: { constantValue: 10 } },
                                        },
                                      },
                                    },
                                  },
                                },
                                srcImg: {
                                  functionInvocationValue: {
                                    functionName: 'Image.eq',
                                    arguments: {
                                      image1: {
                                        functionInvocationValue: {
                                          functionName: 'Image.select',
                                          arguments: {
                                            input: {
                                              functionInvocationValue: {
                                                functionName: 'ImageCollection.mosaic',
                                                arguments: {
                                                  collection: {
                                                    functionInvocationValue: {
                                                      functionName: 'ImageCollection.load',
                                                      arguments: {
                                                        id: {
                                                          constantValue: 'ESA/WorldCover/v200',
                                                        },
                                                      },
                                                    },
                                                  },
                                                },
                                              },
                                            },
                                            bandSelectors: { constantValue: ['Map'] },
                                          },
                                        },
                                      },
                                      image2: {
                                        functionInvocationValue: {
                                          functionName: 'Image.constant',
                                          arguments: { value: { constantValue: 50 } },
                                        },
                                      },
                                    },
                                  },
                                },
                              },
                            },
                          },
                          image2: {
                            functionInvocationValue: {
                              functionName: 'Image.constant',
                              arguments: { value: { constantValue: 100 } },
                            },
                          },
                        },
                      },
                    },
                    collection: provinceFc,
                    reducer: {
                      functionInvocationValue: { functionName: 'Reducer.mean', arguments: {} },
                    },
                    scale: { constantValue: 500 },
                    tileScale: { constantValue: 4 },
                  },
                },
              },
            },
          },
        }).then((fc) => {
          const map = new Map<string, { treeCoverPct: number; builtUpPct: number }>();
          for (const f of fc.features || []) {
            map.set(f.properties.id, {
              treeCoverPct:
                typeof f.properties.Map === 'number'
                  ? Number(f.properties.Map.toFixed(1))
                  : 0,
              builtUpPct:
                typeof f.properties.Map_1 === 'number'
                  ? Number(f.properties.Map_1.toFixed(1))
                  : 0,
            });
          }
          worldCoverCache = map;
          return map;
        });

    const era5ProvincesTask = runValueCompute<{
      features: Array<{ properties: { id: string; mean?: number; temperature_2m_mean?: number } }>;
    }>(authData, {
      expression: {
        result: '0',
        values: {
          '0': {
            functionInvocationValue: {
              functionName: 'Image.reduceRegions',
              arguments: {
                image: buildEra5AirTempImageExpr(CHAD_NATIONAL_BBOX, startDate, endDate),
                collection: provinceFc,
                reducer: {
                  functionInvocationValue: { functionName: 'Reducer.mean', arguments: {} },
                },
                scale: { constantValue: 11132 },
                tileScale: { constantValue: 2 },
              },
            },
          },
        },
      },
    });

    const modisLstProvincesTask = runValueCompute<{
      features: Array<{
        properties: { id: string; LST_Day_1km_mean?: number; LST_Night_1km_mean?: number };
      }>;
    }>(authData, {
      expression: {
        result: '0',
        values: {
          '0': {
            functionInvocationValue: {
              functionName: 'Image.reduceRegions',
              arguments: {
                image: buildModisLstDayNightImageExpr(CHAD_NATIONAL_BBOX, startDate, endDate),
                collection: provinceFc,
                reducer: {
                  functionInvocationValue: { functionName: 'Reducer.mean', arguments: {} },
                },
                scale: { constantValue: 2000 },
                tileScale: { constantValue: 4 },
              },
            },
          },
        },
      },
    });

    const modisVegProvincesTask = runValueCompute<{
      features: Array<{ properties: { id: string; NDVI_mean?: number; EVI_mean?: number } }>;
    }>(authData, {
      expression: {
        result: '0',
        values: {
          '0': {
            functionInvocationValue: {
              functionName: 'Image.reduceRegions',
              arguments: {
                image: buildModisNdviEviImageExpr(CHAD_NATIONAL_BBOX, startDate, endDate),
                collection: provinceFc,
                reducer: {
                  functionInvocationValue: { functionName: 'Reducer.mean', arguments: {} },
                },
                scale: { constantValue: 2000 },
                tileScale: { constantValue: 4 },
              },
            },
          },
        },
      },
    });

    const era5StationsTask = runValueCompute<{
      features: Array<{ properties: { id: string; mean?: number; temperature_2m_mean?: number } }>;
    }>(authData, {
      expression: {
        result: '0',
        values: {
          '0': {
            functionInvocationValue: {
              functionName: 'Image.reduceRegions',
              arguments: {
                image: buildEra5AirTempImageExpr(CHAD_NATIONAL_BBOX, startDate, endDate),
                collection: stationFc,
                reducer: {
                  functionInvocationValue: { functionName: 'Reducer.mean', arguments: {} },
                },
                scale: { constantValue: 11132 },
                tileScale: { constantValue: 2 },
              },
            },
          },
        },
      },
    });

    const modisLstStationsTask = runValueCompute<{
      features: Array<{
        properties: { id: string; LST_Day_1km_mean?: number; LST_Night_1km_mean?: number };
      }>;
    }>(authData, {
      expression: {
        result: '0',
        values: {
          '0': {
            functionInvocationValue: {
              functionName: 'Image.reduceRegions',
              arguments: {
                image: buildModisLstDayNightImageExpr(CHAD_NATIONAL_BBOX, startDate, endDate),
                collection: stationFc,
                reducer: {
                  functionInvocationValue: { functionName: 'Reducer.mean', arguments: {} },
                },
                scale: { constantValue: 1000 },
                tileScale: { constantValue: 4 },
              },
            },
          },
        },
      },
    });

    // High-resolution Sentinel-2 NDVI/NDMI over small 0.05° station windows
    const s2StationsTask = Promise.all(
      CHAD_URBAN_SAMPLES.map(async (st) => {
        const stBox = getStationBbox(st.lat, st.lng, 0.02);
        try {
          const res = await runValueCompute<{ nd?: number; nd_1?: number }>(authData, {
            expression: {
              result: '0',
              values: {
                '0': {
                  functionInvocationValue: {
                    functionName: 'Image.reduceRegion',
                    arguments: {
                      image: buildS2NdviNdmiImageExpr(stBox, startDate, endDate),
                      reducer: {
                        functionInvocationValue: { functionName: 'Reducer.mean', arguments: {} },
                      },
                      geometry: buildGeeBboxExpr(stBox),
                      scale: { constantValue: 50 },
                      maxPixels: { constantValue: 5000000 },
                      bestEffort: { constantValue: true },
                      tileScale: { constantValue: 2 },
                    },
                  },
                },
              },
            },
          });
          return {
            id: st.id,
            ndviMean: typeof res.nd === 'number' ? Number(res.nd.toFixed(3)) : null,
            ndmiMean: typeof res.nd_1 === 'number' ? Number(res.nd_1.toFixed(3)) : null,
          };
        } catch {
          return { id: st.id, ndviMean: null, ndmiMean: null };
        }
      })
    );

    const [
      wcMap,
      era5ProvRes,
      modisLstProvRes,
      modisVegProvRes,
      era5StRes,
      modisLstStRes,
      s2StRes,
    ] = await Promise.all([
      wcTask,
      era5ProvincesTask,
      modisLstProvincesTask,
      modisVegProvincesTask,
      era5StationsTask,
      modisLstStationsTask,
      s2StationsTask,
    ]);

    const era5ProvMap = new Map(
      (era5ProvRes.features || []).map((f) => [f.properties.id, f.properties])
    );
    const modisLstProvMap = new Map(
      (modisLstProvRes.features || []).map((f) => [f.properties.id, f.properties])
    );
    const modisVegProvMap = new Map(
      (modisVegProvRes.features || []).map((f) => [f.properties.id, f.properties])
    );

    const provinces: LiveProvinceTelemetry[] = CHAD_REGIONS.map((region) => {
      const e5 = era5ProvMap.get(region.id);
      const ml = modisLstProvMap.get(region.id);
      const mv = modisVegProvMap.get(region.id);
      const wc = wcMap.get(region.id);
      const airVal =
        typeof e5?.mean === 'number'
          ? e5.mean
          : typeof e5?.temperature_2m_mean === 'number'
            ? e5.temperature_2m_mean
            : null;
      return {
        id: region.id,
        airTemp2mMeanC: airVal !== null ? Number(airVal.toFixed(1)) : null,
        lstDayC:
          typeof ml?.LST_Day_1km_mean === 'number'
            ? Number(ml.LST_Day_1km_mean.toFixed(1))
            : null,
        lstNightC:
          typeof ml?.LST_Night_1km_mean === 'number'
            ? Number(ml.LST_Night_1km_mean.toFixed(1))
            : null,
        ndviMean: typeof mv?.NDVI_mean === 'number' ? Number(mv.NDVI_mean.toFixed(3)) : null,
        eviMean: typeof mv?.EVI_mean === 'number' ? Number(mv.EVI_mean.toFixed(3)) : null,
        treeCoverPct: wc ? wc.treeCoverPct : null,
        builtUpPct: wc ? wc.builtUpPct : null,
      };
    });

    const era5StMap = new Map(
      (era5StRes.features || []).map((f) => [f.properties.id, f.properties])
    );
    const modisLstStMap = new Map(
      (modisLstStRes.features || []).map((f) => [f.properties.id, f.properties])
    );
    const s2StMap = new Map(s2StRes.map((s) => [s.id, s]));

    const stations: LiveStationTelemetry[] = CHAD_URBAN_SAMPLES.map((st) => {
      const e5 = era5StMap.get(st.id);
      const ml = modisLstStMap.get(st.id);
      const s2 = s2StMap.get(st.id);
      const airVal =
        typeof e5?.mean === 'number'
          ? e5.mean
          : typeof e5?.temperature_2m_mean === 'number'
            ? e5.temperature_2m_mean
            : null;
      return {
        id: st.id,
        airTemp2mMeanC: airVal !== null ? Number(airVal.toFixed(1)) : null,
        lstDayC:
          typeof ml?.LST_Day_1km_mean === 'number'
            ? Number(ml.LST_Day_1km_mean.toFixed(1))
            : null,
        lstNightC:
          typeof ml?.LST_Night_1km_mean === 'number'
            ? Number(ml.LST_Night_1km_mean.toFixed(1))
            : null,
        ndviMean: s2?.ndviMean ?? null,
        ndmiMean: s2?.ndmiMean ?? null,
      };
    });

    const payload: NationalLiveTelemetryResponse = {
      ok: true,
      season,
      seasonLabel,
      startDate,
      endDate,
      fetchedAt: new Date().toISOString(),
      provinces,
      stations,
    };
    telemetryCache.set(season, { expiresAt: Date.now() + 30 * 60 * 1000, payload });
    return payload;
  })();

  telemetryInFlight.set(season, task);
  try {
    return await task;
  } finally {
    telemetryInFlight.delete(season);
  }
}

export async function fetchNationalAnnualSeries(): Promise<NationalAnnualSeriesResponse> {
  if (annualSeriesCache && annualSeriesCache.expiresAt > Date.now()) {
    return annualSeriesCache.payload;
  }
  if (annualSeriesInFlight) return annualSeriesInFlight;

  const task = (async (): Promise<NationalAnnualSeriesResponse> => {
    const authData = await getGeeAccessToken();
    if (!authData) {
      throw new Error('Identifiants Earth Engine serveur non configurés.');
    }

    const currentYear = new Date().getUTCFullYear();
    const todayStr = new Date().toISOString().slice(0, 10);
    const years = Array.from({ length: currentYear - 2015 + 1 }, (_, i) => 2015 + i);
    const chadBox = buildGeeBboxExpr(CHAD_NATIONAL_BBOX);

    const series = await Promise.all(
      years.map(async (year): Promise<LiveAnnualSeriesItem> => {
        const isCurrentYear = year === currentYear;
        const yearStart = `${year}-01-01`;
        const yearEnd = isCurrentYear ? todayStr : `${year}-12-31`;
        const dryStart = `${year}-03-01`;
        const dryEnd = `${year}-05-31`;
        const wetStart = `${year}-07-01`;
        const wetEnd = isCurrentYear && todayStr < `${year}-10-31` ? todayStr : `${year}-10-31`;

        const [era5, modisDry, modisWet, modisVeg, chirps] = await Promise.all([
          runValueCompute<{ temperature_2m_mean?: number }>(authData, {
            expression: {
              result: '0',
              values: {
                '0': {
                  functionInvocationValue: {
                    functionName: 'Image.reduceRegion',
                    arguments: {
                      image: buildEra5AirTempImageExpr(CHAD_NATIONAL_BBOX, yearStart, yearEnd),
                      reducer: {
                        functionInvocationValue: { functionName: 'Reducer.mean', arguments: {} },
                      },
                      geometry: chadBox,
                      scale: { constantValue: 25000 },
                      bestEffort: { constantValue: true },
                    },
                  },
                },
              },
            },
          }),
          runValueCompute<{ LST_Day_1km_mean?: number }>(authData, {
            expression: {
              result: '0',
              values: {
                '0': {
                  functionInvocationValue: {
                    functionName: 'Image.reduceRegion',
                    arguments: {
                      image: buildModisLstDayNightImageExpr(CHAD_NATIONAL_BBOX, dryStart, dryEnd),
                      reducer: {
                        functionInvocationValue: { functionName: 'Reducer.mean', arguments: {} },
                      },
                      geometry: chadBox,
                      scale: { constantValue: 10000 },
                      bestEffort: { constantValue: true },
                    },
                  },
                },
              },
            },
          }),
          runValueCompute<{ LST_Day_1km_mean?: number }>(authData, {
            expression: {
              result: '0',
              values: {
                '0': {
                  functionInvocationValue: {
                    functionName: 'Image.reduceRegion',
                    arguments: {
                      image: buildModisLstDayNightImageExpr(CHAD_NATIONAL_BBOX, wetStart, wetEnd),
                      reducer: {
                        functionInvocationValue: { functionName: 'Reducer.mean', arguments: {} },
                      },
                      geometry: chadBox,
                      scale: { constantValue: 10000 },
                      bestEffort: { constantValue: true },
                    },
                  },
                },
              },
            },
          }),
          runValueCompute<{ NDVI_mean?: number; EVI_mean?: number }>(authData, {
            expression: {
              result: '0',
              values: {
                '0': {
                  functionInvocationValue: {
                    functionName: 'Image.reduceRegion',
                    arguments: {
                      image: buildModisNdviEviImageExpr(CHAD_NATIONAL_BBOX, yearStart, yearEnd),
                      reducer: {
                        functionInvocationValue: { functionName: 'Reducer.mean', arguments: {} },
                      },
                      geometry: chadBox,
                      scale: { constantValue: 10000 },
                      bestEffort: { constantValue: true },
                    },
                  },
                },
              },
            },
          }),
          runValueCompute<{ precipitation_sum?: number }>(authData, {
            expression: {
              result: '0',
              values: {
                '0': {
                  functionInvocationValue: {
                    functionName: 'Image.reduceRegion',
                    arguments: {
                      image: {
                        functionInvocationValue: {
                          functionName: 'ImageCollection.reduce',
                          arguments: {
                            collection: buildGeeFilteredCollectionExpr({
                              collectionId: 'UCSB-CHG/CHIRPS/DAILY',
                              bbox: CHAD_NATIONAL_BBOX,
                              startDate: yearStart,
                              endDate: yearEnd,
                            }),
                            reducer: {
                              functionInvocationValue: { functionName: 'Reducer.sum', arguments: {} },
                            },
                          },
                        },
                      },
                      reducer: {
                        functionInvocationValue: { functionName: 'Reducer.mean', arguments: {} },
                      },
                      geometry: chadBox,
                      scale: { constantValue: 20000 },
                      bestEffort: { constantValue: true },
                    },
                  },
                },
              },
            },
          }),
        ]);

        return {
          year,
          incompleteYear: isCurrentYear,
          airTempMeanC: Number((era5.temperature_2m_mean ?? 0).toFixed(1)),
          lstDryMeanC: Number((modisDry.LST_Day_1km_mean ?? 0).toFixed(1)),
          lstWetMeanC: Number((modisWet.LST_Day_1km_mean ?? 0).toFixed(1)),
          ndviMean: Number((modisVeg.NDVI_mean ?? 0).toFixed(3)),
          eviMean: Number((modisVeg.EVI_mean ?? 0).toFixed(3)),
          chirpsRainMm: Math.round(chirps.precipitation_sum ?? 0),
        };
      })
    );

    const payload: NationalAnnualSeriesResponse = {
      ok: true,
      fetchedAt: new Date().toISOString(),
      series,
    };
    annualSeriesCache = { expiresAt: Date.now() + 60 * 60 * 1000, payload };
    return payload;
  })();

  annualSeriesInFlight = task;
  try {
    return await task;
  } finally {
    annualSeriesInFlight = null;
  }
}

export async function computeLiveRegionLst(params: {
  bbox: [number, number, number, number];
  startDate: string;
  endDate: string;
  collectionId: 'LANDSAT/LC08/C02/T1_L2' | 'LANDSAT/LC09/C02/T1_L2';
}) {
  const authData = await getGeeAccessToken();
  if (!authData) {
    return {
      ok: false as const,
      status: 401,
      error: 'Identifiants GEE serveur manquants.',
    };
  }

  const bboxExpr = buildGeeBboxExpr(params.bbox);
  const filteredLandsat = buildGeeFilteredCollectionExpr({
    collectionId: params.collectionId,
    bbox: params.bbox,
    startDate: params.startDate,
    endDate: params.endDate,
    cloudProperty: 'CLOUD_COVER',
    maxCloudPct: 35,
  });

  const landsatExpr = {
    expression: {
      result: '0',
      values: {
        '0': {
          functionInvocationValue: {
            functionName: 'Image.reduceRegion',
            arguments: {
              image: {
                functionInvocationValue: {
                  functionName: 'Image.subtract',
                  arguments: {
                    image1: {
                      functionInvocationValue: {
                        functionName: 'Image.add',
                        arguments: {
                          image1: {
                            functionInvocationValue: {
                              functionName: 'Image.multiply',
                              arguments: {
                                image1: {
                                  functionInvocationValue: {
                                    functionName: 'Image.select',
                                    arguments: {
                                      input: {
                                        functionInvocationValue: {
                                          functionName: 'ImageCollection.reduce',
                                          arguments: {
                                            collection: filteredLandsat,
                                            reducer: {
                                              functionInvocationValue: {
                                                functionName: 'Reducer.median',
                                                arguments: {},
                                              },
                                            },
                                          },
                                        },
                                      },
                                      bandSelectors: { constantValue: ['ST_B10_median'] },
                                    },
                                  },
                                },
                                image2: {
                                  functionInvocationValue: {
                                    functionName: 'Image.constant',
                                    arguments: { value: { constantValue: 0.00341802 } },
                                  },
                                },
                              },
                            },
                          },
                          image2: {
                            functionInvocationValue: {
                              functionName: 'Image.constant',
                              arguments: { value: { constantValue: 149.0 } },
                            },
                          },
                        },
                      },
                    },
                    image2: {
                      functionInvocationValue: {
                        functionName: 'Image.constant',
                        arguments: { value: { constantValue: 273.15 } },
                      },
                    },
                  },
                },
              },
              reducer: {
                functionInvocationValue: {
                  functionName: 'Reducer.mean',
                  arguments: {},
                },
              },
              geometry: bboxExpr,
              scale: { constantValue: 100 },
              maxPixels: { constantValue: 10000000 },
              bestEffort: { constantValue: true },
              tileScale: { constantValue: 4 },
            },
          },
        },
      },
    },
  };

  try {
    const [landsatRes, era5Res, modisRes] = await Promise.all([
      runValueCompute<{ ST_B10_median?: number | null }>(authData, landsatExpr).catch(() => ({
        ST_B10_median: null,
      })),
      runValueCompute<{ temperature_2m_mean?: number | null }>(authData, {
        expression: {
          result: '0',
          values: {
            '0': {
              functionInvocationValue: {
                functionName: 'Image.reduceRegion',
                arguments: {
                  image: buildEra5AirTempImageExpr(params.bbox, params.startDate, params.endDate),
                  reducer: {
                    functionInvocationValue: { functionName: 'Reducer.mean', arguments: {} },
                  },
                  geometry: bboxExpr,
                  scale: { constantValue: 11132 },
                  bestEffort: { constantValue: true },
                },
              },
            },
          },
        },
      }).catch(() => ({ temperature_2m_mean: null })),
      runValueCompute<{ LST_Day_1km_mean?: number | null; LST_Night_1km_mean?: number | null }>(
        authData,
        {
          expression: {
            result: '0',
            values: {
              '0': {
                functionInvocationValue: {
                  functionName: 'Image.reduceRegion',
                  arguments: {
                    image: buildModisLstDayNightImageExpr(
                      params.bbox,
                      params.startDate,
                      params.endDate
                    ),
                    reducer: {
                      functionInvocationValue: { functionName: 'Reducer.mean', arguments: {} },
                    },
                    geometry: bboxExpr,
                    scale: { constantValue: 1000 },
                    bestEffort: { constantValue: true },
                  },
                },
              },
            },
          },
        }
      ).catch(() => ({ LST_Day_1km_mean: null, LST_Night_1km_mean: null })),
    ]);

    return {
      ok: true as const,
      collectionId: params.collectionId,
      startDate: params.startDate,
      endDate: params.endDate,
      airTemp2mC:
        typeof era5Res.temperature_2m_mean === 'number'
          ? Number(era5Res.temperature_2m_mean.toFixed(1))
          : null,
      modisLstDayC:
        typeof modisRes.LST_Day_1km_mean === 'number'
          ? Number(modisRes.LST_Day_1km_mean.toFixed(1))
          : null,
      modisLstNightC:
        typeof modisRes.LST_Night_1km_mean === 'number'
          ? Number(modisRes.LST_Night_1km_mean.toFixed(1))
          : null,
      lstMeanCelsius:
        typeof landsatRes.ST_B10_median === 'number'
          ? Number(landsatRes.ST_B10_median.toFixed(1))
          : null,
      nativeResolutionMeters: 100,
      resampledResolutionMeters: 30,
      physicalNote:
        'ERA5-Land mesure l’air ambiant à 2 m sous abri, MODIS LST intègre le cycle 8 jours à 1 km, et Landsat ST_B10 mesure la température radiative instantanée des surfaces exposées au soleil vers 10h30 locales.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erreur Earth Engine';
    return {
      ok: false as const,
      status: 500,
      error: msg,
    };
  }
}

export async function computeLiveRegionNdvi(params: {
  bbox: [number, number, number, number];
  startDate: string;
  endDate: string;
}) {
  const authData = await getGeeAccessToken();
  if (!authData) {
    return {
      ok: false as const,
      status: 401,
      error: 'Service GEE serveur non configuré.',
    };
  }

  const bboxExpr = buildGeeBboxExpr(params.bbox);
  const expr = {
    expression: {
      result: '0',
      values: {
        '0': {
          functionInvocationValue: {
            functionName: 'Image.reduceRegion',
            arguments: {
              image: buildS2NdviNdmiImageExpr(params.bbox, params.startDate, params.endDate),
              reducer: {
                functionInvocationValue: {
                  functionName: 'Reducer.mean',
                  arguments: {},
                },
              },
              geometry: bboxExpr,
              scale: { constantValue: 100 },
              maxPixels: { constantValue: 10000000 },
              bestEffort: { constantValue: true },
              tileScale: { constantValue: 4 },
            },
          },
        },
      },
    },
  };

  try {
    const data = await runValueCompute<{ nd?: number | null; nd_1?: number | null }>(
      authData,
      expr
    );
    return {
      ok: true as const,
      collectionId: 'COPERNICUS/S2_SR_HARMONIZED',
      ndviMean: typeof data.nd === 'number' ? Number(data.nd.toFixed(4)) : null,
      ndmiMean: typeof data.nd_1 === 'number' ? Number(data.nd_1.toFixed(4)) : null,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Erreur Earth Engine NDVI';
    return {
      ok: false as const,
      status: msg.includes('HTTP 403') ? 403 : 500,
      error: msg,
    };
  }
}

// ============================================================================
// SATELLITE ACQUISITION, SPECTRAL/THERMAL INDEX ENGINE & GEE MAP TILE STREAMING
// ============================================================================

const geeMapTileRegistry = new Map<string, { projectId: string; mapName: string; expiresAt: number }>();

function imgConst(val: number) {
  return {
    functionInvocationValue: {
      functionName: 'Image.constant',
      arguments: { value: { constantValue: val } },
    },
  };
}

function imgSelect(input: unknown, bands: string[]) {
  return {
    functionInvocationValue: {
      functionName: 'Image.select',
      arguments: {
        input,
        bandSelectors: { constantValue: bands },
      },
    },
  };
}

function imgMath(
  fn: 'Image.add' | 'Image.subtract' | 'Image.multiply' | 'Image.divide',
  image1: unknown,
  image2: unknown
) {
  return {
    functionInvocationValue: {
      functionName: fn,
      arguments: { image1, image2 },
    },
  };
}

function buildGeometryExpr(
  bbox: [number, number, number, number],
  polygon?: [number, number][]
) {
  if (polygon && polygon.length >= 3) {
    const first = polygon[0];
    const last = polygon[polygon.length - 1];
    const closedRing =
      first[0] === last[0] && first[1] === last[1] ? polygon : [...polygon, first];
    return {
      functionInvocationValue: {
        functionName: 'GeometryConstructors.Polygon',
        arguments: {
          coords: { constantValue: [closedRing] },
        },
      },
    };
  }
  return buildGeeBboxExpr(bbox);
}

function buildAcquisitionImageAndCollection(params: AcquireIndexRequest): {
  collectionId: string;
  collectionExpr: unknown | null;
  rawImageExpr: unknown;
  isVisualRgb: boolean;
  isDiscreteWorldCover: boolean;
  statsScale: number;
  statBandHint: string;
} {
  const { bbox, polygon, sensorId, indexId, startDate, endDate, maxCloudPct = 35 } = params;
  const geomExpr = buildGeometryExpr(bbox, polygon);

  const buildFilteredByGeom = (collectionId: string, cloudProperty?: string) => {
    const filters: unknown[] = [
      {
        functionInvocationValue: {
          functionName: 'Filter.intersects',
          arguments: {
            leftField: { constantValue: '.geo' },
            rightValue: geomExpr,
          },
        },
      },
      {
        functionInvocationValue: {
          functionName: 'Filter.dateRangeContains',
          arguments: {
            leftValue: {
              functionInvocationValue: {
                functionName: 'DateRange',
                arguments: {
                  start: { constantValue: startDate },
                  end: { constantValue: endDate },
                },
              },
            },
            rightField: { constantValue: 'system:time_start' },
          },
        },
      },
    ];
    if (cloudProperty) {
      filters.push({
        functionInvocationValue: {
          functionName: 'Filter.lt',
          arguments: {
            leftField: { constantValue: cloudProperty },
            rightValue: { constantValue: maxCloudPct },
          },
        },
      });
    }
    return {
      functionInvocationValue: {
        functionName: 'Collection.filter',
        arguments: {
          collection: {
            functionInvocationValue: {
              functionName: 'ImageCollection.load',
              arguments: { id: { constantValue: collectionId } },
            },
          },
          filter: {
            functionInvocationValue: {
              functionName: 'Filter.and',
              arguments: { filters: { arrayValue: { values: filters } } },
            },
          },
        },
      },
    };
  };

  if (sensorId === 'WORLDCOVER' || indexId === 'WORLDCOVER_MAP') {
    const collectionId = 'ESA/WorldCover/v200';
    const raw = imgSelect(
      {
        functionInvocationValue: {
          functionName: 'ImageCollection.mosaic',
          arguments: {
            collection: {
              functionInvocationValue: {
                functionName: 'ImageCollection.load',
                arguments: { id: { constantValue: collectionId } },
              },
            },
          },
        },
      },
      ['Map']
    );
    return {
      collectionId,
      collectionExpr: null,
      rawImageExpr: raw,
      isVisualRgb: false,
      isDiscreteWorldCover: true,
      statsScale: 100,
      statBandHint: 'Map',
    };
  }

  if (sensorId === 'ERA5_AIR' || indexId === 'AIR_2M') {
    const collectionId = 'ECMWF/ERA5_LAND/DAILY_AGGR';
    const colExpr = buildFilteredByGeom(collectionId);
    const meanImg = {
      functionInvocationValue: {
        functionName: 'ImageCollection.reduce',
        arguments: {
          collection: colExpr,
          reducer: { functionInvocationValue: { functionName: 'Reducer.mean', arguments: {} } },
        },
      },
    };
    const airC = imgMath('Image.subtract', imgSelect(meanImg, ['temperature_2m_mean']), imgConst(273.15));
    return {
      collectionId,
      collectionExpr: colExpr,
      rawImageExpr: airC,
      isVisualRgb: false,
      isDiscreteWorldCover: false,
      statsScale: 11132,
      statBandHint: 'temperature_2m_mean',
    };
  }

  if (sensorId === 'MODIS_LST') {
    const collectionId = 'MODIS/061/MOD11A2';
    const colExpr = buildFilteredByGeom(collectionId);
    const meanImg = {
      functionInvocationValue: {
        functionName: 'ImageCollection.reduce',
        arguments: {
          collection: colExpr,
          reducer: { functionInvocationValue: { functionName: 'Reducer.mean', arguments: {} } },
        },
      },
    };
    const lstC = imgMath(
      'Image.subtract',
      imgMath('Image.multiply', imgSelect(meanImg, ['LST_Day_1km_mean']), imgConst(0.02)),
      imgConst(273.15)
    );
    return {
      collectionId,
      collectionExpr: colExpr,
      rawImageExpr: lstC,
      isVisualRgb: false,
      isDiscreteWorldCover: false,
      statsScale: 1000,
      statBandHint: 'LST_Day_1km_mean',
    };
  }

  const isLandsat = sensorId === 'LANDSAT_8' || sensorId === 'LANDSAT_9';
  const collectionId =
    sensorId === 'LANDSAT_8'
      ? 'LANDSAT/LC08/C02/T1_L2'
      : sensorId === 'LANDSAT_9'
        ? 'LANDSAT/LC09/C02/T1_L2'
        : 'COPERNICUS/S2_SR_HARMONIZED';
  const cloudProp = isLandsat ? 'CLOUD_COVER' : 'CLOUDY_PIXEL_PERCENTAGE';
  const colExpr = buildFilteredByGeom(collectionId, cloudProp);
  const medianImg = {
    functionInvocationValue: {
      functionName: 'ImageCollection.reduce',
      arguments: {
        collection: colExpr,
        reducer: { functionInvocationValue: { functionName: 'Reducer.median', arguments: {} } },
      },
    },
  };

  if (isLandsat && indexId === 'LST') {
    const lstC = imgMath(
      'Image.subtract',
      imgMath(
        'Image.add',
        imgMath('Image.multiply', imgSelect(medianImg, ['ST_B10_median']), imgConst(0.00341802)),
        imgConst(149.0)
      ),
      imgConst(273.15)
    );
    return {
      collectionId,
      collectionExpr: colExpr,
      rawImageExpr: lstC,
      isVisualRgb: false,
      isDiscreteWorldCover: false,
      statsScale: 100,
      statBandHint: 'ST_B10_median',
    };
  }

  const bBlue = isLandsat ? 'SR_B2_median' : 'B2_median';
  const bGreen = isLandsat ? 'SR_B3_median' : 'B3_median';
  const bRed = isLandsat ? 'SR_B4_median' : 'B4_median';
  const bNir = isLandsat ? 'SR_B5_median' : 'B8_median';
  const bSwir = isLandsat ? 'SR_B6_median' : 'B11_median';
  const statsScale = isLandsat ? 60 : 30;

  const toReflectance = (bandName: string) =>
    isLandsat
      ? imgMath('Image.add', imgMath('Image.multiply', imgSelect(medianImg, [bandName]), imgConst(0.0000275)), imgConst(-0.2))
      : imgMath('Image.multiply', imgSelect(medianImg, [bandName]), imgConst(0.0001));

  if (indexId === 'RGB_TRUE') {
    const rgb = imgSelect(
      imgMath(
        'Image.add',
        imgMath(
          'Image.multiply',
          imgSelect(medianImg, [bRed, bGreen, bBlue]),
          imgConst(isLandsat ? 0.0000275 : 0.0001)
        ),
        imgConst(isLandsat ? -0.2 : 0)
      ),
      [bRed, bGreen, bBlue]
    );
    return {
      collectionId,
      collectionExpr: colExpr,
      rawImageExpr: rgb,
      isVisualRgb: true,
      isDiscreteWorldCover: false,
      statsScale,
      statBandHint: bRed,
    };
  }

  if (indexId === 'NDVI' || indexId === 'NDWI' || indexId === 'NDMI' || indexId === 'NDBI') {
    const pair =
      indexId === 'NDVI'
        ? [bNir, bRed]
        : indexId === 'NDWI'
          ? [bGreen, bNir]
          : indexId === 'NDMI'
            ? [bNir, bSwir]
            : [bSwir, bNir];
    return {
      collectionId,
      collectionExpr: colExpr,
      rawImageExpr: {
        functionInvocationValue: {
          functionName: 'Image.normalizedDifference',
          arguments: {
            input: medianImg,
            bandNames: { constantValue: pair },
          },
        },
      },
      isVisualRgb: false,
      isDiscreteWorldCover: false,
      statsScale,
      statBandHint: 'nd',
    };
  }

  const nirRefl = toReflectance(bNir);
  const redRefl = toReflectance(bRed);
  const blueRefl = toReflectance(bBlue);
  const swirRefl = toReflectance(bSwir);

  if (indexId === 'SAVI') {
    // 1.5 * (NIR - RED) / (NIR + RED + 0.5)
    const num = imgMath('Image.multiply', imgMath('Image.subtract', nirRefl, redRefl), imgConst(1.5));
    const den = imgMath('Image.add', imgMath('Image.add', nirRefl, redRefl), imgConst(0.5));
    return {
      collectionId,
      collectionExpr: colExpr,
      rawImageExpr: imgMath('Image.divide', num, den),
      isVisualRgb: false,
      isDiscreteWorldCover: false,
      statsScale,
      statBandHint: bNir,
    };
  }

  if (indexId === 'EVI') {
    // 2.5 * (NIR - RED) / (NIR + 6*RED - 7.5*BLUE + 1)
    const num = imgMath('Image.multiply', imgMath('Image.subtract', nirRefl, redRefl), imgConst(2.5));
    const sixRed = imgMath('Image.multiply', redRefl, imgConst(6.0));
    const sevenBlue = imgMath('Image.multiply', blueRefl, imgConst(7.5));
    const den = imgMath(
      'Image.add',
      imgMath('Image.subtract', imgMath('Image.add', nirRefl, sixRed), sevenBlue),
      imgConst(1.0)
    );
    return {
      collectionId,
      collectionExpr: colExpr,
      rawImageExpr: imgMath('Image.divide', num, den),
      isVisualRgb: false,
      isDiscreteWorldCover: false,
      statsScale,
      statBandHint: bNir,
    };
  }

  // BSI: ((SWIR + RED) - (NIR + BLUE)) / ((SWIR + RED) + (NIR + BLUE))
  const a = imgMath('Image.add', swirRefl, redRefl);
  const b = imgMath('Image.add', nirRefl, blueRefl);
  return {
    collectionId,
    collectionExpr: colExpr,
    rawImageExpr: imgMath('Image.divide', imgMath('Image.subtract', a, b), imgMath('Image.add', a, b)),
    isVisualRgb: false,
    isDiscreteWorldCover: false,
    statsScale,
    statBandHint: bSwir,
  };
}

export async function acquireZoneIndexLayer(
  params: AcquireIndexRequest
): Promise<AcquiredIndexLayerResponse | { ok: false; error: string }> {
  const authData = await getGeeAccessToken();
  if (!authData) {
    return { ok: false, error: 'Service GEE serveur non configuré.' };
  }

  const indexSpec =
    SATELLITE_INDEX_CATALOG.find((x) => x.id === params.indexId) || SATELLITE_INDEX_CATALOG[0];
  const paletteId = params.paletteId || indexSpec.defaultPalette;
  const paletteSpec = SYMBOLOGY_PALETTES[paletteId] || SYMBOLOGY_PALETTES.vegetation_sahel;
  const visMin = typeof params.visMin === 'number' ? params.visMin : indexSpec.defaultMin;
  const visMax = typeof params.visMax === 'number' ? params.visMax : indexSpec.defaultMax;

  const {
    collectionId,
    collectionExpr,
    rawImageExpr,
    isVisualRgb,
    isDiscreteWorldCover,
    statsScale,
  } = buildAcquisitionImageAndCollection(params);

  const geomExpr = buildGeometryExpr(params.bbox, params.polygon);
  const clippedExpr = {
    functionInvocationValue: {
      functionName: 'Image.clip',
      arguments: {
        input: rawImageExpr,
        geometry: geomExpr,
      },
    },
  };

  let visualizeArgs: Record<string, unknown>;
  if (isVisualRgb) {
    visualizeArgs = {
      image: clippedExpr,
      min: { constantValue: [visMin, visMin, visMin] },
      max: { constantValue: [visMax, visMax, visMax] },
    };
  } else if (isDiscreteWorldCover) {
    visualizeArgs = {
      image: clippedExpr,
      min: { constantValue: [10] },
      max: { constantValue: [100] },
      palette: {
        constantValue: [
          '006400', 'ffbb22', 'ffff4c', 'f096ff', 'fa0000',
          'b4b4b4', 'f0f0f0', '0064c8', '0096a0', '00cf75', 'fae6a0',
        ],
      },
    };
  } else {
    visualizeArgs = {
      image: clippedExpr,
      min: { constantValue: [visMin] },
      max: { constantValue: [visMax] },
      palette: {
        constantValue: paletteSpec.colors.map((c) => c.replace('#', '')),
      },
    };
  }

  const mapCreateBody = {
    fileFormat: 'PNG',
    expression: {
      result: '0',
      values: {
        '0': {
          functionInvocationValue: {
            functionName: 'Image.visualize',
            arguments: visualizeArgs,
          },
        },
      },
    },
  };

  const buildStatsReduceExpr = (reducerName: 'Reducer.mean' | 'Reducer.minMax' | 'Reducer.stdDev') => ({
    expression: {
      result: '0',
      values: {
        '0': {
          functionInvocationValue: {
            functionName: 'Image.reduceRegion',
            arguments: {
              image: rawImageExpr,
              reducer: {
                functionInvocationValue: { functionName: reducerName, arguments: {} },
              },
              geometry: geomExpr,
              scale: { constantValue: statsScale },
              maxPixels: { constantValue: 10000000 },
              bestEffort: { constantValue: true },
              tileScale: { constantValue: 4 },
            },
          },
        },
      },
    },
  });

  const sceneCountExpr = collectionExpr
    ? {
        expression: {
          result: '0',
          values: {
            '0': {
              functionInvocationValue: {
                functionName: 'Collection.size',
                arguments: { collection: collectionExpr },
              },
            },
          },
        },
      }
    : null;

  try {
    const sceneCount = sceneCountExpr
      ? await runValueCompute<number>(authData, sceneCountExpr).catch(() => 0)
      : 1;

    if (sceneCountExpr && sceneCount === 0) {
      return {
        ok: false,
        error: `Aucune scène satellitaire sans nuages disponible dans ${collectionId} entre le ${params.startDate} et le ${params.endDate} (seuil nuageux ${params.maxCloudPct ?? 35} %). Élargissez la fenêtre temporelle ou augmentez le seuil nuageux.`,
      };
    }

    const mapPromise = fetch(
      `https://earthengine.googleapis.com/v1/projects/${encodeURIComponent(authData.projectId)}/maps`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authData.token}`,
          'Content-Type': 'application/json',
          'x-goog-user-project': authData.projectId,
        },
        body: JSON.stringify(mapCreateBody),
      }
    ).then(async (r) => {
      const txt = await r.text();
      if (!r.ok) throw new Error(`Création carte GEE HTTP ${r.status}: ${txt.slice(0, 220)}`);
      return JSON.parse(txt) as { name: string };
    });

    const [mapRes, meanDict, minMaxDict, stdDict] = await Promise.all([
      mapPromise,
      runValueCompute<Record<string, number | null>>(authData, buildStatsReduceExpr('Reducer.mean')).catch(() => ({})),
      runValueCompute<Record<string, number | null>>(authData, buildStatsReduceExpr('Reducer.minMax')).catch(() => ({})),
      runValueCompute<Record<string, number | null>>(authData, buildStatsReduceExpr('Reducer.stdDev')).catch(() => ({})),
    ]);

    const firstNum = (obj: Record<string, number | null>, keyHint?: string): number | null => {
      const entries = Object.entries(obj || {}).filter(([, v]) => typeof v === 'number' && Number.isFinite(v));
      if (entries.length === 0) return null;
      if (keyHint) {
        const match = entries.find(([k]) => k.includes(keyHint));
        if (match) return match[1] as number;
      }
      return entries[0][1] as number;
    };

    const decimals = params.indexId === 'LST' || params.indexId === 'AIR_2M' ? 1 : 3;
    const rawMean = firstNum(meanDict);
    const rawMin = firstNum(minMaxDict, '_min') ?? firstNum(minMaxDict);
    const rawMax = firstNum(minMaxDict, '_max');
    const rawStd = firstNum(stdDict);

    const tileKey = `gee_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    geeMapTileRegistry.set(tileKey, {
      projectId: authData.projectId,
      mapName: mapRes.name,
      expiresAt: Date.now() + 2 * 60 * 60 * 1000,
    });
    if (geeMapTileRegistry.size > 120) {
      const oldest = geeMapTileRegistry.keys().next().value;
      if (oldest) geeMapTileRegistry.delete(oldest);
    }

    return {
      ok: true,
      tileKey,
      tileUrlTemplate: `/api/gee/map-tile/${tileKey}/{z}/{x}/{y}`,
      zoneName: params.zoneName,
      bbox: params.bbox,
      polygon: params.polygon,
      sensorId: params.sensorId,
      collectionId,
      indexId: params.indexId,
      indexName: indexSpec.name,
      formula: indexSpec.formula,
      unit: indexSpec.unit,
      startDate: params.startDate,
      endDate: params.endDate,
      maxCloudPct: params.maxCloudPct ?? 35,
      paletteId,
      paletteColors: paletteSpec.colors,
      visMin,
      visMax,
      classes: indexSpec.classes,
      stats: {
        sceneCount: typeof sceneCount === 'number' ? sceneCount : 0,
        mean: rawMean !== null ? Number(rawMean.toFixed(decimals)) : null,
        min: rawMin !== null ? Number(rawMin.toFixed(decimals)) : null,
        max: rawMax !== null ? Number(rawMax.toFixed(decimals)) : null,
        stdDev: rawStd !== null ? Number(rawStd.toFixed(decimals)) : null,
      },
      fetchedAt: new Date().toISOString(),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Erreur lors du calcul satellitaire GEE.',
    };
  }
}

export async function fetchGeeMapTile(
  tileKey: string,
  z: number,
  x: number,
  y: number
): Promise<{ status: number; contentType: string; buffer: Buffer } | null> {
  const entry = geeMapTileRegistry.get(tileKey);
  if (!entry || entry.expiresAt < Date.now()) {
    return null;
  }
  const tileUrl = `https://earthengine.googleapis.com/v1/${entry.mapName}/tiles/${z}/${x}/${y}`;
  const resp = await fetch(tileUrl);
  if (!resp.ok) {
    return {
      status: resp.status,
      contentType: 'text/plain',
      buffer: Buffer.from(`Tile upstream error ${resp.status}`),
    };
  }
  const arr = await resp.arrayBuffer();
  return {
    status: 200,
    contentType: resp.headers.get('content-type') || 'image/png',
    buffer: Buffer.from(arr),
  };
}

