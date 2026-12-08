import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { z } from 'zod';
import {
  GEE_OFFICIAL_COLLECTIONS,
  SeasonMode,
  acquireZoneIndexLayer,
  checkGeeStatus,
  computeLiveRegionLst,
  computeLiveRegionNdvi,
  fetchGeeMapTile,
  fetchNationalAnnualSeries,
  fetchNationalLiveTelemetry,
  probePublicCollectionAsset,
  verifyAllOfficialCollections,
} from './src/server/geeService.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: '1mb' }));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'tchad-cool-api',
    timestamp: new Date().toISOString(),
  });
});

// GEE connection status & authentication readiness
app.get('/api/gee/status', async (_req, res) => {
  try {
    const status = await checkGeeStatus();
    res.json(status);
  } catch (error) {
    console.error('GEE status error:', error);
    res.status(500).json({ error: 'Impossible de vérifier le statut Earth Engine.' });
  }
});

// Official GEE collections catalog
app.get('/api/gee/collections', (_req, res) => {
  res.json({
    count: GEE_OFFICIAL_COLLECTIONS.length,
    collections: GEE_OFFICIAL_COLLECTIONS,
  });
});

// Live national & provincial GEE telemetry (ERA5-Land, MODIS LST, Sentinel-2, WorldCover)
app.get('/api/gee/national-telemetry', async (req, res) => {
  try {
    const rawSeason = String(req.query.season || 'current');
    const season: SeasonMode =
      rawSeason === 'hot_dry' || rawSeason === 'wet' ? rawSeason : 'current';
    const data = await fetchNationalLiveTelemetry(season);
    res.json(data);
  } catch (error) {
    console.error('GEE national-telemetry error:', error);
    res.status(200).json({
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : 'Impossible de charger la télémétrie nationale Earth Engine.',
    });
  }
});

// Live multi-year national climate series (2015 - present)
app.get('/api/gee/national-timeseries', async (_req, res) => {
  try {
    const data = await fetchNationalAnnualSeries();
    res.json(data);
  } catch (error) {
    console.error('GEE national-timeseries error:', error);
    res.status(200).json({
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : 'Impossible de charger la série annuelle Earth Engine.',
    });
  }
});

// Probe all 11 official collections against Earth Engine REST API v1
app.post('/api/gee/verify-all-collections', async (_req, res) => {
  try {
    const results = await verifyAllOfficialCollections();
    res.json({
      verifiedCount: results.filter((r) => r.verifiedLive).length,
      results,
    });
  } catch (error) {
    console.error('GEE verify-all error:', error);
    res.status(500).json({ error: 'Échec de vérification des collections GEE.' });
  }
});

// Probe a specific official collection against Earth Engine API
const ProbeSchema = z.object({
  collectionId: z
    .string()
    .min(3)
    .max(120)
    .regex(/^[A-Za-z0-9_/-]+$/),
});

app.post('/api/gee/probe-collection', async (req, res) => {
  try {
    const parsed = ProbeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Identifiant de collection invalide.' });
    }
    const known = GEE_OFFICIAL_COLLECTIONS.some((c) => c.id === parsed.data.collectionId);
    if (!known) {
      return res.status(400).json({ error: 'Collection non répertoriée dans le catalogue officiel.' });
    }
    const result = await probePublicCollectionAsset(parsed.data.collectionId);
    res.json(result);
  } catch (error) {
    console.error('GEE probe-collection error:', error);
    res.status(500).json({
      verifiedLive: false,
      error: error instanceof Error ? error.message : 'Erreur interne lors de la vérification GEE.',
    });
  }
});

// Live Earth Engine regional Landsat LST computation
const LiveLstSchema = z.object({
  bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  collectionId: z.enum(['LANDSAT/LC08/C02/T1_L2', 'LANDSAT/LC09/C02/T1_L2']),
});

