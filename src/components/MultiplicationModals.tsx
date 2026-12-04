import React, { useState, useMemo, useEffect } from 'react';
import { Scissors, X, Save, BookOpen, Sprout, Clock, CheckCircle2, AlertCircle, Trees, Sparkles, Calendar, AlertTriangle, HelpCircle, ChevronRight, Plus, Layers, Lightbulb, Wrench, ShieldAlert, Check, ExternalLink, Search, Leaf, Trash2 } from 'lucide-react';
import { fb, useFirebaseData } from '../hooks/useFirebaseData';
import { EncyclopediaEntry, Tree, Seedling, ConfigItem, PerpetualTask } from '../db';
import { MultiplicationMethod, MultiplicationRule, METHOD_ICONS_AND_COLORS, MULTIPLICATION_METHODS_GUIDE, MethodDetail, MULTIPLICATION_RULES } from '../data/multiplicationData';
import { v4 as uuidv4 } from 'uuid';
import { JOURNAL_MONTHS } from '../views/Journal';

interface AddMultiplicationModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingEncyclopedia: EncyclopediaEntry[];
  existingTrees: Tree[];
  existingSeedlings: Seedling[];
  onSuccess?: () => void;
  initialRule?: MultiplicationRule;
  initialPlantName?: string;
}

const DEFAULT_INSTRUCTIONS_BY_METHOD: Record<MultiplicationMethod, {
  harvest: string;
  substrate: string;
  care: string;
  followUp: string;
  weeks: number;
  months: number[];
  label: string;
}> = {
  bouture_bois_sec: {
    harvest: 'Prélevez des rameaux vigoureux et sains de l\'année de 20-25 cm de long (taille d\'un crayon), juste sous un nœud.',
    substrate: 'Mélange drainant 50% terreau et 50% sable de rivière, ou directement en jauge de terre légère.',
    care: 'Enfoncez aux 2/3 en ne laissant dépasser que 2 ou 3 bourgeons. Maintenez le substrat frais.',
    followUp: 'Laissez s\'enraciner jusqu\'à l\'automne suivant avant le repiquage définitif.',
    weeks: 6,
    months: [11, 12, 1, 2],
    label: 'Bouture sur bois dormant (hiver)'
  },
  bouture_semi_aoutee: {
    harvest: 'Prélevez des tiges de 10-15 cm dont la base est durcie (lignifiée) mais le sommet encore vert.',
    substrate: 'Godet de terreau fin enrichi de 30% de sable ou perlite.',
    care: 'Supprimez les feuilles de la moitié inférieure. Placez à l\'étouffée (sac plastique ou cloche) à mi-ombre.',
    followUp: 'Hivernez à l\'abri des fortes gelées avant de planter au printemps suivant.',
    weeks: 4,
    months: [8, 9],
    label: 'Bouture semi-aoûtée (fin d\'été)'
  },
  bouture_herpacee: {
    harvest: 'Prélevez des jeunes pousses tendres de printemps de 8 à 10 cm.',
    substrate: 'Terreau léger de semis très bien humidifié.',
    care: 'Gardez à température douce (20°C) à la lumière sans soleil direct.',
    followUp: 'Rempotez dès que les premières racines sortent par les trous du godet.',
    weeks: 3,
    months: [4, 5, 6],
    label: 'Bouture herbacée (printemps)'
  },
  division_touffe: {
    harvest: 'Déterrez la souche avec délicatesse et séparez à la bêche ou au couteau des éclats pourvus de racines saines.',
    substrate: 'Terre meuble enrichie en compost mûr.',
    care: 'Raccourcissez le feuillage d\'un tiers pour limiter l\'évaporation. Arrosez abondamment.',
    followUp: 'Arrosez régulièrement le premier mois jusqu\'à la reprise active.',
    weeks: 3,
    months: [3, 4, 10],
    label: 'Division de souche ou touffe'
  },
  marcottage_couche: {
    harvest: 'Courbez une branche basse et souple de l\'année vers le sol sans la casser.',
    substrate: 'Enterrez une partie médiane à 10 cm dans une tranchée de terre meuble.',
    care: 'Fixez avec un cavalier en laissant le sommet dressé vers le haut avec un tuteur.',
    followUp: 'Coupez le lien avec le pied mère au bout de 6 à 12 mois une fois les racines bien formées.',
    weeks: 8,
    months: [8, 9, 10],
    label: 'Marcottage couché'
  },
  marcottage_aerien: {
    harvest: 'Entaillez légèrement l\'écorce d\'une branche aoûtée sur 2 cm.',
    substrate: 'Entourez l\'entaille d\'un manchon de tourbe ou sphaigne humide maintenu par un film plastique.',
    care: 'Vérifiez que la sphaigne reste toujours humide.',
    followUp: 'Sevrez sous le manchon quand les racines tapissent le plastique.',
    weeks: 10,
    months: [4, 5, 6],
    label: 'Marcottage aérien'
  },
  stolons_drageons: {
    harvest: 'Prélevez un rejet ou un œillet de stolon ayant déjà commencé à émettre des racines.',
    substrate: 'Pleine terre riche et fraîche ou godet de terreau humide.',
    care: 'Sectionnez le lien avec la plante mère après enracinement.',
    followUp: 'Mise en place définitive à l\'automne pour une fructification dès l\'année suivante.',
    weeks: 3,
    months: [7, 8, 9],
    label: 'Stolons & Drageons'
  },
  bouture_racine: {
    harvest: 'Déterrez une racine charnue et prélevez des tronçons de 4-6 cm de longueur.',
    substrate: 'Enterrez à plat sous 3 cm de terreau léger ou terre franche.',
    care: 'Arrosez modérément. Les nouvelles pousses émergent en 3 à 4 semaines.',
    followUp: 'Transplantez les jeunes plants vigoureux à l\'automne.',
    weeks: 4,
    months: [11, 12, 1, 2, 3],
    label: 'Bouture de racine'
  },
  repiquage_gourmands: {
    harvest: 'Prélevez un gourmand vigoureux de 10-15 cm retiré lors de la taille.',
    substrate: 'Verre d\'eau ou godet de terreau très humide.',
    care: 'À l\'ombre douce pendant 5 jours. Les racines sortent en moins d\'une semaine.',
    followUp: 'Plantez directement au potager 10 jours après.',
    weeks: 1,
    months: [6, 7],
    label: 'Bouture de gourmands (tomate)'
  },
  greffage: {
    harvest: 'Prélevez des greffons bien aoûtés en repos végétatif ou prélevez un écusson en sève en été.',
    substrate: 'Porte-greffe sain et vigoureux adapté à votre terrain.',
    care: 'Ajustez les cambiums avec précision, ligaturez fermement au raphia et appliquez du mastic à greffer.',
    followUp: 'Déligaturez dès le débourrement actif pour éviter tout étranglement.',
    weeks: 6,
    months: [3, 4, 8],
    label: 'Greffage (fente, couronne ou écusson)'
  }
};

