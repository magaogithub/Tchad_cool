export type GeeSensorId =
  | 'S2_SR'
  | 'LANDSAT_9'
  | 'LANDSAT_8'
  | 'MODIS_LST'
  | 'ERA5_AIR'
  | 'WORLDCOVER';

export type GeeIndexId =
  | 'NDVI'
  | 'EVI'
  | 'SAVI'
  | 'NDWI'
  | 'NDMI'
  | 'NDBI'
  | 'BSI'
  | 'LST'
  | 'AIR_2M'
  | 'RGB_TRUE'
  | 'WORLDCOVER_MAP';

export type SymbologyPaletteId =
  | 'vegetation_sahel'
  | 'thermal_inferno'
  | 'hydro_blues'
  | 'urban_contrast'
  | 'viridis_sci'
  | 'ndvi_rdylgn'
  | 'worldcover_official'
  | 'rgb_natural';

export interface SymbologyPaletteSpec {
  id: SymbologyPaletteId;
  label: string;
  colors: string[];
}

export interface GeeSensorSpec {
  id: GeeSensorId;
  label: string;
  shortLabel: string;
  collectionId: string;
  resolution: string;
  cadence: string;
  supportsCloudFilter: boolean;
  supportsDates: boolean;
}

export const GEE_SENSORS_CATALOG: GeeSensorSpec[] = [
  {
    id: 'S2_SR',
    label: 'Sentinel-2 MSI (Copernicus)',
    shortLabel: 'Sentinel-2 · 10 m',
    collectionId: 'COPERNICUS/S2_SR_HARMONIZED',
    resolution: '10 m / 20 m',
    cadence: '5 jours',
    supportsCloudFilter: true,
    supportsDates: true,
  },
  {
    id: 'LANDSAT_9',
    label: 'Landsat 9 OLI-2 / TIRS-2',
    shortLabel: 'Landsat 9 · 30 m / 100 m',
    collectionId: 'LANDSAT/LC09/C02/T1_L2',
    resolution: '30 m optique · 100 m thermique',
    cadence: '16 jours',
    supportsCloudFilter: true,
    supportsDates: true,
  },
  {
    id: 'LANDSAT_8',
    label: 'Landsat 8 OLI / TIRS',
    shortLabel: 'Landsat 8 · 30 m / 100 m',
    collectionId: 'LANDSAT/LC08/C02/T1_L2',
    resolution: '30 m optique · 100 m thermique',
    cadence: '16 jours',
    supportsCloudFilter: true,
    supportsDates: true,
  },
  {
    id: 'MODIS_LST',
    label: 'MODIS Terra LST 8-Day',
    shortLabel: 'MODIS LST · 1 km',
    collectionId: 'MODIS/061/MOD11A2',
    resolution: '1000 m',
    cadence: '8 jours',
    supportsCloudFilter: false,
    supportsDates: true,
  },
  {
    id: 'ERA5_AIR',
    label: 'ERA5-Land Air 2 m (ECMWF)',
    shortLabel: 'ERA5-Land · 11 km',
    collectionId: 'ECMWF/ERA5_LAND/DAILY_AGGR',
    resolution: '11 km',
    cadence: 'Quotidien',
    supportsCloudFilter: false,
    supportsDates: true,
  },
  {
    id: 'WORLDCOVER',
    label: 'ESA WorldCover 10 m v200',
    shortLabel: 'WorldCover · 10 m',
    collectionId: 'ESA/WorldCover/v200',
    resolution: '10 m',
    cadence: 'Référence',
    supportsCloudFilter: false,
    supportsDates: false,
  },
];