app.post('/api/gee/live-region-lst', async (req, res) => {
  try {
    const parsed = LiveLstSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Paramètres spatiaux ou temporels invalides.' });
    }
    const result = await computeLiveRegionLst(parsed.data);
    if (!result.ok) {
      // Return HTTP 200 with ok:false + upstreamStatus so reverse proxies never replace 403/5xx JSON with an HTML page
      return res.status(200).json({ ...result, upstreamStatus: result.status });
    }
    res.json(result);
  } catch (error) {
    console.error('GEE live-region-lst error:', error);
    res.status(500).json({
      ok: false,
      error: error instanceof Error ? error.message : 'Erreur interne Earth Engine LST.',
    });
  }
});

// Live Earth Engine regional Sentinel-2 NDVI computation
const LiveNdviSchema = z.object({
  bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

app.post('/api/gee/live-region-ndvi', async (req, res) => {
  try {
    const parsed = LiveNdviSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: 'Paramètres spatiaux ou temporels invalides.' });
    }
    const result = await computeLiveRegionNdvi(parsed.data);
    if (!result.ok) {
      // Return HTTP 200 with ok:false + upstreamStatus so reverse proxies never replace 403/5xx JSON with an HTML page
      return res.status(200).json({ ...result, upstreamStatus: result.status });
    }
    res.json(result);
  } catch (error) {
    console.error('GEE live-region-ndvi error:', error);
    res.status(500).json({
      ok: false,
      error: error instanceof Error ? error.message : 'Erreur interne Earth Engine NDVI.',
    });
  }
});

// Acquire satellite data, compute spectral/thermal index, and generate raster tiles for interactive map
const AcquireIndexSchema = z.object({
  zoneName: z.string().min(1).max(140),
  bbox: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  polygon: z.array(z.tuple([z.number(), z.number()])).min(3).max(200).optional(),
  sensorId: z.enum(['S2_SR', 'LANDSAT_9', 'LANDSAT_8', 'MODIS_LST', 'ERA5_AIR', 'WORLDCOVER']),
  indexId: z.enum([
    'NDVI',
    'EVI',
    'SAVI',
    'NDWI',
    'NDMI',
    'NDBI',
    'BSI',
    'LST',
    'AIR_2M',
    'RGB_TRUE',
    'WORLDCOVER_MAP',
  ]),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  maxCloudPct: z.number().min(1).max(100).optional(),
  paletteId: z
    .enum([
      'vegetation_sahel',
      'thermal_inferno',
      'hydro_blues',
      'urban_contrast',
      'viridis_sci',
      'ndvi_rdylgn',
      'worldcover_official',
      'rgb_natural',
    ])
    .optional(),
  visMin: z.number().optional(),
  visMax: z.number().optional(),
});

app.post('/api/gee/acquire-index', async (req, res) => {
  try {
    const parsed = AcquireIndexSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        ok: false,
        error: 'Paramètres d’acquisition satellitaire ou de géométrie invalides.',
      });
    }
    const result = await acquireZoneIndexLayer(parsed.data);
    return res.status(200).json(result);
  } catch (error) {
    console.error('GEE acquire-index error:', error);
    return res.status(200).json({
      ok: false,
      error:
        error instanceof Error
          ? error.message
          : 'Erreur lors de l’acquisition satellitaire Google Earth Engine.',
    });
  }
});

