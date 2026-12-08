import shp from 'shpjs';

export interface ParsedSpatialZone {
  zoneName: string;
  formatLabel: string;
  featureCount: number;
  vertexCount: number;
  areaKm2: number;
  bbox: [number, number, number, number];
  polygon: [number, number][];
  geojson: {
    type: 'FeatureCollection';
    features: Array<{
      type: 'Feature';
      properties: Record<string, unknown>;
      geometry: { type: string; coordinates: unknown };
    }>;
  };
}

function computeRingAreaKm2(coords: [number, number][]): number {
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

function downsampleRing(ring: [number, number][], maxPoints = 120): [number, number][] {
  if (ring.length <= maxPoints) return ring;
  const step = Math.ceil(ring.length / maxPoints);
  const sampled: [number, number][] = [];
  for (let i = 0; i < ring.length; i += step) {
    sampled.push([Number(ring[i][0].toFixed(6)), Number(ring[i][1].toFixed(6))]);
  }
  const first = sampled[0];
  const last = sampled[sampled.length - 1];
  if (first && last && (first[0] !== last[0] || first[1] !== last[1])) {
    sampled.push(first);
  }
  return sampled;
}

function extractAllPolygonRings(geometry: { type: string; coordinates: unknown } | null): [number, number][][] {
  if (!geometry || !geometry.coordinates) return [];
  const rings: [number, number][][] = [];

  if (geometry.type === 'Polygon') {
    const poly = geometry.coordinates as [number, number][][];
    if (Array.isArray(poly[0]) && poly[0].length >= 3) {
      rings.push(poly[0].map((c) => [Number(c[0]), Number(c[1])]));
    }
  } else if (geometry.type === 'MultiPolygon') {
    const multi = geometry.coordinates as [number, number][][][];
    for (const poly of multi) {
      if (Array.isArray(poly[0]) && poly[0].length >= 3) {
        rings.push(poly[0].map((c) => [Number(c[0]), Number(c[1])]));
      }
    }
  } else if (geometry.type === 'LineString') {
    const line = geometry.coordinates as [number, number][];
    if (line.length >= 3) {
      rings.push(line.map((c) => [Number(c[0]), Number(c[1])]));
    }
  }
  return rings;
}

export async function parseSpatialZoneFiles(fileList: FileList | File[]): Promise<ParsedSpatialZone> {
  const files = Array.from(fileList);
  if (files.length === 0) {
    throw new Error('Aucun fichier sélectionné.');
  }

  const lowerNames = files.map((f) => f.name.toLowerCase());
  const zipFile = files.find((f) => f.name.toLowerCase().endsWith('.zip'));
  const shpFile = files.find((f) => f.name.toLowerCase().endsWith('.shp'));
  const geoJsonFile = files.find(
    (f) => f.name.toLowerCase().endsWith('.geojson') || f.name.toLowerCase().endsWith('.json')
  );

  let rawCollection: {
    type: 'FeatureCollection';
    fileName?: string;
    features: Array<{
      type: 'Feature';
      properties: Record<string, unknown>;
      geometry: { type: string; coordinates: unknown } | null;
    }>;
  };
  let formatLabel = 'GeoJSON';
  let baseTitle = files[0].name.replace(/\.[^.]+$/, '');

  if (zipFile) {
    formatLabel = 'Shapefile (.zip)';
    baseTitle = zipFile.name.replace(/\.zip$/i, '');
    const buf = await zipFile.arrayBuffer();
    const parsed = await shp(buf);
    rawCollection = Array.isArray(parsed) ? parsed[0] : parsed;
  } else if (shpFile) {
    formatLabel = 'Shapefile (.shp)';
    baseTitle = shpFile.name.replace(/\.shp$/i, '');
    const dbfFile = files.find((f) => f.name.toLowerCase().endsWith('.dbf'));
    const prjFile = files.find((f) => f.name.toLowerCase().endsWith('.prj'));
    const cpgFile = files.find((f) => f.name.toLowerCase().endsWith('.cpg'));

    const parsed = await shp({
      shp: await shpFile.arrayBuffer(),
      dbf: dbfFile ? await dbfFile.arrayBuffer() : undefined,
      prj: prjFile ? await prjFile.text() : undefined,
      cpg: cpgFile ? await cpgFile.text() : undefined,
    });
    rawCollection = Array.isArray(parsed) ? parsed[0] : parsed;
  } else if (geoJsonFile) {
    formatLabel = 'GeoJSON';
    baseTitle = geoJsonFile.name.replace(/\.(geo)?json$/i, '');
    const text = await geoJsonFile.text();
    const parsed = JSON.parse(text) as {
      type?: string;
      features?: Array<{
        type: 'Feature';
        properties: Record<string, unknown>;
        geometry: { type: string; coordinates: unknown } | null;
      }>;
      geometry?: { type: string; coordinates: unknown };
      properties?: Record<string, unknown>;
    };

    if (parsed.type === 'FeatureCollection' && Array.isArray(parsed.features)) {
      rawCollection = {
        type: 'FeatureCollection',
        features: parsed.features,
      };
    } else if (parsed.type === 'Feature' && parsed.geometry) {
      rawCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: parsed.properties || {},
            geometry: parsed.geometry,
          },
        ],
      };
    } else if (parsed.type && 'coordinates' in parsed) {
      rawCollection = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: parsed as { type: string; coordinates: unknown },
          },
        ],
      };
    } else {
      throw new Error('Structure GeoJSON non reconnue.');
    }
  } else {
    const extList = lowerNames.join(', ');
    throw new Error(
      `Format non supporté (${extList}). Importez un fichier Shapefile (.zip ou .shp + .dbf/.prj) ou GeoJSON (.geojson, .json).`
    );
  }

  const validFeatures = (rawCollection.features || []).filter(
    (f): f is {
      type: 'Feature';
      properties: Record<string, unknown>;
      geometry: { type: string; coordinates: unknown };
    } => Boolean(f && f.geometry)
  );

  if (validFeatures.length === 0) {
    throw new Error('Aucune géométrie valide trouvée dans ce fichier.');
  }

  const allRings: [number, number][][] = [];
  for (const feat of validFeatures) {
    allRings.push(...extractAllPolygonRings(feat.geometry));
  }

  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  let totalAreaKm2 = 0;
  let primaryRing: [number, number][] = [];
  let maxRingArea = -1;

  if (allRings.length > 0) {
    for (const ring of allRings) {
      const a = computeRingAreaKm2(ring);
      totalAreaKm2 += a;
      if (a > maxRingArea) {
        maxRingArea = a;
        primaryRing = ring;
      }
      for (const [lng, lat] of ring) {
        if (Number.isFinite(lng) && Number.isFinite(lat)) {
          if (lng < minLng) minLng = lng;
          if (lng > maxLng) maxLng = lng;
          if (lat < minLat) minLat = lat;
          if (lat > maxLat) maxLat = lat;
        }
      }
    }
  } else {
    throw new Error(
      'Le shapefile doit contenir au moins un polygone (Polygon ou MultiPolygon) représentant votre zone d’étude.'
    );
  }

  if (!Number.isFinite(minLng) || !Number.isFinite(minLat)) {
    throw new Error('Coordonnées géographiques invalides ou projection non reconnue.');
  }

  const normalizedRing = downsampleRing(primaryRing, 110);
  const firstProps = validFeatures[0]?.properties || {};
  const attrName =
    (typeof firstProps.name === 'string' && firstProps.name) ||
    (typeof firstProps.NAME === 'string' && firstProps.NAME) ||
    (typeof firstProps.nom === 'string' && firstProps.nom) ||
    (typeof firstProps.NOM === 'string' && firstProps.NOM) ||
    baseTitle;

  return {
    zoneName: attrName,
    formatLabel,
    featureCount: validFeatures.length,
    vertexCount: normalizedRing.length,
    areaKm2: Number(totalAreaKm2.toFixed(2)),
    bbox: [
      Number(minLng.toFixed(5)),
      Number(minLat.toFixed(5)),
      Number(maxLng.toFixed(5)),
      Number(maxLat.toFixed(5)),
    ],
    polygon: normalizedRing,
    geojson: {
      type: 'FeatureCollection',
      features: validFeatures,
    },
  };
}
