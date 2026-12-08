import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CheckCircle2, MapPin, ShieldAlert } from 'lucide-react';
import {
  AdminRegion,
  CHAD_REGIONS,
  CHAD_URBAN_SAMPLES,
  UrbanStationSample,
} from '../../data/chadGeography.ts';
import {
  PriorityCriteriaWeights,
  SimulationInput,
  SpatialModelEvaluation,
  VulnerabilityWeights,
  computePrioritySites,
  computeRegionalVulnerability,
  runClimateSimulation,
  runSpatialModels,
} from '../../utils/climateEngines.ts';

export interface ValidationRecord {
  siteId: string;
  validationStatus: 'a_verifier' | 'valide_terrain' | 'non_disponible';
}

interface DecisionModelingProps {
  section: 'vulnerability' | 'priority' | 'ai' | 'simulation';
  selectedProvinceId: string;
  regions?: AdminRegion[];
  stations?: UrbanStationSample[];
  seasonLabel?: string;
  isLiveGee?: boolean;
  siteValidations: Record<string, ValidationRecord['validationStatus']>;
  onUpdateSiteValidation?: (
    site: UrbanStationSample,
    score: number,
    recommendation: string,
    status: ValidationRecord['validationStatus']
  ) => Promise<void>;
}

export function DecisionModelingModules({
  section,
  selectedProvinceId,
  regions = CHAD_REGIONS,
  stations = CHAD_URBAN_SAMPLES,
  seasonLabel = 'Période actuelle',
  isLiveGee = false,
  siteValidations,
  onUpdateSiteValidation,
}: DecisionModelingProps) {
  // Vulnerability weights
  const [vulnWeights, setVulnWeights] = useState<VulnerabilityWeights>({
    hazard: 30,
    exposure: 25,
    sensitivity: 25,
    adaptiveDeficit: 20,
  });

  // Priority criteria weights
  const [prioWeights, setPrioWeights] = useState<PriorityCriteriaWeights>({
    thermal: 25,
    population: 20,
    vegetationDeficit: 20,
    socialProximity: 15,
    waterAndEcology: 10,
    tenureFeasibility: 10,
  });
  const [selectedSiteId, setSelectedSiteId] = useState<string>(stations[0]?.id || CHAD_URBAN_SAMPLES[0].id);

  // AI spatial model state
  const [modelId, setModelId] = useState<SpatialModelEvaluation['modelId']>('random_forest_spatial');

  // Simulation state
  const defaultProvince =
    regions.find((r) => r.id === selectedProvinceId) || regions[0];
  const [simScenario, setSimScenario] = useState<SimulationInput['scenarioType']>('ecoles');
  const [simProvinceId, setSimProvinceId] = useState<string>(defaultProvince.id);
  const [simAreaHa, setSimAreaHa] = useState<number>(6.5);
  const [simTreesCount, setSimTreesCount] = useState<number>(1200);
  const [simSpecies, setSimSpecies] = useState<SimulationInput['speciesProfile']>('ombrage_sahelien');
  const [simHorizon, setSimHorizon] = useState<number>(5);

  const vulnResults = useMemo(
    () => computeRegionalVulnerability(regions, vulnWeights),
    [regions, vulnWeights]
  );

  const prioritySites = useMemo(
    () => computePrioritySites(stations, prioWeights),
    [stations, prioWeights]
  );

  const activeSite =
    prioritySites.find((p) => p.sample.id === selectedSiteId) || prioritySites[0];

  const modelEval = useMemo(
    () => runSpatialModels(stations, modelId),
    [stations, modelId]
  );

  const simProvince =
    regions.find((r) => r.id === simProvinceId) || regions[0];
  const simOutput = useMemo(
    () =>
      runClimateSimulation({
        scenarioType: simScenario,
        province: simProvince,
        areaHa: simAreaHa,
        treesCount: simTreesCount,
        speciesProfile: simSpecies,
        horizonYears: simHorizon,
      }),
    [simScenario, simProvince, simAreaHa, simTreesCount, simSpecies, simHorizon]
  );

  if (section === 'vulnerability') {
    const totalW =
      vulnWeights.hazard +
        vulnWeights.exposure +
        vulnWeights.sensitivity +
        vulnWeights.adaptiveDeficit || 1;

    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 p-5 rounded-xl border border-[#DCE4DF] dark:border-[#21332E] bg-white dark:bg-[#131F1C] space-y-4">
            <h3 className="text-base font-semibold">Pondération de l’indice composite</h3>
            <p className="text-xs text-[#546B64] dark:text-[#9BB2AA]">
              Modèle à 4 composantes (GIEC AR6). Les pondérations sont normalisées à 100 %.
            </p>
            <div className="space-y-3 text-xs">
              {(
                [
                  ['hazard', 'A. Aléa thermique (LST, tendance)'],
                  ['exposure', 'B. Exposition (population, densité urbaine)'],
                  ['sensitivity', 'C. Sensibilité (bâti, déficit végétal)'],
                  ['adaptiveDeficit', 'D. Déficit adaptatif (eau, espaces verts)'],
                ] as const
              ).map(([key, label]) => (
                <div key={key}>
                  <div className="flex justify-between mb-1">
                    <span>{label}</span>
                    <span className="font-mono tabular-nums font-semibold">
                      {Math.round((vulnWeights[key] / totalW) * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={60}
                    value={vulnWeights[key]}
                    onChange={(e) =>
                      setVulnWeights((prev) => ({ ...prev, [key]: Number(e.target.value) }))
                    }
                    className="w-full accent-[#247A58]"
                  />
                </div>
              ))}
            </div>
            <div className="p-3 rounded-lg bg-[#F6F8F7] dark:bg-[#0E1715] text-[11px] text-[#546B64] dark:text-[#9BB2AA] leading-relaxed">
              <strong>Biais et lacunes documentés :</strong> La disponibilité d’un proxy (ex. densité bâtie) ne mesure pas directement la vulnérabilité physiologique des ménages. Les indicateurs socioéconomiques fins par quartier nécessitent des enquêtes locales.
            </div>
          </div>

          <div className="lg:col-span-8 p-5 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold">
                Classement provincial de vulnérabilité thermique ({seasonLabel})
              </h3>
              {isLiveGee && (
                <span className="text-[11px] font-mono text-[#247A58] dark:text-[#83B98A]">
                  Calibré sur flux GEE en direct
                </span>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F5F7F5] dark:bg-[#111C1A] text-[#546B64] dark:text-[#9BB2AA]">
                  <tr>
                    <th className="py-2.5 px-3">Province</th>
                    <th className="py-2.5 px-3 text-right">Aléa</th>
                    <th className="py-2.5 px-3 text-right">Exposition</th>
                    <th className="py-2.5 px-3 text-right">Sensibilité</th>
                    <th className="py-2.5 px-3 text-right">Cap. adaptative</th>
                    <th className="py-2.5 px-3 text-right">Indice (/100)</th>
                    <th className="py-2.5 px-3">Classe</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE4DF] dark:divide-[#243834]">
                  {vulnResults.map((v) => (
                    <tr key={v.region.id}>
                      <td className="py-2 px-3 font-medium">{v.region.name}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{v.hazardScore}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{v.exposureScore}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums">{v.sensitivityScore}</td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-[#247A58]">
                        {v.adaptiveCapacityScore}
                      </td>
                      <td className="py-2 px-3 text-right font-mono tabular-nums font-bold">
                        {v.compositeVulnerability}
                      </td>
                      <td className="py-2 px-3 font-semibold">
                        <span
                          className={
                            v.vulnerabilityClass === 'Critique'
                              ? 'text-[#D9534F]'
                              : v.vulnerabilityClass === 'Élevée'
                                ? 'text-[#F49A38]'
                                : 'text-[#247A58]'
                          }
                        >
                          {v.vulnerabilityClass}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (section === 'priority') {
    const activeStatus = siteValidations[activeSite.sample.id] || 'a_verifier';

    return (
      <div className="space-y-6">
        <div className="p-3.5 rounded-xl border border-[#F49A38]/50 bg-[#F49A38]/10 text-xs flex items-start gap-2.5">
          <ShieldAlert className="w-4 h-4 text-[#F49A38] shrink-0 mt-0.5" />
          <div>
            <strong>Principe de rigueur foncière :</strong> Un sol nu détecté par satellite n’est jamais considéré automatiquement comme disponible pour le reboisement. Toute plantation requiert une validation humaine sur le terrain (statut foncier, réseaux souterrains, usage communautaire).
          </div>
        </div>

        {/* Criteria sliders */}
        <div className="p-4 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623]">
          <div className="text-xs font-semibold mb-3">
            Paramétrage du moteur multicritère (Score 0 à 100)
          </div>
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3 text-xs">
            {(
              [
                ['thermal', 'Intensité thermique'],
                ['population', 'Densité population'],
                ['vegetationDeficit', 'Déficit végétation'],
                ['socialProximity', 'Écoles & santé'],
                ['waterAndEcology', 'Eau & écologie'],
                ['tenureFeasibility', 'Faisabilité & accès'],
              ] as const
            ).map(([k, label]) => (
              <div key={k} className="space-y-1">
                <div className="flex justify-between">
                  <span className="truncate">{label}</span>
                  <span className="font-mono font-semibold">{prioWeights[k]}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={40}
                  value={prioWeights[k]}
                  onChange={(e) =>
                    setPrioWeights((prev) => ({ ...prev, [k]: Number(e.target.value) }))
                  }
                  className="w-full accent-[#247A58]"
                />
              </div>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Site ranking table */}
          <div className="lg:col-span-7 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] overflow-hidden">
            <div className="px-4 py-3 border-b border-[#DCE4DF] dark:border-[#243834] flex items-center justify-between text-sm font-semibold">
              <span>Classement multicritère des sites ({seasonLabel})</span>
              {isLiveGee && (
                <span className="text-[11px] font-mono font-normal text-[#247A58] dark:text-[#83B98A]">
                  GEE en direct
                </span>
              )}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-[#F5F7F5] dark:bg-[#111C1A] text-[#546B64] dark:text-[#9BB2AA]">
                  <tr>
                    <th className="py-2 px-3">Rang / Site</th>
                    <th className="py-2 px-3">Ville</th>
                    <th className="py-2 px-3 text-right">Surf.</th>
                    <th className="py-2 px-3 text-right">Score</th>
                    <th className="py-2 px-3">Validation terrain</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#DCE4DF] dark:divide-[#243834]">
                  {prioritySites.map((item, idx) => {
                    const st = siteValidations[item.sample.id] || 'a_verifier';
                    const isSelected = item.sample.id === activeSite.sample.id;
                    return (
                      <tr
                        key={item.sample.id}
                        onClick={() => setSelectedSiteId(item.sample.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[#247A58]/10'
                            : 'hover:bg-[#F5F7F5]/60 dark:hover:bg-[#1E312D]/40'
                        }`}
                      >
                        <td className="py-2.5 px-3 font-medium">
                          #{idx + 1} · {item.sample.name}
                        </td>
                        <td className="py-2.5 px-3">{item.sample.city}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                          {item.sample.availableAreaHa} ha
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-bold text-[#123D32] dark:text-[#83B98A]">
                          {item.score}
                        </td>
                        <td className="py-2.5 px-3">
                          {st === 'valide_terrain'
                            ? 'Validé terrain'
                            : st === 'non_disponible'
                              ? 'Non disponible'
                              : 'À vérifier'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Detailed Site Sheet */}
          <div className="lg:col-span-5 p-5 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] space-y-4">
            <div>
              <div className="text-xs font-mono text-[#546B64] dark:text-[#9BB2AA]">
                Fiche site · {activeSite.sample.city} · {activeSite.sample.lat.toFixed(4)}°N,{' '}
                {activeSite.sample.lng.toFixed(4)}°E
              </div>
              <h3 className="text-base font-semibold mt-0.5">{activeSite.sample.name}</h3>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <div className="p-2.5 rounded-lg bg-[#F5F7F5] dark:bg-[#111C1A]">
                <div className="text-[#546B64] dark:text-[#9BB2AA]">Score priorité</div>
                <div className="text-lg font-bold font-mono tabular-nums text-[#247A58]">
                  {activeSite.score} / 100
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#F5F7F5] dark:bg-[#111C1A]">
                <div className="text-[#546B64] dark:text-[#9BB2AA]">Superficie</div>
                <div className="text-lg font-bold font-mono tabular-nums">
                  {activeSite.sample.availableAreaHa} ha
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#F5F7F5] dark:bg-[#111C1A]">
                <div className="text-[#546B64] dark:text-[#9BB2AA]">Confiance</div>
                <div className="text-sm font-semibold mt-1">{activeSite.confidenceLabel}</div>
              </div>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="font-semibold">Justification des critères</div>
              <p className="text-[#546B64] dark:text-[#A9BEB7] leading-relaxed">
                {activeSite.justification}
              </p>
              <div className="font-semibold pt-2">Recommandation d’intervention</div>
              <p className="text-[#546B64] dark:text-[#A9BEB7] leading-relaxed">
                {activeSite.recommendation}
              </p>
            </div>

            <div className="pt-2 border-t border-[#DCE4DF] dark:border-[#243834] space-y-2">
              <div className="text-xs font-semibold flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-[#247A58]" />
                Statut de validation humaine sur le terrain
              </div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['a_verifier', 'À vérifier'],
                    ['valide_terrain', 'Validé terrain'],
                    ['non_disponible', 'Foncier non disponible'],
                  ] as const
                ).map(([st, label]) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() =>
                      onUpdateSiteValidation &&
                      onUpdateSiteValidation(
                        activeSite.sample,
                        activeSite.score,
                        activeSite.recommendation,
                        st
                      )
                    }
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                      activeStatus === st
                        ? 'bg-[#123D32] text-white border-[#123D32]'
                        : 'border-[#DCE4DF] dark:border-[#2A403B] hover:bg-[#F5F7F5] dark:hover:bg-[#1E312D]'
                    }`}
                  >
                    {st === 'valide_terrain' && activeStatus === st && (
                      <CheckCircle2 className="w-3 h-3 inline mr-1" />
                    )}
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (section === 'ai') {
    const minObs = Math.floor(
      Math.min(...modelEval.predictions.map((p) => Math.min(p.observedLstC, p.predictedLstC)), 24) - 2
    );
    const maxObs = Math.ceil(
      Math.max(...modelEval.predictions.map((p) => Math.max(p.observedLstC, p.predictedLstC)), 48) + 2
    );

    return (
      <div className="space-y-6">
        <div className="p-4 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-semibold">
              Modélisation spatiale &amp; apprentissage statistique (Relation Végétation / LST)
            </h3>
            <p className="text-xs text-[#546B64] dark:text-[#9BB2AA]">
              {modelEval.validationProtocol}
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#F5F7F5] dark:bg-[#111C1A]">
            {(
              [
                ['spatial_ols', 'Régression Spatiale'],
                ['random_forest_spatial', 'Random Forest'],
                ['gradient_boosted', 'Gradient Boosting'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setModelId(id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md ${
                  modelId === id
                    ? 'bg-white dark:bg-[#172623] shadow-sm font-semibold'
                    : 'text-[#546B64] dark:text-[#9BB2AA]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623]">
            <div className="text-xs text-[#546B64] dark:text-[#9BB2AA]">Coefficient R² (Spatial CV)</div>
            <div className="text-2xl font-bold font-mono tabular-nums text-[#247A58] mt-1">
              {modelEval.r2.toFixed(3)}
            </div>
          </div>
          <div className="p-4 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623]">
            <div className="text-xs text-[#546B64] dark:text-[#9BB2AA]">Erreur quadratique RMSE</div>
            <div className="text-2xl font-bold font-mono tabular-nums mt-1">
              {modelEval.rmseCelsius.toFixed(2)} °C
            </div>
          </div>
          <div className="p-4 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623]">
            <div className="text-xs text-[#546B64] dark:text-[#9BB2AA]">Erreur absolue moyenne MAE</div>
            <div className="text-2xl font-bold font-mono tabular-nums mt-1">
              {modelEval.maeCelsius.toFixed(2)} °C
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 p-5 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] space-y-3">
            <h4 className="text-sm font-semibold">
              Observé (GEE MODIS/Landsat) vs Prédit ({modelEval.modelName})
            </h4>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={modelEval.predictions}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#DCE4DF" opacity={0.45} />
                  <XAxis dataKey="siteName" tick={{ fontSize: 10 }} interval={0} angle={-18} textAnchor="end" height={60} />
                  <YAxis domain={[minObs, maxObs]} unit="°C" tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar dataKey="observedLstC" name="LST observée (°C)" fill="#D9534F" />
                  <Bar dataKey="predictedLstC" name="LST prédite (°C)" fill="#3298C7" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 p-5 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] space-y-4">
            <h4 className="text-sm font-semibold">Importance des variables explicatives</h4>
            <div className="space-y-3">
              {modelEval.variableImportance.map((vi) => (
                <div key={vi.variable} className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span>{vi.variable}</span>
                    <span className="font-mono font-semibold">{vi.weightPct} %</span>
                  </div>
                  <div className="w-full h-2 rounded bg-[#DCE4DF] dark:bg-[#243834] overflow-hidden">
                    <div
                      className="h-full bg-[#247A58]"
                      style={{ width: `${vi.weightPct}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
            <div className="p-3 rounded-lg bg-[#F5F7F5] dark:bg-[#111C1A] text-[11px] text-[#546B64] dark:text-[#9BB2AA]">
              {modelEval.scientificDisclaimer}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // section === 'simulation'
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 p-5 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] space-y-3 text-xs">
          <h3 className="text-base font-semibold">Paramètres du scénario de végétalisation</h3>

          <div>
            <label className="block font-medium mb-1">Type de scénario</label>
            <select
              value={simScenario}
              onChange={(e) => setSimScenario(e.target.value as SimulationInput['scenarioType'])}
              className="w-full px-3 py-2 rounded-lg border border-[#DCE4DF] dark:border-[#2A403B] bg-[#F5F7F5] dark:bg-[#111C1A]"
            >
              <option value="ecoles">Végétalisation des écoles</option>
              <option value="sante">Végétalisation des établissements sanitaires</option>
              <option value="corridors_verts">Création de corridors verts urbains</option>
              <option value="espaces_publics">Restauration des espaces publics</option>
              <option value="quartiers_vulnerables">Reboisement de quartiers vulnérables</option>
              <option value="periurbain">Restauration des zones périurbaines</option>
            </select>
          </div>

          <div>
            <label className="block font-medium mb-1">Province cible</label>
            <select
              value={simProvinceId}
              onChange={(e) => setSimProvinceId(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-[#DCE4DF] dark:border-[#2A403B] bg-[#F5F7F5] dark:bg-[#111C1A]"
            >
              {regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name} ({r.capital})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-medium mb-1">Profil d’espèces adaptées</label>
            <select
              value={simSpecies}
              onChange={(e) => setSimSpecies(e.target.value as SimulationInput['speciesProfile'])}
              className="w-full px-3 py-2 rounded-lg border border-[#DCE4DF] dark:border-[#2A403B] bg-[#F5F7F5] dark:bg-[#111C1A]"
            >
              <option value="ombrage_sahelien">Ombrage urbain (Neem, Acacia, Balanites)</option>
              <option value="agroforesterie_mixte">Agroforesterie urbaine (Faidherbia, Ziziphus, Karité)</option>
              <option value="ripisylve_humide">Ripisylve fluviale (Caïlcédrat, Manguier, Tamarinier)</option>
            </select>
          </div>

          <div>
            <div className="flex justify-between mb-1">
              <span>Superficie d’intervention</span>
              <span className="font-mono font-semibold">{simAreaHa} ha</span>
            </div>
            <input
              type="range"
              min={0.5}
              max={50}
              step={0.5}
              value={simAreaHa}
              onChange={(e) => setSimAreaHa(Number(e.target.value))}
              className="w-full accent-[#247A58]"
            />
          </div>

          <div>
            <div className="flex justify-between mb-1">
              <span>Nombre d’arbres cibles</span>
              <span className="font-mono font-semibold">{simTreesCount.toLocaleString('fr-FR')}</span>
            </div>
            <input
              type="range"
              min={50}
              max={15000}
              step={50}
              value={simTreesCount}
              onChange={(e) => setSimTreesCount(Number(e.target.value))}
              className="w-full accent-[#247A58]"
            />
          </div>

          <div>
            <div className="flex justify-between mb-1">
              <span>Horizon de croissance</span>
              <span className="font-mono font-semibold">{simHorizon} ans</span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              value={simHorizon}
              onChange={(e) => setSimHorizon(Number(e.target.value))}
              className="w-full accent-[#247A58]"
            />
          </div>
        </div>

        <div className="lg:col-span-7 p-5 rounded-xl border border-[#DCE4DF] dark:border-[#243834] bg-white dark:bg-[#172623] space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold">
              Sorties du simulateur (Résultats simulés, distincts des observations)
            </h3>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-[#F5F7F5] dark:bg-[#111C1A]">
              <div className="text-[#546B64] dark:text-[#9BB2AA]">Bénéficiaires estimés</div>
              <div className="text-lg font-bold font-mono tabular-nums mt-1">
                {simOutput.estimatedBeneficiaries.toLocaleString('fr-FR')} hab.
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#F5F7F5] dark:bg-[#111C1A]">
              <div className="text-[#546B64] dark:text-[#9BB2AA]">Plants requis (+20% marge)</div>
              <div className="text-lg font-bold font-mono tabular-nums mt-1">
                {simOutput.seedlingsWithMortalityBuffer.toLocaleString('fr-FR')}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#F5F7F5] dark:bg-[#111C1A]">
              <div className="text-[#546B64] dark:text-[#9BB2AA]">Besoins en eau (saison sèche)</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#3298C7] mt-1">
                {simOutput.dailyWaterLitersDrySeason.toLocaleString('fr-FR')} L/j
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#F5F7F5] dark:bg-[#111C1A]">
              <div className="text-[#546B64] dark:text-[#9BB2AA]">Coût indicatif total</div>
              <div className="text-lg font-bold font-mono tabular-nums mt-1">
                {(simOutput.estimatedBudgetFcfa / 1000000).toFixed(2)} M FCFA
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#F5F7F5] dark:bg-[#111C1A]">
              <div className="text-[#546B64] dark:text-[#9BB2AA]">Gain couvert végétal simulé</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#247A58] mt-1">
                +{simOutput.projectedCanopyGainPct} %
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#F5F7F5] dark:bg-[#111C1A]">
              <div className="text-[#546B64] dark:text-[#9BB2AA]">Effet LST simulé à {simHorizon} ans</div>
              <div className="text-lg font-bold font-mono tabular-nums text-[#247A58] mt-1">
                {simOutput.isThermalModelApplicable
                  ? `-${simOutput.simulatedLstCoolingRangeC[0]} à -${simOutput.simulatedLstCoolingRangeC[1]} °C`
                  : 'Non quantifiable'}
              </div>
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-[#F49A38]/50 bg-[#F49A38]/10 text-xs leading-relaxed">
            <strong>Transparence scientifique :</strong> {simOutput.caveat} Les valeurs observées de référence pour {simProvince.name} ({seasonLabel}) sont Air 2 m = {simProvince.airTemp2mMeanC} °C, LST jour = {simProvince.lstMeanDryC} °C et NDVI = {simProvince.ndviMean}.
          </div>
        </div>
      </div>
    </div>
  );
}