export const SYMBOLOGY_PALETTES: Record<SymbologyPaletteId, SymbologyPaletteSpec> = {
  vegetation_sahel: {
    id: 'vegetation_sahel',
    label: 'Végétation Sahélienne (Ocre -> Émeraude)',
    colors: ['#8c510a', '#d8b365', '#f6e8c3', '#c7eae5', '#5ab4ac', '#1a9850', '#00441b'],
  },
  ndvi_rdylgn: {
    id: 'ndvi_rdylgn',
    label: 'Biomasse Contrastée (Rouge -> Vert foncé)',
    colors: ['#b2182b', '#ef8a62', '#fddbc7', '#e6f598', '#99d594', '#1b7837', '#00441b'],
  },
  thermal_inferno: {
    id: 'thermal_inferno',
    label: 'Thermique Scientifique (Bleu -> Rouge intense)',
    colors: ['#2c7bb6', '#00a6ca', '#00ccbc', '#f9d057', '#f29e2e', '#e76818', '#d7191c'],
  },
  hydro_blues: {
    id: 'hydro_blues',
    label: 'Hydrologie & Humidité (Aride -> Cyan -> Bleu profond)',
    colors: ['#8c510a', '#dfc27d', '#f5f5f5', '#80cdc1', '#35978f', '#01665e', '#08306b'],
  },
  urban_contrast: {
    id: 'urban_contrast',
    label: 'Minéral & Bâti Urbain (Vert -> Gris -> Ambre)',
    colors: ['#1b7837', '#a6dba0', '#f7f7f7', '#fdb863', '#e66101', '#b2182b'],
  },
  viridis_sci: {
    id: 'viridis_sci',
    label: 'Viridis Scientifique (Perceptuellement uniforme)',
    colors: ['#440154', '#414487', '#2a788e', '#22a884', '#7ad151', '#fde725'],
  },
  worldcover_official: {
    id: 'worldcover_official',
    label: 'Classes ESA WorldCover 10 m',
    colors: ['#006400', '#ffbb22', '#ffff4c', '#f096ff', '#fa0000', '#b4b4b4', '#0064c8'],
  },
  rgb_natural: {
    id: 'rgb_natural',
    label: 'Couleurs Naturelles (R-V-B)',
    colors: ['#1a1a1a', '#7a7a7a', '#efefef'],
  },
};

export interface IndexCatalogItem {
  id: GeeIndexId;
  name: string;
  shortName: string;
  formula: string;
  unit: string;
  description: string;
  supportedSensors: GeeSensorId[];
  defaultMin: number;
  defaultMax: number;
  defaultPalette: SymbologyPaletteId;
  classes: Array<{ label: string; range: string; color: string }>;
}