export function AddMultiplicationModal({
  isOpen,
  onClose,
  existingEncyclopedia,
  existingTrees,
  existingSeedlings,
  onSuccess,
  initialRule,
  initialPlantName
}: AddMultiplicationModalProps) {
  // Build clean, deduplicated and properly capitalized list of existing plants known to user
  const allKnownPlantNames = useMemo(() => {
    const rawNames = [
      ...existingEncyclopedia.map(e => e.name),
      ...existingTrees.map(t => t.species),
      ...existingSeedlings.map(s => s.vegetable)
    ];

    const map = new Map<string, string>(); // lower key -> clean capitalized display name

    for (const raw of rawNames) {
      if (!raw || typeof raw !== 'string' || !raw.trim()) continue;
      const trimmed = raw.trim();
      // Capitalize first letter cleanly
      const cleanName = trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
      const key = cleanName.toLowerCase();

      if (!map.has(key)) {
        map.set(key, cleanName);
      } else {
        const existing = map.get(key)!;
        // Prefer version with capital first letter
        if (cleanName[0] === cleanName[0].toUpperCase() && existing[0] !== existing[0].toUpperCase()) {
          map.set(key, cleanName);
        }
      }
    }

    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, 'fr', { sensitivity: 'base' }));
  }, [existingEncyclopedia, existingTrees, existingSeedlings]);

  const [selectedPlantSource, setSelectedPlantSource] = useState<string>(() => {
    if (initialRule) return initialRule.commonName;
    if (initialPlantName) {
      const match = allKnownPlantNames.find(p => p.toLowerCase() === initialPlantName.toLowerCase());
      if (match) return match;
    }
    return allKnownPlantNames[0] || '__new__';
  });

  const [customPlantName, setCustomPlantName] = useState<string>('');

  useEffect(() => {
    if (initialRule) {
      setSelectedPlantSource(initialRule.commonName);
    } else if (initialPlantName) {
      const match = allKnownPlantNames.find(p => p.toLowerCase() === initialPlantName.toLowerCase());
      if (match) {
        setSelectedPlantSource(match);
      } else {
        setSelectedPlantSource('__new__');
        setCustomPlantName(initialPlantName);
      }
    }
  }, [initialRule, initialPlantName, allKnownPlantNames]);

  const [addToCatalog, setAddToCatalog] = useState<boolean>(true);
  const [catalogCategory, setCatalogCategory] = useState<string>('Arbre fruitier');

  const [method, setMethod] = useState<MultiplicationMethod>(
    initialRule?.method || 'bouture_bois_sec'
  );
  const [optimalMonths, setOptimalMonths] = useState<number[]>(
    initialRule?.optimalMonths || [11, 12, 1, 2]
  );
  const [difficulty, setDifficulty] = useState<'facile' | 'moyen' | 'delicat'>(
    initialRule?.difficulty || 'facile'
  );
  const [rootingWeeks, setRootingWeeks] = useState<number>(
    initialRule?.rootingTimeWeeks || 6
  );
  const [summary, setSummary] = useState<string>(
    initialRule?.summary || 'Multiplication par bouture à réaliser en période de repos végétatif.'
  );

  // Instructions
  const [harvestInstruction, setHarvestInstruction] = useState<string>(
    initialRule?.instructions.harvest || DEFAULT_INSTRUCTIONS_BY_METHOD.bouture_bois_sec.harvest
  );
  const [substrateInstruction, setSubstrateInstruction] = useState<string>(
    initialRule?.instructions.substrate || DEFAULT_INSTRUCTIONS_BY_METHOD.bouture_bois_sec.substrate
  );
  const [careInstruction, setCareInstruction] = useState<string>(
    initialRule?.instructions.care || DEFAULT_INSTRUCTIONS_BY_METHOD.bouture_bois_sec.care
  );
  const [followUpInstruction, setFollowUpInstruction] = useState<string>(
    initialRule?.instructions.followUp || DEFAULT_INSTRUCTIONS_BY_METHOD.bouture_bois_sec.followUp
  );

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  if (!isOpen) return null;

  const plantName = selectedPlantSource === '__new__' ? customPlantName.trim() : selectedPlantSource;
  const isExistingInCatalog = existingEncyclopedia.some(
    e => e.name.toLowerCase().trim() === plantName.toLowerCase().trim()
  );

  // When method changes, fill sensible default instructions if not custom
  const handleMethodChange = (newMethod: MultiplicationMethod) => {
    setMethod(newMethod);
    const defaults = DEFAULT_INSTRUCTIONS_BY_METHOD[newMethod];
    if (defaults) {
      setOptimalMonths(defaults.months);
      setRootingWeeks(defaults.weeks);
      setHarvestInstruction(defaults.harvest);
      setSubstrateInstruction(defaults.substrate);
      setCareInstruction(defaults.care);
      setFollowUpInstruction(defaults.followUp);
      setSummary(`Multiplication par ${defaults.label.toLowerCase()} pour régénérer ou multiplier cette plante.`);
    }
  };

  const toggleMonth = (monthNum: number) => {
    if (optimalMonths.includes(monthNum)) {
      if (optimalMonths.length > 1) {
        setOptimalMonths(optimalMonths.filter(m => m !== monthNum));
      }
    } else {
      setOptimalMonths([...optimalMonths, monthNum].sort((a, b) => a - b));
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!plantName) {
      setFeedback('Veuillez préciser le nom de la plante.');
      return;
    }

    setIsSubmitting(true);
    setFeedback(null);

    try {
      const difficultyLabels = {
        facile: 'Très facile',
        moyen: 'Moyen',
        delicat: 'Délicat'
      };

      const ruleId = initialRule ? initialRule.id : `custom_${uuidv4().slice(0, 8)}`;
      const configId = initialRule?.customConfigId || `cfg_mult_${uuidv4().slice(0, 8)}`;

      // 1. Save or update the custom multiplication rule in config collection
      await fb.put('config', {
        id: configId,
        type: 'custom_multiplication',
        value: plantName,
        attributes: {
          id: ruleId,
          speciesKeywords: [plantName.toLowerCase().trim()],
          commonName: plantName,
          category: catalogCategory === 'Arbre fruitier' ? 'fruitier' : catalogCategory === 'Petits fruits' ? 'petit_fruit' : catalogCategory === 'Aromatique' ? 'aromatique' : 'vivace',
          method,
          methodLabel: DEFAULT_INSTRUCTIONS_BY_METHOD[method]?.label || method,
          optimalMonths,
          possibleMonths: [],
          difficulty,
          difficultyLabel: difficultyLabels[difficulty],
          rootingTimeWeeks: rootingWeeks,
          summary: summary.trim(),
          instructions: {
            harvest: harvestInstruction.trim(),
            substrate: substrateInstruction.trim(),
            care: careInstruction.trim(),
            followUp: followUpInstruction.trim()
          },
          isCustom: true
        }
      });

      // 2. Coherent Catalog Sync: Add to Catalogue des Plantes if requested and not already present
      if (addToCatalog && !isExistingInCatalog) {
        const newEncId = uuidv4();
        await fb.add('encyclopedia', {
          id: newEncId,
          name: plantName,
          category: catalogCategory,
          sowingPeriod: '',
          plantingPeriod: optimalMonths.length > 0 
            ? JOURNAL_MONTHS.find(m => m.value === optimalMonths[0].toString())?.label || 'Printemps'
            : 'Automne / Printemps',
          harvestPeriod: 'Selon la variété',
          exposure: 'Plein soleil',
          waterNeeds: 'Moyen',
          spacing: catalogCategory === 'Arbre fruitier' ? '300' : catalogCategory === 'Petits fruits' ? '120' : '50',
          goodCompanions: [],
          badCompanions: [],
          tips: `Multiplication privilégiée : ${DEFAULT_INSTRUCTIONS_BY_METHOD[method]?.label}. ${summary}`,
          updatedAt: new Date().toISOString()
        });
      }

      setFeedback('✓ Règle de multiplication enregistrée et synchronisée avec succès !');
      setTimeout(() => {
        onSuccess?.();
        onClose();
      }, 1000);
    } catch (err) {
      console.error('Failed to save multiplication rule:', err);
      setFeedback('Erreur lors de l\'enregistrement.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div 
      className="fixed inset-0 z-60 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-3 animate-fade-in"
      onClick={onClose}
    >
      <div 
        className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-xl max-h-[92vh] overflow-y-auto flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 bg-teal-800 text-white flex items-center justify-between sticky top-0 z-10">
          <div className="flex items-center gap-2">
            <Scissors className="w-5 h-5 text-teal-200" />
            <h3 className="font-bold text-sm">
              {initialRule ? 'Modifier la multiplication' : 'Ajouter une multiplication à votre jardin'}
            </h3>
          </div>
          <button 
            type="button" 
            onClick={onClose} 
            className="text-white/80 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSave} className="p-4 sm:p-5 space-y-4 text-xs">
          {feedback && (
            <div className={`p-3 rounded-xl font-semibold flex items-center gap-2 ${
              feedback.startsWith('✓') 
                ? 'bg-emerald-100 text-emerald-900 border border-emerald-300' 
                : 'bg-red-100 text-red-900'
            }`}>
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              <span>{feedback}</span>
            </div>
          )}

          {/* Plant Choice */}
          <div className="bg-stone-50 p-3.5 rounded-xl border border-stone-200 space-y-2.5">
            <label className="block text-xs font-bold text-stone-800">
              1. Plante concernée :
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] text-stone-500 mb-1">
                  Choisir parmi vos plantes :
                </label>
                <select
                  value={selectedPlantSource}
                  onChange={e => setSelectedPlantSource(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-stone-200 bg-white font-medium text-xs"
                >
                  <optgroup label="Vos plantes répertoriées">
                    {allKnownPlantNames.map(name => (
                      <option key={name} value={name}>{name}</option>
                    ))}
                  </optgroup>
                  <optgroup label="Autre plante">
                    <option value="__new__">+ Saisir une nouvelle plante...</option>
                  </optgroup>
                </select>
              </div>

              {selectedPlantSource === '__new__' && (
                <div>
                  <label className="block text-[11px] text-stone-500 mb-1">
                    Nom de la nouvelle plante :
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="ex: Cassissier Noir de Bourgogne, Kaki, Myrtillier..."
                    value={customPlantName}
                    onChange={e => setCustomPlantName(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg border border-stone-200 bg-white font-semibold text-xs text-stone-900"
                  />
                </div>
              )}
            </div>

            {/* Catalog Coherence Sync Box */}
            {!isExistingInCatalog && plantName && (
              <div className="p-3 bg-emerald-50/90 border border-emerald-200 rounded-xl space-y-2 text-emerald-950 mt-1">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-xs">
                  <input
                    type="checkbox"
                    checked={addToCatalog}
                    onChange={e => setAddToCatalog(e.target.checked)}
                    className="rounded text-emerald-700 focus:ring-emerald-500 w-4 h-4 cursor-pointer"
                  />
                  <span>📖 Enregistrer aussi « {plantName} » dans mon Catalogue des Plantes</span>
                </label>
                <p className="text-[11px] text-emerald-800 pl-6 leading-relaxed">
                  Cette plante fera désormais partie intégrante de votre Catalogue. Vous pourrez l'associer à vos semis, votre verger et votre calendrier sans créer de désynchronisation.
                </p>

                {addToCatalog && (
                  <div className="pl-6 pt-1 flex items-center gap-2">
                    <span className="text-[11px] text-stone-600 font-medium">Catégorie :</span>
                    <select
                      value={catalogCategory}
                      onChange={e => setCatalogCategory(e.target.value)}
                      className="px-2 py-1 rounded-lg border border-emerald-300 bg-white text-xs font-semibold text-stone-800"
                    >
                      <option value="Arbre fruitier">🌳 Arbre fruitier</option>
                      <option value="Petits fruits">🍓 Petits fruits & Baies</option>
                      <option value="Aromatique">🌿 Plante aromatique</option>
                      <option value="Légume">🥕 Légume potager</option>
                      <option value="Vivace">🪴 Plante vivace</option>
                    </select>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Multiplication Method Choice */}
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-stone-800">
              2. Méthode de multiplication :
            </label>
            <select
              value={method}
              onChange={e => handleMethodChange(e.target.value as MultiplicationMethod)}
              className="w-full px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 font-semibold text-xs text-stone-900"
            >
              <option value="bouture_bois_sec">🪵 Bouture de rameau dormant (bois sec en hiver)</option>
              <option value="bouture_semi_aoutee">🌿 Bouture semi-aoûtée (semi-ligneuse en fin d'été)</option>
              <option value="bouture_herpacee">🌱 Bouture herbacée de printemps (tiges tendres)</option>
              <option value="division_touffe">🪴 Division de souche ou de touffe (printemps / automne)</option>
              <option value="marcottage_couche">➰ Marcottage couché (bouterollage)</option>
              <option value="marcottage_aerien">🎋 Marcottage aérien (sur branche)</option>
              <option value="stolons_drageons">🍓 Prélèvement de stolons ou drageons enracinés</option>
              <option value="bouture_racine">🥔 Bouture de racine (tronçons de racines)</option>
              <option value="repiquage_gourmands">🍅 Repiquage de gourmands (tomates)</option>
            </select>
          </div>

          {/* Optimal Months Selection */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-stone-800">
                3. Mois optimaux :
              </label>
              <span className="text-[11px] text-stone-500">
                {optimalMonths.map(m => JOURNAL_MONTHS.find(jm => jm.value === m.toString())?.label.slice(0, 3)).join(', ')}
              </span>
            </div>

            <div className="grid grid-cols-6 sm:grid-cols-12 gap-1">
              {JOURNAL_MONTHS.map(m => {
                const monthNum = parseInt(m.value, 10);
                const isSelected = optimalMonths.includes(monthNum);

                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => toggleMonth(monthNum)}
                    className={`py-1.5 px-1 rounded-lg text-xs font-semibold transition-all cursor-pointer text-center ${
                      isSelected
                        ? 'bg-teal-700 text-white shadow-2xs font-bold'
                        : 'bg-stone-50 text-stone-600 border border-stone-200 hover:bg-stone-100'
                    }`}
                  >
                    {m.label.slice(0, 3)}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Difficulty & Rooting Time */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                Difficulté :
              </label>
              <select
                value={difficulty}
                onChange={e => setDifficulty(e.target.value as any)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-stone-50 font-medium text-xs"
              >
                <option value="facile">Très facile</option>
                <option value="moyen">Moyen</option>
                <option value="delicat">Délicat</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-stone-700 mb-1">
                Délai d'enracinement (semaines) :
              </label>
              <input
                type="number"
                min="1"
                max="52"
                value={rootingWeeks}
                onChange={e => setRootingWeeks(parseInt(e.target.value, 10) || 4)}
                className="w-full px-2.5 py-1.5 rounded-lg border border-stone-200 bg-stone-50 font-medium text-xs"
              />
            </div>
          </div>

          {/* Summary */}
          <div>
            <label className="block text-[11px] font-semibold text-stone-700 mb-1">
              Résumé / Description courte :
            </label>
            <input
              type="text"
              value={summary}
              onChange={e => setSummary(e.target.value)}
              className="w-full px-3 py-1.5 rounded-lg border border-stone-200 font-medium text-xs"
              placeholder="Conseil rapide en une phrase..."
            />
          </div>

          {/* Step-by-Step Instructions */}
          <div className="space-y-2 pt-1 border-t border-stone-200">
            <label className="block text-xs font-bold text-stone-800">
              4. Consignes pas-à-pas (modifiables) :
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[10px] uppercase font-bold text-stone-500 mb-0.5">
                  1. Prélèvement :
                </label>
                <textarea
                  rows={2}
                  value={harvestInstruction}
                  onChange={e => setHarvestInstruction(e.target.value)}
                  className="w-full p-2 rounded-lg border border-stone-200 text-xs resize-none"
                />
              </div>

              <div>
                <label className="block text-[10px] uppercase font-bold text-stone-500 mb-0.5">
                  2. Substrat & Contenant :
                </label>
                <textarea
                  rows={2}
                  value={substrateInstruction}
                  onChange={e => setSubstrateInstruction(e.target.value)}
                  className="w-full p-2 rounded-lg border border-stone-200 text-xs resize-none"
                />
              </div>

              <div>
                <label className="block text-[10px] uppercase font-bold text-stone-500 mb-0.5">
                  3. Soins & Humidité :
                </label>
                <textarea
                  rows={2}
                  value={careInstruction}
                  onChange={e => setCareInstruction(e.target.value)}
                  className="w-full p-2 rounded-lg border border-stone-200 text-xs resize-none"
                />
              </div>

              <div>
                <label className="block text-[10px] uppercase font-bold text-stone-500 mb-0.5">
                  4. Repiquage & Plantation :
                </label>
                <textarea
                  rows={2}
                  value={followUpInstruction}
                  onChange={e => setFollowUpInstruction(e.target.value)}
                  className="w-full p-2 rounded-lg border border-stone-200 text-xs resize-none"
                />
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-200">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-stone-600 hover:bg-stone-100 font-medium cursor-pointer"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white rounded-xl font-bold flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{isSubmitting ? 'Enregistrement...' : 'Enregistrer la multiplication'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface Props_1 {
  isOpen: boolean;
  onClose: () => void;
  initialMethod?: MultiplicationMethod | string | null;
  plantContext?: {
    plantName: string;
    instructions?: {
      harvest: string;
      substrate: string;
      care: string;
      followUp: string;
    };
    category?: string;
  } | null;
  onStartLog?: (method: MultiplicationMethod, plantName?: string) => void;
  ownedPlantsByMethod?: Record<string, Array<{ name: string; type: string; variety?: string }>>;
}

export function MultiplicationMethodDetailModal({
  isOpen,
  onClose,
  initialMethod,
  plantContext,
  onStartLog,
  ownedPlantsByMethod = {}
}: Props_1) {
  // Normalize initialMethod if provided or default to 'bouture_bois_sec'
  const validMethods = Object.keys(MULTIPLICATION_METHODS_GUIDE) as MultiplicationMethod[];
  
  const getInitial = (): MultiplicationMethod => {
    if (initialMethod && validMethods.includes(initialMethod as MultiplicationMethod)) {
      return initialMethod as MultiplicationMethod;
    }
    return 'bouture_bois_sec';
  };

  const [selectedMethod, setSelectedMethod] = useState<MultiplicationMethod>(getInitial);
  const [activeTab, setActiveTab] = useState<'steps' | 'materials' | 'tips' | 'plants'>('steps');
  const [methodSearch, setMethodSearch] = useState<string>('');

  useEffect(() => {
    if (initialMethod && validMethods.includes(initialMethod as MultiplicationMethod)) {
      setSelectedMethod(initialMethod as MultiplicationMethod);
    }
  }, [initialMethod]);

  const detail: MethodDetail = MULTIPLICATION_METHODS_GUIDE[selectedMethod] || MULTIPLICATION_METHODS_GUIDE.bouture_bois_sec;
  const config = METHOD_ICONS_AND_COLORS[selectedMethod] || {
    label: detail.shortLabel,
    icon: detail.icon,
    bg: detail.badgeBg,
    text: detail.badgeText,
    border: detail.badgeBorder
  };

  const currentMonthNum = new Date().getMonth() + 1;
  const isCurrentlyInSeason = detail.seasonMonths.includes(currentMonthNum);

  // List of matching user owned plants for this method
  const ownedForThisMethod = ownedPlantsByMethod[selectedMethod] || [];

  // Filter list of methods for quick selector
  const filteredMethods = useMemo(() => {
    if (!methodSearch.trim()) return validMethods;
    const q = methodSearch.toLowerCase().trim();
    return validMethods.filter(m => {
      const d = MULTIPLICATION_METHODS_GUIDE[m];
      return (
        d.title.toLowerCase().includes(q) ||
        d.shortLabel.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        d.typicalPlants.some(p => p.toLowerCase().includes(q))
      );
    });
  }, [methodSearch, validMethods]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto animate-fade-in">
      <div 
        className="bg-white rounded-2xl shadow-2xl border border-stone-200/90 w-full max-w-5xl flex flex-col max-h-[92vh] overflow-hidden my-auto"
        onClick={e => e.stopPropagation()}
      >
        {/* Modal Top Header */}
        <div className="bg-gradient-to-r from-emerald-800 via-teal-800 to-stone-900 text-white p-4 sm:p-5 flex items-start justify-between gap-4 shrink-0 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-white/10 backdrop-blur-md border border-white/20 flex items-center justify-center text-2xl shadow-inner shrink-0">
              {detail.icon}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs uppercase tracking-wider font-bold text-teal-300">
                  Fiche Technique Pépinière
                </span>
                <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-white/15 text-white border border-white/20">
                  {detail.category}
                </span>
              </div>
              <h2 className="text-lg sm:text-xl font-serif font-bold text-white tracking-tight">
                {detail.title}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onStartLog && (
              <button
                type="button"
                onClick={() => {
                  onStartLog(selectedMethod, plantContext?.plantName);
                  onClose();
                }}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-teal-950 font-bold text-xs transition shadow-xs cursor-pointer"
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>Noter une action</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-stone-300 hover:text-white hover:bg-white/10 rounded-full transition-colors cursor-pointer"
              title="Fermer la fiche"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Quick Method Switcher Bar (Horizontal scroll on mobile, pills on desktop) */}
        <div className="bg-stone-50 border-b border-stone-200/80 px-3 sm:px-4 py-2 shrink-0 flex items-center gap-1.5 overflow-x-auto scrollbar-thin">
          <span className="text-[11px] font-bold text-stone-500 uppercase tracking-wider shrink-0 mr-1 hidden md:inline">
            Méthodes :
          </span>
          {validMethods.map(m => {
            const mData = MULTIPLICATION_METHODS_GUIDE[m];
            const isSelected = selectedMethod === m;
            const count = (ownedPlantsByMethod[m] || []).length;
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setSelectedMethod(m);
                  setActiveTab('steps');
                }}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-medium transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
                  isSelected
                    ? 'bg-teal-700 text-white font-bold shadow-2xs'
                    : 'bg-white text-stone-700 hover:bg-stone-200/80 border border-stone-200/80'
                }`}
                title={mData.title}
              >
                <span>{mData.icon}</span>
                <span className="truncate max-w-[120px] sm:max-w-none">{mData.shortLabel}</span>
                {count > 0 && (
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                    isSelected ? 'bg-teal-600 text-teal-100' : 'bg-stone-100 text-stone-600 font-bold'
                  }`}>
                    {count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Plant context banner if opened from a specific plant */}
        {plantContext && (
          <div className="bg-amber-50/90 border-b border-amber-200/90 px-4 py-2.5 flex items-center justify-between text-xs text-amber-950 gap-2 shrink-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-base">🌿</span>
              <span>
                Fiche ouverte pour votre plante : <strong>{plantContext.plantName}</strong>
              </span>
              <span className="text-stone-400">•</span>
              <span className="text-amber-800">
                Consultez ci-dessous le protocole général ainsi que les consignes spécifiques à cette variété.
              </span>
            </div>
            {onStartLog && (
              <button
                type="button"
                onClick={() => {
                  onStartLog(selectedMethod, plantContext.plantName);
                  onClose();
                }}
                className="px-2.5 py-1 bg-amber-700 hover:bg-amber-800 text-white font-bold rounded-lg text-xs shrink-0 cursor-pointer shadow-2xs"
              >
                Noter pour {plantContext.plantName}
              </button>
            )}
          </div>
        )}

        {/* Modal Main Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* Key Indicators Summary Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 sm:gap-3 text-xs">
            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/80 space-y-1">
              <div className="flex items-center gap-1.5 text-stone-500 text-[11px] font-semibold">
                <Calendar className="w-3.5 h-3.5 text-teal-700" />
                <span>Période idéale</span>
              </div>
              <p className="font-bold text-stone-900 leading-tight">
                {detail.season}
              </p>
              {isCurrentlyInSeason && (
                <span className="inline-flex items-center gap-1 text-[10px] text-emerald-700 font-bold bg-emerald-100/80 px-1.5 py-0.5 rounded">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse"></span>
                  De saison en ce moment !
                </span>
              )}
            </div>

            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/80 space-y-1">
              <div className="flex items-center gap-1.5 text-stone-500 text-[11px] font-semibold">
                <Sparkles className="w-3.5 h-3.5 text-teal-700" />
                <span>Difficulté</span>
              </div>
              <p className="font-bold text-stone-900 leading-tight">
                {detail.difficulty}
              </p>
              <span className="text-[11px] text-stone-500 block">
                Taux de reprise : <strong className="text-teal-800">{detail.successRate}</strong>
              </span>
            </div>

            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/80 space-y-1">
              <div className="flex items-center gap-1.5 text-stone-500 text-[11px] font-semibold">
                <Clock className="w-3.5 h-3.5 text-teal-700" />
                <span>Délai d'enracinement</span>
              </div>
              <p className="font-bold text-stone-900 leading-tight">
                {detail.rootingDuration}
              </p>
              <span className="text-[11px] text-stone-500 block">
                Avant transplantation
              </span>
            </div>

            <div className="p-3 rounded-xl bg-stone-50 border border-stone-200/80 space-y-1">
              <div className="flex items-center gap-1.5 text-stone-500 text-[11px] font-semibold">
                <Trees className="w-3.5 h-3.5 text-teal-700" />
                <span>Dans votre jardin</span>
              </div>
              <p className="font-bold text-stone-900 leading-tight">
                {ownedForThisMethod.length} espèce{ownedForThisMethod.length > 1 ? 's' : ''}
              </p>
              <span className="text-[11px] text-stone-500 block truncate" title={ownedForThisMethod.map(p => p.name).join(', ')}>
                {ownedForThisMethod.length > 0 
                  ? ownedForThisMethod.slice(0, 3).map(p => p.name).join(', ') + (ownedForThisMethod.length > 3 ? '...' : '')
                  : 'Aucune plante répertoriée'}
              </span>
            </div>
          </div>

          {/* Biological Principle & Concept Card */}
          <div className="bg-teal-50/70 border border-teal-200/80 rounded-2xl p-4 text-xs text-teal-950 space-y-2">
            <div className="flex items-center gap-2 font-bold text-teal-900 text-sm">
              <Lightbulb className="w-4 h-4 text-teal-700" />
              <span>Principe biologique & Pourquoi ça marche :</span>
            </div>
            <p className="text-teal-900/90 leading-relaxed text-xs sm:text-[13px]">
              {detail.principle}
            </p>
          </div>

          {/* Plant-Specific Instructions Card (if user clicked from a specific plant) */}
          {plantContext && plantContext.instructions && (
            <div className="bg-white rounded-2xl border-2 border-amber-300 p-4 space-y-3 shadow-xs">
              <div className="flex items-center gap-2 font-bold text-amber-950 text-sm">
                <span className="text-base">🌱</span>
                <span>Consignes spécifiques pour : <strong className="underline decoration-amber-400">{plantContext.plantName}</strong></span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="bg-amber-50/60 p-2.5 rounded-xl border border-amber-200/70 space-y-1">
                  <span className="font-bold text-amber-900 block">1. Prélèvement :</span>
                  <p className="text-stone-700">{plantContext.instructions.harvest}</p>
                </div>
                <div className="bg-amber-50/60 p-2.5 rounded-xl border border-amber-200/70 space-y-1">
                  <span className="font-bold text-amber-900 block">2. Substrat & Empotage :</span>
                  <p className="text-stone-700">{plantContext.instructions.substrate}</p>
                </div>
                <div className="bg-amber-50/60 p-2.5 rounded-xl border border-amber-200/70 space-y-1">
                  <span className="font-bold text-amber-900 block">3. Soins & Humidité :</span>
                  <p className="text-stone-700">{plantContext.instructions.care}</p>
                </div>
                <div className="bg-amber-50/60 p-2.5 rounded-xl border border-amber-200/70 space-y-1">
                  <span className="font-bold text-amber-900 block">4. Suivi & Repiquage :</span>
                  <p className="text-stone-700">{plantContext.instructions.followUp}</p>
                </div>
              </div>
            </div>
          )}

          {/* Content Navigation Tabs */}
          <div className="border-b border-stone-200 flex items-center gap-2 overflow-x-auto text-xs font-semibold">
            <button
              type="button"
              onClick={() => setActiveTab('steps')}
              className={`pb-2.5 px-3 border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'steps'
                  ? 'border-teal-700 text-teal-900 font-bold'
                  : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Protocole pas-à-pas ({detail.steps.length} étapes)</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('materials')}
              className={`pb-2.5 px-3 border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'materials'
                  ? 'border-teal-700 text-teal-900 font-bold'
                  : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>Matériel & Substrat ({detail.materials.length})</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('tips')}
              className={`pb-2.5 px-3 border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'tips'
                  ? 'border-teal-700 text-teal-900 font-bold'
                  : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}
            >
              <Lightbulb className="w-3.5 h-3.5" />
              <span>Astuces & Erreurs à éviter</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('plants')}
              className={`pb-2.5 px-3 border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'plants'
                  ? 'border-teal-700 text-teal-900 font-bold'
                  : 'border-transparent text-stone-500 hover:text-stone-800'
              }`}
            >
              <Trees className="w-3.5 h-3.5" />
              <span>Plantes compatibles ({ownedForThisMethod.length} possédées)</span>
            </button>
          </div>

          {/* TAB 1: STEP BY STEP INSTRUCTIONS */}
          {activeTab === 'steps' && (
            <div className="space-y-3.5">
              <h3 className="font-serif font-bold text-stone-900 text-sm flex items-center gap-2">
                <span>Protocole pas-à-pas détaillé pour réussir votre {detail.shortLabel.toLowerCase()} :</span>
              </h3>

              <div className="space-y-3">
                {detail.steps.map(step => (
                  <div
                    key={step.stepNumber}
                    className="p-3.5 sm:p-4 rounded-2xl bg-white border border-stone-200/90 shadow-2xs hover:border-teal-300 transition-colors space-y-1.5"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-7 h-7 rounded-xl bg-teal-100 text-teal-900 flex items-center justify-center font-bold text-xs shrink-0 shadow-2xs">
                        {step.stepNumber}
                      </div>
                      <div className="space-y-1 flex-1">
                        <h4 className="font-bold text-stone-900 text-xs sm:text-sm">
                          {step.title}
                        </h4>
                        <p className="text-xs text-stone-600 leading-relaxed">
                          {step.description}
                        </p>
                        {step.tip && (
                          <div className="mt-1.5 text-[11px] text-teal-800 bg-teal-50 px-2.5 py-1.5 rounded-lg border border-teal-200/60 flex items-start gap-1.5">
                            <Lightbulb className="w-3.5 h-3.5 text-teal-600 shrink-0 mt-0.5" />
                            <span><strong>Le conseil du pépiniériste :</strong> {step.tip}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 2: MATERIALS */}
          {activeTab === 'materials' && (
            <div className="space-y-4">
              <div className="bg-white p-4 rounded-2xl border border-stone-200/90 space-y-3 shadow-2xs">
                <h3 className="font-bold text-stone-900 text-sm flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-teal-700" />
                  <span>Matériel, outillage & substrat recommandés :</span>
                </h3>

                <ul className="space-y-2 text-xs">
                  {detail.materials.map((mat, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-stone-700">
                      <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0 text-[10px]">
                        ✓
                      </span>
                      <span className="pt-0.5">{mat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200 text-xs text-stone-600 space-y-2">
                <span className="font-bold text-stone-800 flex items-center gap-1.5">
                  <HelpCircle className="w-4 h-4 text-stone-500" />
                  <span>Règle d'or de propreté :</span>
                </span>
                <p className="leading-relaxed">
                  Dans toute multiplication végétative (particulièrement les boutures et le greffage), la désinfection des lames entre deux variétés est la première cause de succès. Nettoyez avec un coton imbibé d'alcool à 70° ou d'eau oxygénée pour éviter d'inoculer des virus ou chancres bactériens d'une branche à l'autre.
                </p>
              </div>
            </div>
          )}

          {/* TAB 3: PRO TIPS & MISTAKES TO AVOID */}
          {activeTab === 'tips' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
              {/* Pro Tips */}
              <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 space-y-3 shadow-2xs">
                <h3 className="font-bold text-emerald-950 flex items-center gap-2 text-sm">
                  <Lightbulb className="w-4 h-4 text-emerald-700" />
                  <span>Astuces & Clés de réussite :</span>
                </h3>

                <ul className="space-y-2.5">
                  {detail.proTips.map((tip, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-emerald-900">
                      <span className="text-emerald-600 text-sm leading-none shrink-0">•</span>
                      <span className="leading-relaxed">{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Common Mistakes */}
              <div className="p-4 rounded-2xl bg-rose-50/70 border border-rose-200/80 space-y-3 shadow-2xs">
                <h3 className="font-bold text-rose-950 flex items-center gap-2 text-sm">
                  <ShieldAlert className="w-4 h-4 text-rose-700" />
                  <span>Erreurs fréquentes à éviter :</span>
                </h3>

                <ul className="space-y-2.5">
                  {detail.commonMistakes.map((err, idx) => (
                    <li key={idx} className="flex items-start gap-2 text-rose-900">
                      <span className="text-rose-600 font-bold shrink-0">✕</span>
                      <span className="leading-relaxed">{err}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}

          {/* TAB 4: COMPATIBLE PLANTS */}
          {activeTab === 'plants' && (
            <div className="space-y-4">
              {/* Owned Plants */}
              <div className="bg-white p-4 rounded-2xl border border-stone-200/90 space-y-3 shadow-2xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="font-bold text-stone-900 text-sm flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-teal-700" />
                    <span>Plantes de votre jardin compatibles avec cette méthode ({ownedForThisMethod.length}) :</span>
                  </h3>
                  <span className="text-[11px] text-stone-500">
                    Issu de vos arbres, semis et catalogue
                  </span>
                </div>

                {ownedForThisMethod.length === 0 ? (
                  <p className="text-xs text-stone-500 italic py-2">
                    Vous ne possédez actuellement aucune plante répertoriée utilisant principalement cette méthode.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-1">
                    {ownedForThisMethod.map((plant, idx) => (
                      <div
                        key={idx}
                        className="p-2.5 rounded-xl bg-teal-50/60 border border-teal-200/70 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-base">{config.icon}</span>
                          <div className="truncate">
                            <span className="font-bold text-teal-950 block truncate">
                              {plant.name}
                            </span>
                            {plant.variety && (
                              <span className="text-[10px] text-teal-700 truncate block">
                                {plant.variety}
                              </span>
                            )}
                          </div>
                        </div>

                        {onStartLog && (
                          <button
                            type="button"
                            onClick={() => {
                              onStartLog(selectedMethod, plant.name);
                              onClose();
                            }}
                            className="px-2 py-0.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white font-semibold text-[10px] shrink-0 cursor-pointer"
                            title={`Noter une multiplication pour ${plant.name}`}
                          >
                            Noter
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Typical Reference Plants */}
              <div className="bg-stone-50 p-4 rounded-2xl border border-stone-200 space-y-2">
                <h4 className="font-bold text-stone-700 text-xs">
                  Autres exemples types de plantes pour {detail.shortLabel} :
                </h4>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {detail.typicalPlants.map((plantName, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-lg bg-white border border-stone-200 text-stone-700 text-xs font-medium"
                    >
                      {plantName}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="bg-stone-50 border-t border-stone-200 p-3 sm:px-6 flex items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-stone-500 hidden sm:block">
            Période : <strong>{detail.season}</strong> • Taux de reprise moyen : <strong>{detail.successRate}</strong>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            {onStartLog && (
              <button
                type="button"
                onClick={() => {
                  onStartLog(selectedMethod, plantContext?.plantName);
                  onClose();
                }}
                className="px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white font-bold rounded-xl text-xs transition shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Scissors className="w-3.5 h-3.5" />
                <span>Noter dans mon Journal</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-stone-200 hover:bg-stone-300 text-stone-800 font-semibold rounded-xl text-xs transition cursor-pointer"
            >
              Fermer
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

interface BotanicalLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingEncyclopedia: EncyclopediaEntry[];
  existingTrees: Tree[];
  existingSeedlings: Seedling[];
  onImportSuccess?: (plantName: string) => void;
}

export function BotanicalLibraryModal({
  isOpen,
  onClose,
  existingEncyclopedia,
  existingTrees,
  existingSeedlings,
  onImportSuccess
}: BotanicalLibraryModalProps) {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [importingId, setImportingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  const { data: rawPerpetualTasks } = useFirebaseData<PerpetualTask>('perpetualTasks');

  if (!isOpen) return null;

  // Normalized list of user's plants
  const userPlantNames = [
    ...existingEncyclopedia.map(e => e.name.toLowerCase().trim()),
    ...existingTrees.map(t => t.species.toLowerCase().trim()),
    ...existingSeedlings.map(s => s.vegetable.toLowerCase().trim())
  ];

  const isPlantOwned = (rule: MultiplicationRule) => {
    return rule.speciesKeywords.some(keyword => {
      const k = keyword.toLowerCase().trim();
      return userPlantNames.some(p => p.includes(k) || k.includes(p));
    });
  };

  const filteredRules = MULTIPLICATION_RULES.filter(rule => {
    if (selectedCategory !== 'all' && rule.category !== selectedCategory) {
      return false;
    }
    if (search.trim()) {
      const q = search.toLowerCase().trim();
      return (
        rule.commonName.toLowerCase().includes(q) ||
        rule.methodLabel.toLowerCase().includes(q) ||
        rule.summary.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const handleImportToGarden = async (rule: MultiplicationRule) => {
    setImportingId(rule.id);
    setSuccessToast(null);

    try {
      const categoryMapping: Record<string, string> = {
        fruitier: 'Arbre fruitier',
        petit_fruit: 'Petits fruits',
        aromatique: 'Aromatique',
        vivace: 'Vivace',
        legume: 'Légume'
      };

      const firstMonth = rule.optimalMonths[0] || 3;
      const endMonth = rule.optimalMonths[rule.optimalMonths.length - 1] || firstMonth;
      const monthLabel = JOURNAL_MONTHS.find(m => m.value === firstMonth.toString())?.label || 'Printemps';

      // 1. Add to Encyclopedia if not present
      const alreadyInEncyclopedia = existingEncyclopedia.some(
        e => e.name.toLowerCase().trim() === rule.commonName.toLowerCase().trim()
      );

      if (!alreadyInEncyclopedia) {
        const newEncId = uuidv4();
        await fb.add('encyclopedia', {
          id: newEncId,
          name: rule.commonName,
          category: categoryMapping[rule.category] || 'Légume',
          sowingPeriod: '',
          plantingPeriod: monthLabel,
          harvestPeriod: 'Selon variété',
          exposure: rule.category === 'fruitier' || rule.category === 'aromatique' ? 'Plein soleil' : 'Mi-ombre',
          waterNeeds: rule.category === 'aromatique' ? 'Faible' : 'Moyen',
          spacing: rule.category === 'fruitier' ? '300' : rule.category === 'petit_fruit' ? '120' : '40',
          goodCompanions: [],
          badCompanions: [],
          tips: `Multiplication privilégiée : ${rule.methodLabel}. ${rule.summary}`,
          updatedAt: new Date().toISOString()
        });
      }

      // 2. Add to Perpetual Tasks as a recurring multiplication action
      const newTaskId = uuidv4();
      await fb.add('perpetualTasks', {
        id: newTaskId,
        title: `Multiplication : ${rule.methodLabel}`,
        plant: rule.commonName,
        category: 'multiplication',
        month: firstMonth,
        period: 'mi',
        endMonth: endMonth !== firstMonth ? endMonth : undefined,
        endPeriod: endMonth !== firstMonth ? 'fin' : undefined,
        optimalMonth: firstMonth,
        optimalPeriod: 'mi',
        description: `${rule.summary}\n\n1. Prélèvement : ${rule.instructions.harvest}\n2. Substrat : ${rule.instructions.substrate}\n3. Soins : ${rule.instructions.care}\n4. Suivi : ${rule.instructions.followUp}`,
        isDeleted: false,
        dateCreated: new Date().toISOString()
      });

      setSuccessToast(`« ${rule.commonName} » a été ajoutée à votre Catalogue et à votre planning perpétuel !`);
      onImportSuccess?.(rule.commonName);
      setTimeout(() => {
        setSuccessToast(null);
      }, 3500);
    } catch (err) {
      console.error('Failed to import botanical model to catalog:', err);
      alert('Erreur lors de l\'ajout au catalogue.');
    } finally {
      setImportingId(null);
    }
  };

  const handleRemoveFromGarden = async (rule: MultiplicationRule) => {
    if (!window.confirm(`Voulez-vous retirer « ${rule.commonName} » de votre Catalogue des Plantes et de votre planning perpétuel ?`)) {
      return;
    }

    setRemovingId(rule.id);
    setSuccessToast(null);

    try {
      const qName = rule.commonName.toLowerCase().trim();

      // 1. Remove from Encyclopedia entries matching this plant name
      const matchingEnc = existingEncyclopedia.filter(e => {
        const encName = e.name.toLowerCase().trim();
        return encName === qName || rule.speciesKeywords.some(k => encName === k.toLowerCase().trim());
      });

      for (const enc of matchingEnc) {
        await fb.delete('encyclopedia', enc.id);
      }

      // 2. Remove from Perpetual Tasks matching this plant
      const matchingTasks = (rawPerpetualTasks || []).filter(t => {
        const plantNorm = (t.plant || '').toLowerCase().trim();
        const titleNorm = (t.title || '').toLowerCase().trim();
        return plantNorm.includes(qName) || qName.includes(plantNorm) || titleNorm.includes(qName);
      });

      for (const task of matchingTasks) {
        await fb.delete('perpetualTasks', task.id);
      }

      setSuccessToast(`« ${rule.commonName} » a été retirée de votre Catalogue et du planning perpétuel.`);
      onImportSuccess?.(rule.commonName);
      setTimeout(() => {
        setSuccessToast(null);
      }, 3500);
    } catch (err) {
      console.error('Failed to remove plant from catalog/perpetual:', err);
      alert('Erreur lors du retrait.');
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div 
      className="fixed inset-0 z-60 bg-stone-950/70 backdrop-blur-xs flex items-center justify-center p-3 animate-fade-in"
      onClick={onClose}
    >
      <div 
        className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-3xl max-h-[90vh] overflow-hidden flex flex-col"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="p-4 bg-purple-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <BookOpen className="w-5 h-5 text-purple-200" />
            <div>
              <h3 className="font-bold text-sm">
                Bibliothèque de modèles de référence
              </h3>
              <p className="text-[11px] text-purple-200">
                Ajoutez ou retirez en 1 clic des végétaux classiques avec leurs méthodes de multiplication et périodes idéales
              </p>
            </div>
          </div>
          <button 
            type="button" 
            onClick={onClose} 
            className="text-white/80 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Filter & Search Bar */}
        <div className="p-3 bg-stone-50 border-b border-stone-200 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
                selectedCategory === 'all' 
                  ? 'bg-purple-700 text-white font-bold' 
                  : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-100'
              }`}
            >
              Toutes
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategory('petit_fruit')}
              className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
                selectedCategory === 'petit_fruit' 
                  ? 'bg-purple-700 text-white font-bold' 
                  : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-100'
              }`}
            >
              🍓 Petits fruits
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategory('fruitier')}
              className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
                selectedCategory === 'fruitier' 
                  ? 'bg-purple-700 text-white font-bold' 
                  : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-100'
              }`}
            >
              🌳 Fruitiers
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategory('aromatique')}
              className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
                selectedCategory === 'aromatique' 
                  ? 'bg-purple-700 text-white font-bold' 
                  : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-100'
              }`}
            >
              🌿 Aromatiques
            </button>
            <button
              type="button"
              onClick={() => setSelectedCategory('vivace')}
              className={`px-2.5 py-1 rounded-lg font-medium cursor-pointer transition-colors ${
                selectedCategory === 'vivace' 
                  ? 'bg-purple-700 text-white font-bold' 
                  : 'bg-white border border-stone-200 text-stone-600 hover:bg-stone-100'
              }`}
            >
              🪴 Vivaces & Légumes
            </button>
          </div>

          <div className="relative min-w-[200px]">
            <input
              type="text"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder="Chercher (lavande, kiwi...)"
              className="w-full px-3 py-1.5 pl-7 rounded-xl border border-stone-200 bg-white text-xs outline-none focus:border-purple-500"
            />
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2 top-1/2 -translate-y-1/2 pointer-events-none" />
          </div>
        </div>

        {/* Success Toast */}
        {successToast && (
          <div className="mx-4 mt-3 p-3 bg-emerald-100 border border-emerald-300 rounded-xl text-emerald-900 text-xs font-semibold flex items-center gap-2 animate-fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{successToast}</span>
          </div>
        )}

        {/* Content List */}
        <div className="p-4 overflow-y-auto flex-1 space-y-2.5 custom-scrollbar">
          <p className="text-[11px] text-stone-500 italic pb-1">
            💡 En ajoutant une plante, elle rejoint immédiatement votre <strong>Catalogue des Plantes</strong> et le <strong>Planning perpétuel</strong>. Si vous l'avez ajoutée par erreur, cliquez simplement sur <strong>« Retirer »</strong> pour la supprimer instantanément.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filteredRules.map(rule => {
              const owned = isPlantOwned(rule);
              const methodConfig = METHOD_ICONS_AND_COLORS[rule.method];
              const isImporting = importingId === rule.id;
              const isRemoving = removingId === rule.id;

              return (
                <div 
                  key={rule.id}
                  className={`p-3.5 rounded-xl border transition-all flex flex-col justify-between gap-2.5 ${
                    owned 
                      ? 'bg-purple-50/40 border-purple-200 shadow-2xs' 
                      : 'bg-white border-stone-200/90 shadow-2xs hover:border-purple-300'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="text-base">{methodConfig.icon}</span>
                        <h4 className="font-serif font-bold text-stone-900 text-sm">
                          {rule.commonName}
                        </h4>
                      </div>

                      {owned ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                          Déjà chez vous
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-stone-100 text-stone-600">
                          Non possédé
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 text-[11px] flex-wrap">
                      <span className={`px-1.5 py-0.2 rounded-md border font-medium ${methodConfig.bg} ${methodConfig.text} ${methodConfig.border}`}>
                        {rule.methodLabel}
                      </span>
                      <span className="text-stone-400">•</span>
                      <span className="text-stone-500">
                        {rule.optimalMonths.map(m => JOURNAL_MONTHS.find(jm => jm.value === m.toString())?.label.slice(0, 3)).join(', ')}
                      </span>
                    </div>

                    <p className="text-xs text-stone-600 line-clamp-2 leading-relaxed">
                      {rule.summary}
                    </p>
                  </div>

                  {/* Actions: Add or Remove Button */}
                  <div className="pt-2 border-t border-stone-100 flex items-center justify-between gap-2">
                    <span className="text-[10px] text-stone-400">
                      Enracinement : ~{rule.rootingTimeWeeks} sem.
                    </span>

                    {!owned ? (
                      <button
                        type="button"
                        onClick={() => handleImportToGarden(rule)}
                        disabled={isImporting}
                        className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white rounded-lg text-xs font-bold transition flex items-center gap-1 shadow-2xs cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{isImporting ? 'Ajout...' : 'Ajouter à mon jardin'}</span>
                      </button>
                    ) : (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleRemoveFromGarden(rule)}
                          disabled={isRemoving}
                          className="px-2.5 py-1 text-xs text-red-600 hover:text-red-700 hover:bg-red-50 border border-red-200 rounded-lg font-medium transition flex items-center gap-1 cursor-pointer"
                          title={`Retirer « ${rule.commonName} » de votre catalogue et planning`}
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{isRemoving ? 'Retrait...' : 'Retirer'}</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 bg-stone-100 border-t border-stone-200 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-white hover:bg-stone-200 text-stone-700 rounded-xl border border-stone-200 text-xs font-semibold cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}