// Proxied PNG tile stream for GEE computed raster overlays
app.get('/api/gee/map-tile/:tileKey/:z/:x/:y', async (req, res) => {
  const { tileKey, z, x, y } = req.params;
  if (!/^gee_[a-z0-9_]+$/.test(tileKey)) {
    return res.status(400).send('Invalid tile key');
  }
  const zi = Number.parseInt(z, 10);
  const xi = Number.parseInt(x, 10);
  const yi = Number.parseInt(y, 10);
  if (!Number.isFinite(zi) || !Number.isFinite(xi) || !Number.isFinite(yi) || zi < 0 || zi > 20) {
    return res.status(400).send('Invalid tile coordinates');
  }
  try {
    const tile = await fetchGeeMapTile(tileKey, zi, xi, yi);
    if (!tile) {
      return res.status(404).send('Tile layer expired');
    }
    res.setHeader('Content-Type', tile.contentType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    return res.status(tile.status).send(tile.buffer);
  } catch (error) {
    console.error('Tile proxy error:', error);
    return res.status(502).send('Tile fetch failed');
  }
});

// Landsat ST_B10 physical calibration calculation endpoint
const LstCalibrationSchema = z.object({
  dnValue: z.number().min(1).max(65535),
  sensor: z.enum(['LANDSAT_8', 'LANDSAT_9']),
  qaMaskApplied: z.boolean().default(true),
});

app.post('/api/compute/lst-calibration', (req, res) => {
  const parsed = LstCalibrationSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Paramètres de calibration thermique invalides.' });
  }
  const { dnValue, sensor, qaMaskApplied } = parsed.data;
  const scale = 0.00341802;
  const offset = 149.0;
  const kelvin = dnValue * scale + offset;
  const celsius = kelvin - 273.15;

  res.json({
    sensor,
    formula: 'LST (K) = ST_B10 × 0.00341802 + 149.0 ; LST (°C) = LST (K) - 273.15',
    dnValue,
    kelvin: Number(kelvin.toFixed(3)),
    celsius: Number(celsius.toFixed(2)),
    qaMaskApplied,
    nativeResolutionMeters: 100,
    resampledResolutionMeters: 30,
    scientificDisclaimer:
      'Température de surface radiative (LST), distincte de la température atmosphérique de l’air à 2 m.',
  });
});

// Spectral indices calculator (Sentinel-2 / Landsat reflectance)
const SpectralSchema = z.object({
  red: z.number().min(0).max(1),
  nir: z.number().min(0).max(1),
  blue: z.number().min(0).max(1),
  swir1: z.number().min(0).max(1),
  soilL: z.number().min(0).max(1).default(0.5),
});

app.post('/api/compute/vegetation-indices', (req, res) => {
  const parsed = SpectralSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: 'Valeurs de réflectance hors domaine [0, 1].' });
  }
  const { red, nir, blue, swir1, soilL } = parsed.data;
  const ndvi = nir + red === 0 ? 0 : (nir - red) / (nir + red);
  const eviDenom = nir + 6 * red - 7.5 * blue + 1;
  const evi = eviDenom === 0 ? 0 : (2.5 * (nir - red)) / eviDenom;
  const savi = nir + red + soilL === 0 ? 0 : ((1 + soilL) * (nir - red)) / (nir + red + soilL);
  const ndmi = nir + swir1 === 0 ? 0 : (nir - swir1) / (nir + swir1);
  const ndviMin = 0.08;
  const ndviMax = 0.72;
  const fvcRaw = Math.pow((ndvi - ndviMin) / (ndviMax - ndviMin), 2);
  const fvc = Math.max(0, Math.min(1, Number.isFinite(fvcRaw) ? fvcRaw : 0));

  res.json({
    ndvi: Number(ndvi.toFixed(4)),
    evi: Number(evi.toFixed(4)),
    savi: Number(savi.toFixed(4)),
    ndmi: Number(ndmi.toFixed(4)),
    vegetationFractionPct: Number((fvc * 100).toFixed(1)),
  });
});

// Ensure unknown /api/* routes and express errors always return JSON instead of HTML
app.use('/api', (_req, res) => {
  res.status(404).json({ ok: false, error: 'Route API introuvable.' });
});

app.use(
  (
    err: unknown,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (req.path.startsWith('/api/')) {
      return res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'Erreur serveur API.',
      });
    }
    return next(err);
  }
);

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TCHAD COOL server running on http://0.0.0.0:${PORT}`);
    // Non-blocking warm-up of current live GEE telemetry & annual series
    fetchNationalLiveTelemetry('current').catch(() => {});
    fetchNationalAnnualSeries().catch(() => {});
  });
}

startServer();