export const SATELLITE_INDEX_CATALOG: IndexCatalogItem[] = [
  {
    id: 'NDVI',
    name: 'Indice de Végétation Normalisé (NDVI)',
    shortName: 'NDVI',
    formula: '(PIR - Rouge) / (PIR + Rouge)',
    unit: 'Sans dimension',
    description: 'Mesure la vigueur chlorophyllienne et la densité du couvert végétal.',
    supportedSensors: ['S2_SR', 'LANDSAT_9', 'LANDSAT_8'],
    defaultMin: -0.05,
    defaultMax: 0.65,
    defaultPalette: 'vegetation_sahel',
    classes: [
      { label: 'Eau / ombre', range: '< 0.05', color: '#8c510a' },
      { label: 'Sol nu / bâti dense', range: '0.05 à 0.15', color: '#d8b365' },
      { label: 'Végétation clairsemée', range: '0.15 à 0.30', color: '#c7eae5' },
      { label: 'Savane / cultures', range: '0.30 à 0.48', color: '#5ab4ac' },
      { label: 'Couvert arboré dense', range: '> 0.48', color: '#00441b' },
    ],
  },
  {
    id: 'EVI',
    name: 'Indice de Végétation Amélioré (EVI)',
    shortName: 'EVI',
    formula: '2.5 × (PIR - R) / (PIR + 6×R - 7.5×B + 1)',
    unit: 'Sans dimension',
    description: 'Corrige les effets atmosphériques et de fond de sol en zones arborées.',
    supportedSensors: ['S2_SR', 'LANDSAT_9', 'LANDSAT_8'],
    defaultMin: 0.0,
    defaultMax: 0.55,
    defaultPalette: 'ndvi_rdylgn',
    classes: [
      { label: 'Sol minéral', range: '< 0.10', color: '#b2182b' },
      { label: 'Herbacées sèches', range: '0.10 à 0.22', color: '#fddbc7' },
      { label: 'Couvert actif', range: '0.22 à 0.38', color: '#99d594' },
      { label: 'Canopée dense', range: '> 0.38', color: '#00441b' },
    ],
  },
  {
    id: 'SAVI',
    name: 'Indice de Végétation Ajusté au Sol (SAVI)',
    shortName: 'SAVI',
    formula: '1.5 × (PIR - Rouge) / (PIR + Rouge + 0.5)',
    unit: 'Sans dimension',
    description: 'Atténue l’éblouissement des sols clairs sahéliens et sableux.',
    supportedSensors: ['S2_SR', 'LANDSAT_9', 'LANDSAT_8'],
    defaultMin: -0.05,
    defaultMax: 0.55,
    defaultPalette: 'vegetation_sahel',
    classes: [
      { label: 'Sable / bâti minéral', range: '< 0.12', color: '#d8b365' },
      { label: 'Parcellaire mixte', range: '0.12 à 0.28', color: '#f6e8c3' },
      { label: 'Strate arbustive', range: '0.28 à 0.42', color: '#1a9850' },
      { label: 'Boisement sain', range: '> 0.42', color: '#00441b' },
    ],
  },
  {
    id: 'NDWI',
    name: 'Indice d’Eau Normalisé (NDWI McFeeters)',
    shortName: 'NDWI',
    formula: '(Vert - PIR) / (Vert + PIR)',
    unit: 'Sans dimension',
    description: 'Détecte les eaux libres (fleuves Chari, Logone, mares, zones inondables).',
    supportedSensors: ['S2_SR', 'LANDSAT_9', 'LANDSAT_8'],
    defaultMin: -0.5,
    defaultMax: 0.45,
    defaultPalette: 'hydro_blues',
    classes: [
      { label: 'Sol sec / végétation', range: '< -0.15', color: '#8c510a' },
      { label: 'Humidité superficielle', range: '-0.15 à 0.05', color: '#80cdc1' },
      { label: 'Eau peu profonde / turbidité', range: '0.05 à 0.25', color: '#01665e' },
      { label: 'Eau libre permanente', range: '> 0.25', color: '#08306b' },
    ],
  },
  {
    id: 'NDMI',
    name: 'Indice d’Humidité Foliaire (NDMI)',
    shortName: 'NDMI',
    formula: '(PIR - SWIR1) / (PIR + SWIR1)',
    unit: 'Sans dimension',
    description: 'Évalue la teneur en eau de la végétation et le stress hydrique.',
    supportedSensors: ['S2_SR', 'LANDSAT_9', 'LANDSAT_8'],
    defaultMin: -0.35,
    defaultMax: 0.4,
    defaultPalette: 'hydro_blues',
    classes: [
      { label: 'Stress hydrique sévère', range: '< -0.10', color: '#8c510a' },
      { label: 'Stress modéré', range: '-0.10 à 0.08', color: '#f5f5f5' },
      { label: 'Hydratation satisfaisante', range: '0.08 à 0.22', color: '#35978f' },
      { label: 'Zone humide / ripisylve', range: '> 0.22', color: '#08306b' },
    ],
  },
  {
    id: 'NDBI',
    name: 'Indice de Bâti & Imperméabilisation (NDBI)',
    shortName: 'NDBI',
    formula: '(SWIR1 - PIR) / (SWIR1 + PIR)',
    unit: 'Sans dimension',
    description: 'Cartographie les surfaces minérales, toitures et îlots urbanisés.',
    supportedSensors: ['S2_SR', 'LANDSAT_9', 'LANDSAT_8'],
    defaultMin: -0.35,
    defaultMax: 0.35,
    defaultPalette: 'urban_contrast',
    classes: [
      { label: 'Végétation / eau', range: '< -0.10', color: '#1b7837' },
      { label: 'Tissu mixte / cours arborées', range: '-0.10 à 0.05', color: '#f7f7f7' },
      { label: 'Bâti dense / voirie', range: '0.05 à 0.20', color: '#fdb863' },
      { label: 'Surface très minérale', range: '> 0.20', color: '#b2182b' },
    ],
  },
  {
    id: 'BSI',
    name: 'Indice de Sols Nus (BSI)',
    shortName: 'BSI',
    formula: '((SWIR1 + R) - (PIR + B)) / ((SWIR1 + R) + (PIR + B))',
    unit: 'Sans dimension',
    description:
      'Isole les terrains dénudés potentiellement éligibles à la végétalisation (sous réserve foncière).',
    supportedSensors: ['S2_SR', 'LANDSAT_9', 'LANDSAT_8'],
    defaultMin: -0.3,
    defaultMax: 0.4,
    defaultPalette: 'urban_contrast',
    classes: [
      { label: 'Couvert végétal / eau', range: '< -0.05', color: '#1b7837' },
      { label: 'Transition agro-pastorale', range: '-0.05 à 0.12', color: '#f7f7f7' },
      { label: 'Sol nu exposé', range: '0.12 à 0.25', color: '#e66101' },
      { label: 'Latérite / sable vif', range: '> 0.25', color: '#b2182b' },
    ],
  },
  {
    id: 'LST',
    name: 'Température Radiative de Surface (LST)',
    shortName: 'LST',
    formula: 'ST_B10 × 0.00341802 + 149.0 - 273.15 (ou MODIS × 0.02 - 273.15)',
    unit: '°C',
    description: 'Température radiométrique de peau du sol et des toitures exposées.',
    supportedSensors: ['LANDSAT_9', 'LANDSAT_8', 'MODIS_LST'],
    defaultMin: 22,
    defaultMax: 48,
    defaultPalette: 'thermal_inferno',
    classes: [
      { label: 'Îlot frais (eau / parc)', range: '< 28 °C', color: '#2c7bb6' },
      { label: 'Surface tempérée', range: '28 à 34 °C', color: '#00ccbc' },
      { label: 'Chaleur modérée', range: '34 à 40 °C', color: '#f9d057' },
      { label: 'Surchauffe urbaine', range: '40 à 45 °C', color: '#e76818' },
      { label: 'Point chaud extrême', range: '> 45 °C', color: '#d7191c' },
    ],
  },
  {
    id: 'AIR_2M',
    name: 'Température Atmosphérique à 2 m (ERA5-Land)',
    shortName: 'Air 2 m',
    formula: 'temperature_2m (K) - 273.15',
    unit: '°C',
    description: 'Température météorologique moyenne sous abri à 2 m du sol.',
    supportedSensors: ['ERA5_AIR'],
    defaultMin: 20,
    defaultMax: 38,
    defaultPalette: 'thermal_inferno',
    classes: [
      { label: 'Frais', range: '< 24 °C', color: '#2c7bb6' },
      { label: 'Tempéré', range: '24 à 29 °C', color: '#00ccbc' },
      { label: 'Chaud', range: '29 à 34 °C', color: '#f9d057' },
      { label: 'Très chaud', range: '> 34 °C', color: '#d7191c' },
    ],
  },
  {
    id: 'RGB_TRUE',
    name: 'Image Satellite Couleurs Naturelles (R-V-B)',
    shortName: 'RGB True Color',
    formula: 'Composite médian bandes Rouge / Vert / Bleu',
    unit: 'Réflectance',
    description: 'Imagerie optique haute résolution sans nuages pour inspection visuelle du terrain.',
    supportedSensors: ['S2_SR', 'LANDSAT_9', 'LANDSAT_8'],
    defaultMin: 0.03,
    defaultMax: 0.32,
    defaultPalette: 'rgb_natural',
    classes: [{ label: 'Observation optique directe', range: '10 m / 30 m', color: '#247A58' }],
  },
  {
    id: 'WORLDCOVER_MAP',
    name: 'Occupation du Sol 10 m (ESA WorldCover)',
    shortName: 'WorldCover 10 m',
    formula: 'Classification supervisée Sentinel-1/2 (10 m)',
    unit: 'Classes',
    description: 'Cartographie officielle des arbres, cultures, bâti, sols nus et plans d’eau.',
    supportedSensors: ['WORLDCOVER'],
    defaultMin: 10,
    defaultMax: 80,
    defaultPalette: 'worldcover_official',
    classes: [
      { label: 'Couvert arboré (10)', range: 'Classe 10', color: '#006400' },
      { label: 'Arbustes & prairies (20-30)', range: 'Classes 20-30', color: '#ffff4c' },
      { label: 'Cultures (40)', range: 'Classe 40', color: '#f096ff' },
      { label: 'Zones bâties (50)', range: 'Classe 50', color: '#fa0000' },
      { label: 'Sols nus (60)', range: 'Classe 60', color: '#b4b4b4' },
      { label: 'Eaux permanentes (80)', range: 'Classe 80', color: '#0064c8' },
    ],
  },
];

export interface AcquireIndexRequest {
  zoneName: string;
  bbox: [number, number, number, number];
  polygon?: [number, number][];
  sensorId: GeeSensorId;
  indexId: GeeIndexId;
  startDate: string;
  endDate: string;
  maxCloudPct?: number;
  paletteId?: SymbologyPaletteId;
  visMin?: number;
  visMax?: number;
}

export interface AcquiredIndexLayerResponse {
  ok: true;
  tileKey: string;
  tileUrlTemplate: string;
  zoneName: string;
  bbox: [number, number, number, number];
  polygon?: [number, number][];
  sensorId: GeeSensorId;
  collectionId: string;
  indexId: GeeIndexId;
  indexName: string;
  formula: string;
  unit: string;
  startDate: string;
  endDate: string;
  maxCloudPct: number;
  paletteId: SymbologyPaletteId;
  paletteColors: string[];
  visMin: number;
  visMax: number;
  classes: Array<{ label: string; range: string; color: string }>;
  stats: {
    sceneCount: number;
    mean: number | null;
    min: number | null;
    max: number | null;
    stdDev: number | null;
  };
  fetchedAt: string;
}
