import { useFirebaseData, fb } from '../hooks/useFirebaseData';
import React, { useState, useEffect, useRef } from 'react';
import { db, Seedling } from '../db';
import { v4 as uuidv4 } from 'uuid';
import { ArrowLeft, Camera, Save, CheckCircle, BookOpen, CalendarClock } from 'lucide-react';
import { stringToColor, getDistinctColor } from '../utils/common';
import { compressImage } from '../utils/common';
import { PLANT_CATALOG } from '../catalog';
import { useSeason } from '../contexts/SeasonContext';
import { MONTH_NAMES, PERIOD_SHORT_LABELS } from '../components/PerpetualTaskModal';

export function SeedlingForm({ setCurrentView, seedlingId, onBack }: { setCurrentView: (v: string) => void, seedlingId?: string, onBack?: () => void }) {
  const { seasons, currentSeasonId } = useSeason();
  const [vegetable, setVegetable] = useState('');
  const [isVegetableDropdownOpen, setIsVegetableDropdownOpen] = useState(false);
  const [variety, setVariety] = useState('');
  const [isVarietyDropdownOpen, setIsVarietyDropdownOpen] = useState(false);
  const [origin, setOrigin] = useState('Semis');
  const [dateSown, setDateSown] = useState(new Date().toISOString().split('T')[0]);
  const [action, setAction] = useState('');
  const [dateTransplanted, setDateTransplanted] = useState('');
  const [datePlanted, setDatePlanted] = useState('');
  const [state, setState] = useState('');
  const [location, setLocation] = useState('');
  const [comments, setComments] = useState('');
  const [photo, setPhoto] = useState<string | undefined>(undefined);
  const [quantity, setQuantity] = useState<number | ''>('');
  const [quantityTransplanted, setQuantityTransplanted] = useState<number | ''>('');
  const [quantityPlanted, setQuantityPlanted] = useState<number | ''>('');
  const [quantityLostSown, setQuantityLostSown] = useState<number | ''>('');
  const [quantityLostTransplanted, setQuantityLostTransplanted] = useState<number | ''>('');
  const [error, setError] = useState<string | null>(null);
  const [saveSummary, setSaveSummary] = useState<{ mainId: string; message: string; details: string[] } | null>(null);

  // Journal & Perpetual Planning sync options
  const [addToJournal, setAddToJournal] = useState(!seedlingId);
  const [addToPerpetual, setAddToPerpetual] = useState(false);
  const [perpetualCategory, setPerpetualCategory] = useState<'sowing' | 'planting' | 'multiplication' | 'pruning' | 'other'>('sowing');
  const [perpetualMonth, setPerpetualMonth] = useState<number>(() => {
    const d = new Date();
    return d.getMonth() + 1;
  });
  const [perpetualPeriod, setPerpetualPeriod] = useState<'debut' | 'mi' | 'fin' | 'mois_entier'>('mois_entier');

  // Update perpetual defaults whenever dateSown changes
  useEffect(() => {
    if (dateSown) {
      const d = new Date(dateSown);
      if (!isNaN(d.getTime())) {
        const m = d.getMonth() + 1;
        setPerpetualMonth(m);
        const day = d.getDate();
        const p = day <= 10 ? 'debut' : day <= 20 ? 'mi' : 'fin';
        setPerpetualPeriod(p);
      }
    }
  }, [dateSown]);

  const defaultsApplied = useRef(false);

  const { data: config, error: configError } = useFirebaseData<any>('config');
  const { data: encyclopedia, error: encyclopediaError } = useFirebaseData<any>('encyclopedia');
  const { data: rawSeedlings } = useFirebaseData<any>('seedlings');
  const existingSeedling = (rawSeedlings || []).find(item => item.id === seedlingId);

  const dataError = configError || encyclopediaError;

  useEffect(() => {
    if (existingSeedling) {
      setVegetable(existingSeedling.vegetable);
      setVariety(existingSeedling.variety);
      setOrigin(existingSeedling.origin || 'Semis');
      setDateSown(existingSeedling.dateSown);
      setAction(existingSeedling.action || '');
      setDateTransplanted(existingSeedling.dateTransplanted || '');
      setDatePlanted(existingSeedling.datePlanted || '');
      setState(existingSeedling.state);
      setLocation(existingSeedling.location);
      setComments(existingSeedling.comments);
      setPhoto(existingSeedling.photo);
      setQuantity(existingSeedling.quantity ?? '');
      setQuantityTransplanted(existingSeedling.quantityTransplanted ?? '');
      setQuantityPlanted(existingSeedling.quantityPlanted ?? '');
      setQuantityLostSown(existingSeedling.quantityLostSown ?? '');
      setQuantityLostTransplanted(existingSeedling.quantityLostTransplanted ?? '');
    } else if (config && !seedlingId && !defaultsApplied.current) {
      const defaultState = config.find(c => c.type === 'setting' && c.id === 'default_state')?.value;
      const defaultLocation = config.find(c => c.type === 'setting' && c.id === 'default_location')?.value;
      
      if (defaultState) {
        setState(defaultState);
      }
      if (defaultLocation) {
        setLocation(defaultLocation);
      }
      defaultsApplied.current = true;
    }
  }, [existingSeedling, config, seedlingId]);

  if (dataError) {
    return (
      <div className="p-8 text-center bg-red-50 rounded-xl border border-red-200">
        <p className="text-red-700 font-medium">{dataError}</p>
        <button 
          onClick={() => window.location.reload()}
          className="mt-4 px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700"
        >
          Rafraîchir
        </button>
      </div>
    );
  }

  if (!config || !encyclopedia) return <div className="p-8 text-center text-stone-500 italic">Chargement...</div>;

  const catalogVegetables = PLANT_CATALOG.map(p => p.name);
  const encyclopediaVegetables = encyclopedia.map(e => e.name);
  const allVegetables = Array.from(new Set([...encyclopediaVegetables, ...catalogVegetables])).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

  const selectedVegEntry = encyclopedia.find(e => (e.name || '').toLowerCase().trim() === (vegetable || '').toLowerCase().trim());
  const configuredVarieties = config.filter(c => c.type === 'variety' && c.parentId === selectedVegEntry?.id).map(c => c.value);
  // Filter out catalog varieties as requested by the user ("je ne veux que celles que je mets")
  const allVarieties = Array.from(new Set([...configuredVarieties])).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));

  const states = config.filter(c => c.type === 'state').sort((a, b) => a.value.localeCompare(b.value, undefined, { numeric: true, sensitivity: 'base' }));
  const locations = config.filter(c => c.type === 'location').sort((a, b) => a.value.localeCompare(b.value, undefined, { numeric: true, sensitivity: 'base' }));

  const handleDateTransplantedChange = (val: string) => {
    setDateTransplanted(val);
    if (val) {
      const repiquageState = states.find(s => (s.value || '').toLowerCase().includes('repiquage') || (s.value || '').toLowerCase().includes('repiqué'));
      if (repiquageState && !datePlanted && !quantityPlanted) {
        setState(repiquageState.value);
      }
    }
  };

  const handleDatePlantedChange = (val: string) => {
    setDatePlanted(val);
    if (val) {
      const plantedState = states.find(s => (s.value || '').toLowerCase().includes('terre') || (s.value || '').toLowerCase().includes('planté') || (s.value || '').toLowerCase().includes('plantation'));
      if (plantedState) {
        setState(plantedState.value);
      }
    }
  };

  const handleQuantityTransplantedChange = (val: number | '') => {
    setQuantityTransplanted(val);
    if (val !== '') {
      const repiquageState = states.find(s => (s.value || '').toLowerCase().includes('repiquage') || (s.value || '').toLowerCase().includes('repiqué'));
      if (repiquageState && !datePlanted && !quantityPlanted) {
        setState(repiquageState.value);
      }
    }
  };

  const handleQuantityPlantedChange = (val: number | '') => {
    setQuantityPlanted(val);
    if (val !== '') {
      const plantedState = states.find(s => (s.value || '').toLowerCase().includes('terre') || (s.value || '').toLowerCase().includes('planté') || (s.value || '').toLowerCase().includes('plantation'));
      if (plantedState) {
        setState(plantedState.value);
      }
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      try {
        const compressedBase64 = await compressImage(file, 800, 800, 0.7);
        setPhoto(compressedBase64);
      } catch (error) {
        console.error("Failed to compress image:", error);
      }
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (quantityTransplanted !== '' && Number(quantityTransplanted) > 0 && !dateTransplanted) {
      setError("Veuillez indiquer une date de repiquage si vous avez saisi une quantité repiquée.");
      return;
    }
    if ((state || '').toLowerCase().includes('repiquage') && !dateTransplanted) {
      setError("Veuillez indiquer une date de repiquage pour l'état 'Repiquage'.");
      return;
    }
    if (quantityPlanted !== '' && Number(quantityPlanted) > 0 && !datePlanted) {
      setError("Veuillez indiquer une date de plantation si vous avez saisi une quantité plantée.");
      return;
    }
    if ((state || '').toLowerCase().includes('terre') && !datePlanted) {
      setError("Veuillez indiquer une date de plantation pour l'état 'Mise en terre'.");
      return;
    }

    const parsedQuantity = quantity === '' ? 0 : Number(quantity);
    const parsedTransplanted = quantityTransplanted === '' ? 0 : Number(quantityTransplanted);
    const parsedPlanted = quantityPlanted === '' ? 0 : Number(quantityPlanted);
    const parsedLostSown = quantityLostSown === '' ? 0 : Number(quantityLostSown);
    const parsedLostTransplanted = quantityLostTransplanted === '' ? 0 : Number(quantityLostTransplanted);

    if (parsedLostSown > 0 && parsedQuantity === 0) {
      setError(`Vous ne pouvez pas avoir de pertes avant repiquage si vous n'avez pas indiqué de quantité semée.`);
      return;
    }

    if (parsedQuantity > 0) {
      const effectiveTransplanted = parsedTransplanted > 0 ? parsedTransplanted : parsedPlanted;
      if (parsedLostSown + effectiveTransplanted > parsedQuantity) {
        setError(`Le nombre de plants perdus avant repiquage (${parsedLostSown}) et repiqués/plantés (${effectiveTransplanted}) ne peut pas dépasser le nombre de plants semés (${parsedQuantity}).`);
        return;
      }
    }

    if (parsedLostTransplanted > 0 && parsedTransplanted === 0) {
      setError(`Vous ne pouvez pas avoir de pertes avant plantation si vous n'avez pas indiqué de quantité repiquée.`);
      return;
    }

    if (parsedTransplanted > 0) {
      if (parsedLostTransplanted + parsedPlanted > parsedTransplanted) {
        setError(`Le nombre de plants perdus avant plantation (${parsedLostTransplanted}) et plantés (${parsedPlanted}) ne peut pas dépasser le nombre de plants repiqués (${parsedTransplanted}).`);
        return;
      }
    }

    // Add new vegetable to encyclopedia if it doesn't exist
    let currentVegetableId = encyclopedia.find(e => (e.name || '').toLowerCase().trim() === (vegetable || '').toLowerCase().trim())?.id;
    if (vegetable.trim() && !currentVegetableId) {
      currentVegetableId = uuidv4();
      const catalogItem = PLANT_CATALOG.find(p => (p.name || '').toLowerCase() === vegetable.trim().toLowerCase());
      const existingColors = encyclopedia.map(v => v.color).filter(Boolean) as string[] || [];
      await fb.add('encyclopedia', {
        id: currentVegetableId,
        name: vegetable.trim(),
        category: 'Légume',
        sowingPeriod: '',
        plantingPeriod: '',
        harvestPeriod: '',
        exposure: 'Plein soleil',
        waterNeeds: 'Moyen',
        spacing: '',
        goodCompanions: [],
        badCompanions: [],
        tips: '',
        updatedAt: new Date().toISOString(),
        color: getDistinctColor(existingColors),
        icon: catalogItem ? catalogItem.emoji : 'Sprout'
      } as any);
    }

    // Add new variety to config if it doesn't exist
    if (variety.trim() && currentVegetableId) {
      const existingVariety = config.find(v => 
        v.type === 'variety' && 
        v.parentId === currentVegetableId && 
        v.value.toLowerCase().trim() === (variety || '').toLowerCase().trim()
      );
      
      if (!existingVariety) {
        await fb.add('config', {
          id: uuidv4(),
          type: 'variety',
          value: variety.trim(),
          parentId: currentVegetableId
        });
      }
    }

    let finalQuantity = quantity === '' ? undefined : Number(quantity);
    let finalQuantityTransplanted = quantityTransplanted === '' ? undefined : Number(quantityTransplanted);
    let finalQuantityPlanted = quantityPlanted === '' ? undefined : Number(quantityPlanted);
    let lostSown = quantityLostSown === '' ? 0 : Number(quantityLostSown);
    let lostTransplanted = quantityLostTransplanted === '' ? 0 : Number(quantityLostTransplanted);

    const initialLostSown = lostSown;
    const initialLostTransplanted = lostTransplanted;
    let isTotalLoss = false;

    const baseSeedling = {
      id: seedlingId || uuidv4(),
      vegetable,
      variety,
      origin,
      dateSown,
      action,
      dateTransplanted: dateTransplanted || undefined,
      datePlanted: datePlanted || undefined,
      state,
      location,
      comments,
      photo,
      isArchived: existingSeedling?.isArchived || false,
      isDeleted: false,
      notes: existingSeedling?.notes || [],
      success: existingSeedling?.success,
      failureReason: existingSeedling?.failureReason,
      zoneId: existingSeedling?.zoneId,
      positions: existingSeedling?.positions,
      seasonId: existingSeedling?.seasonId || (currentSeasonId && currentSeasonId !== 'all' ? currentSeasonId : seasons[0]?.id),
    };

    const seedlingsToAdd: Seedling[] = [];

    // Check if it's a total loss at sown stage
    if (lostSown > 0 && finalQuantity !== undefined && lostSown >= finalQuantity) {
      baseSeedling.isArchived = true;
      baseSeedling.success = false;
      baseSeedling.failureReason = 'Perte avant repiquage';
      lostSown = 0;
      isTotalLoss = true;
    } 
    // Partial loss at sown stage
    else if (lostSown > 0) {
      seedlingsToAdd.push({
        ...baseSeedling,
        id: uuidv4(),
        quantity: lostSown,
        quantityTransplanted: undefined,
        quantityPlanted: undefined,
        quantityLostSown: undefined,
        quantityLostTransplanted: undefined,
        isArchived: true,
        success: false,
        failureReason: 'Perte avant repiquage',
        notes: [{
          id: uuidv4(),
          date: new Date().toISOString(),
          text: `Lot scindé depuis le lot d'origine suite à une perte de ${lostSown} plants.`,
          isSystemLog: true,
          publishToJournal: false,
        }]
      });
      if (finalQuantity !== undefined) {
        finalQuantity = Math.max(0, finalQuantity - lostSown);
      }
      lostSown = 0;
    }

    // Check if it's a total loss at transplanted stage
    if (lostTransplanted > 0 && finalQuantity !== undefined && lostTransplanted >= finalQuantity) {
      baseSeedling.isArchived = true;
      baseSeedling.success = false;
      baseSeedling.failureReason = 'Perte avant plantation';
      lostTransplanted = 0;
      isTotalLoss = true;
    }
    // Partial loss at transplanted stage
    else if (lostTransplanted > 0) {
      seedlingsToAdd.push({
        ...baseSeedling,
        id: uuidv4(),
        quantity: lostTransplanted,
        quantityTransplanted: lostTransplanted,
        quantityPlanted: undefined,
        quantityLostSown: undefined,
        quantityLostTransplanted: undefined,
        isArchived: true,
        success: false,
        failureReason: 'Perte avant plantation',
        notes: [{
          id: uuidv4(),
          date: new Date().toISOString(),
          text: `Lot scindé depuis le lot d'origine suite à une perte de ${lostTransplanted} plants.`,
          isSystemLog: true,
          publishToJournal: false,
        }]
      });
      if (finalQuantity !== undefined) {
        finalQuantity = Math.max(0, finalQuantity - lostTransplanted);
      }
      if (finalQuantityTransplanted !== undefined) {
        finalQuantityTransplanted = Math.max(0, finalQuantityTransplanted - lostTransplanted);
      }
      lostTransplanted = 0;
    }

    const mainSeedling: Seedling = {
      ...baseSeedling,
      quantity: finalQuantity,
      quantityTransplanted: finalQuantityTransplanted,
      quantityPlanted: finalQuantityPlanted,
      quantityLostSown: lostSown > 0 ? lostSown : undefined,
      quantityLostTransplanted: lostTransplanted > 0 ? lostTransplanted : undefined,
    };

    let journalCreated = false;
    let perpetualCreated = false;

    // 1. Publication dans le Journal de bord si demandée
    if (addToJournal) {
      const vegVarietyTitle = variety.trim() ? `${vegetable.trim()} (${variety.trim()})` : vegetable.trim();
      const actionText = action.trim();
      const commentText = comments.trim();
      const journalTitle = `Semis : ${vegVarietyTitle}`;
      const journalDesc = `Semis de ${vegVarietyTitle} (${origin || 'Semis'})${finalQuantity ? ` - ${finalQuantity} plant(s)` : ''}${location ? ` - Emplacement : ${location}` : ''}`;
      const journalContent = actionText 
        ? `${actionText}${commentText ? ` — ${commentText}` : ''}` 
        : (commentText || `Démarrage de la culture de ${vegVarietyTitle} (${origin || 'Semis'}).`);

      await fb.add('journal', {
        id: uuidv4(),
        title: journalTitle,
        description: journalDesc,
        commentaire: commentText,
        statut: 'Fait',
        tags: ['🌱 Semis'],
        date: dateSown,
        content: journalContent,
        photos: photo ? [photo] : [],
        isDeleted: false,
        seasonId: baseSeedling.seasonId,
        successStatus: 'none',
      });
      journalCreated = true;

      // Ajouter aussi une note interne sur la fiche du semis (sans doublon de publication dans le journal)
      if (!mainSeedling.notes) mainSeedling.notes = [];
      mainSeedling.notes.push({
        id: uuidv4(),
        date: dateSown,
        text: journalContent,
        photos: photo ? [photo] : undefined,
        publishToJournal: false,
        isSystemLog: false,
        successStatus: 'none'
      });
    }

    // 2. Enregistrement dans le Calendrier Perpétuel si demandé
    if (addToPerpetual) {
      const vegVarietyTitle = variety.trim() ? `${vegetable.trim()} (${variety.trim()})` : vegetable.trim();
      await fb.add('perpetualTasks', {
        id: uuidv4(),
        title: `Semis de ${vegVarietyTitle}`,
        plant: vegetable.trim(),
        category: perpetualCategory || 'sowing',
        month: Number(perpetualMonth),
        period: perpetualPeriod || 'mois_entier',
        description: comments.trim() || action.trim() || `Période de semis recommandée pour ${vegVarietyTitle} (${origin || 'Semis'}).`,
        photos: photo ? [photo] : [],
        sourceNoteDate: dateSown,
        sourceNoteId: mainSeedling.id,
        isDeleted: false,
        createdAt: new Date().toISOString()
      });
      perpetualCreated = true;
    }

    if (seedlingId) {
      await fb.put('seedlings', mainSeedling);
    } else {
      await fb.add('seedlings', mainSeedling);
    }

    for (const s of seedlingsToAdd) {
      await fb.add('seedlings', s);
    }
    
    const details: string[] = [];
    
    if (journalCreated) {
      details.push(`Action enregistrée dans le Journal de bord au ${dateSown}.`);
    }
    if (perpetualCreated) {
      details.push(`Geste ajouté au Planning perpétuel (${MONTH_NAMES[perpetualMonth - 1]} - ${PERIOD_SHORT_LABELS[perpetualPeriod] || perpetualPeriod}).`);
    }

    if (isTotalLoss) {
      details.push(`La totalité du lot a été perdue et la fiche a été archivée comme échec.`);
    } else {
      if (initialLostSown > 0 && seedlingsToAdd.some(s => s.failureReason === 'Perte avant repiquage')) {
        details.push(`${initialLostSown} plant(s) perdu(s) avant repiquage séparé(s) et archivé(s) comme échec.`);
      }
      if (initialLostTransplanted > 0 && seedlingsToAdd.some(s => s.failureReason === 'Perte avant plantation')) {
        details.push(`${initialLostTransplanted} plant(s) perdu(s) avant plantation séparé(s) et archivé(s) comme échec.`);
      }
    }

    if (details.length > 0) {
      setSaveSummary({
        mainId: mainSeedling.id,
        message: 'Semis et actions enregistrés avec succès.',
        details
      });
    } else {
      // Si pas de séparation ni d'action annexe, on redirige vers la fiche détaillée
      setCurrentView(`seedling-detail-${mainSeedling.id}`);
    }
  };

  if (saveSummary) {
    return (
      <div className="max-w-md mx-auto mt-12 bg-white p-6 rounded-2xl shadow-sm border border-emerald-100 text-center space-y-5">
        <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-2xs">
          <CheckCircle className="w-8 h-8" />
        </div>
        <div className="space-y-2">
          <h2 className="text-xl font-serif font-medium text-stone-900">{saveSummary.message}</h2>
          <div className="text-xs text-stone-600 bg-stone-50 p-4 rounded-xl text-left space-y-2 border border-stone-200/60">
            {saveSummary.details.map((detail, i) => (
              <p key={i} className="flex items-start gap-2">
                <span className="text-emerald-500 font-bold mt-0.5">•</span>
                <span>{detail}</span>
              </p>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-2 pt-1">
          <button
            onClick={() => setCurrentView(`seedling-detail-${saveSummary.mainId}`)}
            className="w-full py-2 bg-emerald-600 text-white rounded-xl text-xs font-semibold hover:bg-emerald-700 transition-colors cursor-pointer"
          >
            Voir la fiche du semis
          </button>
          {addToJournal && (
            <button
              onClick={() => setCurrentView('journal')}
              className="w-full py-2 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-semibold hover:bg-emerald-100 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Consulter dans le Journal de bord</span>
            </button>
          )}
          {addToPerpetual && (
            <button
              onClick={() => setCurrentView('calendar')}
              className="w-full py-2 bg-blue-50 text-blue-800 border border-blue-200 rounded-xl text-xs font-semibold hover:bg-blue-100 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <CalendarClock className="w-3.5 h-3.5" />
              <span>Consulter dans le Planning perpétuel</span>
            </button>
          )}
          <button
            onClick={() => onBack ? onBack() : setCurrentView('seedlings')}
            className="w-full py-2 bg-stone-100 text-stone-700 rounded-xl text-xs font-medium hover:bg-stone-200 transition-colors cursor-pointer"
          >
            Retour à la liste des semis
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-1.5">
      <header className="flex items-center gap-1.5">
        <button 
          onClick={() => onBack ? onBack() : setCurrentView('seedlings')}
          className="p-1 hover:bg-stone-200 rounded-full transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
        </button>
        <h1 className="text-base font-serif font-medium text-stone-900">
          {seedlingId ? 'Modifier le semis' : 'Ajouter un semis'}
        </h1>
      </header>

      {error && (
        <div className="bg-red-50 text-red-700 p-3 rounded-xl border border-red-200 text-sm">
          {error}
        </div>
      )}

      <form onSubmit={handleSave} className="bg-white p-2.5 rounded-xl shadow-sm border border-stone-200/60 space-y-2.5">
        <div className="grid grid-cols-1 md:grid-cols-6 gap-x-2 gap-y-1.5">
          
          {/* Row 1: Légume, Variété */}
          <div className="space-y-1 md:col-span-3 relative">
            <label className="block text-[11px] font-medium text-stone-700">Légume *</label>
            <input 
              required
              value={vegetable} 
              onChange={e => {
                setVegetable(e.target.value);
                setIsVegetableDropdownOpen(true);
              }}
              onFocus={() => setIsVegetableDropdownOpen(true)}
              onBlur={() => setTimeout(() => setIsVegetableDropdownOpen(false), 200)}
              className="w-full px-2 py-1 text-xs rounded-md border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none bg-white relative z-10"
              placeholder="Sélectionner ou saisir"
              autoComplete="off"
            />
            {isVegetableDropdownOpen && allVegetables.filter(v => (v || '').toLowerCase().includes((vegetable || '').toLowerCase())).length > 0 && (
              <div className="absolute z-50 w-full mt-1 bg-white rounded-lg shadow-lg border border-stone-200 py-1 max-h-48 overflow-y-auto">
                {allVegetables
                  .filter(v => (v || '').toLowerCase().includes((vegetable || '').toLowerCase()))
                  .map(v => (
                    <div 
                      key={v}
                      onMouseDown={(e) => {
                        e.preventDefault(); // Prevent blur
                        setVegetable(v);
                        setIsVegetableDropdownOpen(false);
                      }}
                      className="px-3 py-1.5 text-xs text-stone-700 hover:bg-emerald-50 hover:text-emerald-700 cursor-pointer"
                    >
                      {v}
                    </div>
                  ))
                }
              </div>
            )}
          </div>

          <div className="space-y-1 md:col-span-3 relative">
            <label className="block text-[11px] font-medium text-stone-700">Variété (optionnel)</label>
            <input 
              value={variety} 
              onChange={e => {
                setVariety(e.target.value);
                setIsVarietyDropdownOpen(true);
              }}
              onFocus={() => setIsVarietyDropdownOpen(true)}
              onBlur={() => setTimeout(() => setIsVarietyDropdownOpen(false), 200)}
              className="w-full px-2 py-1 text-xs rounded-md border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none bg-white relative z-10"
              placeholder="Sélectionner ou saisir"
              autoComplete="off"
            />
            {isVarietyDropdownOpen && allVarieties.filter(v => (v || '').toLowerCase().includes((variety || '').toLowerCase())).length > 0 && (
              <div className="absolute z-50 w-full mt-1 bg-white rounded-lg shadow-lg border border-stone-200 py-1 max-h-48 overflow-y-auto">
                {allVarieties
                  .filter(v => (v || '').toLowerCase().includes((variety || '').toLowerCase()))
                  .map(v => (
                    <div 
                      key={v}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        setVariety(v);
                        setIsVarietyDropdownOpen(false);
                      }}
                      className="px-3 py-1.5 text-xs text-stone-700 hover:bg-emerald-50 hover:text-emerald-700 cursor-pointer"
                    >
                      {v}
                    </div>
                  ))
                }
              </div>
            )}
          </div>

          {/* Row 1.5: Origine */}
          <div className="space-y-1 md:col-span-6">
            <label className="block text-[11px] font-medium text-stone-700">Méthode de multiplication (Origine) *</label>
            <select 
              required
              value={origin} 
              onChange={e => setOrigin(e.target.value)}
              className="w-full px-2 py-1 text-xs rounded-md border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none bg-white"
            >
              <option value="Semis">Semis (Graine)</option>
              <option value="Bouturage">Bouturage</option>
              <option value="Marcottage">Marcottage</option>
              <option value="Division">Division</option>
              <option value="Achat">Achat de plant</option>
            </select>
          </div>

          {/* Row 2: État, Emplacement */}
          <div className="space-y-1 md:col-span-3">
            <label className="block text-[11px] font-medium text-stone-700">État actuel *</label>
            <select 
              required
              value={state} 
              onChange={e => setState(e.target.value)}
              className="w-full px-2 py-1 text-xs rounded-md border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none bg-white"
            >
              <option value="">Sélectionner</option>
              {states.map(s => <option key={s.id} value={s.value}>{s.value}</option>)}
              {state && !states.find(s => s.value === state) && (
                <option value={state}>{state}</option>
              )}
            </select>
          </div>

          <div className="space-y-1 md:col-span-3">
            <label className="block text-[11px] font-medium text-stone-700">Emplacement *</label>
            <select 
              required
              value={location} 
              onChange={e => setLocation(e.target.value)}
              className="w-full px-2 py-1 text-xs rounded-md border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none bg-white"
            >
              <option value="">Sélectionner</option>
              {locations.map(l => <option key={l.id} value={l.value}>{l.value}</option>)}
              {location && !locations.find(l => l.value === location) && (
                <option value={location}>{location} (Zone)</option>
              )}
            </select>
          </div>

          {/* Row 3: Dates */}
          <div className="space-y-1 md:col-span-2">
            <label className="block text-[11px] font-medium text-stone-700">Date de démarrage *</label>
            <input 
              type="date" 
              required
              value={dateSown}
              onChange={e => setDateSown(e.target.value)}
              className="w-full px-2 py-1 text-xs rounded-md border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none bg-white"
            />
          </div>

          <div className="space-y-1 md:col-span-2">
            <label className="block text-[11px] font-medium text-stone-700">Date repiquage</label>
            <input 
              type="date" 
              value={dateTransplanted}
              onChange={e => handleDateTransplantedChange(e.target.value)}
              className="w-full px-2 py-1 text-xs rounded-md border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div className="space-y-1 md:col-span-2">
            <label className="block text-[11px] font-medium text-stone-700">Date plantation</label>
            <input 
              type="date" 
              value={datePlanted}
              onChange={e => handleDatePlantedChange(e.target.value)}
              className="w-full px-2 py-1 text-xs rounded-md border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          {/* Row 4: Quantities */}
          <div className="space-y-1 md:col-span-2">
            <label className="block text-[11px] font-medium text-stone-700">Qté semée (optionnel)</label>
            <input 
              type="number" 
              min="1"
              value={quantity}
              onChange={e => setQuantity(e.target.value === '' ? '' : Number(e.target.value))}
              placeholder="Ex: 10"
              className="w-full px-2 py-1 text-xs rounded-md border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div className="space-y-1 md:col-span-2">
            <label className="block text-[11px] font-medium text-stone-700">Qté repiquée (optionnel)</label>
            <input 
              type="number" 
              min="0"
              value={quantityTransplanted}
              onChange={e => handleQuantityTransplantedChange(e.target.value === '' ? '' : Number(e.target.value))}
              placeholder="Ex: 8"
              className="w-full px-2 py-1 text-xs rounded-md border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div className="space-y-1 md:col-span-2">
            <label className="block text-[11px] font-medium text-stone-700">Qté plantée (optionnel)</label>
            <input 
              type="number" 
              min="0"
              value={quantityPlanted}
              onChange={e => handleQuantityPlantedChange(e.target.value === '' ? '' : Number(e.target.value))}
              placeholder="Ex: 5"
              className="w-full px-2 py-1 text-xs rounded-md border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          {/* Row 4.5: Lost Quantities */}
          <div className="space-y-1 md:col-span-3">
            <label className="block text-[11px] font-medium text-stone-700">Pertes (avant repiquage)</label>
            <input 
              type="number" 
              min="0"
              value={quantityLostSown}
              onChange={e => setQuantityLostSown(e.target.value === '' ? '' : Number(e.target.value))}
              placeholder="Ex: 2"
              className="w-full px-2 py-1 text-xs rounded-md border border-stone-200 focus:ring-2 focus:ring-red-500 outline-none"
            />
          </div>

          <div className="space-y-1 md:col-span-3">
            <label className="block text-[11px] font-medium text-stone-700">Pertes (avant plantation)</label>
            <input 
              type="number" 
              min="0"
              value={quantityLostTransplanted}
              onChange={e => setQuantityLostTransplanted(e.target.value === '' ? '' : Number(e.target.value))}
              placeholder="Ex: 1"
              className="w-full px-2 py-1 text-xs rounded-md border border-stone-200 focus:ring-2 focus:ring-red-500 outline-none"
            />
          </div>

          {/* Row 5: Action & Comments */}
          <div className="space-y-1 md:col-span-3">
            <label className="block text-[11px] font-medium text-stone-700">Action</label>
            <input 
              type="text"
              value={action}
              onChange={e => setAction(e.target.value)}
              className="w-full px-2 py-1 text-xs rounded-md border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none"
              placeholder="Ex: Semis en godets..."
            />
          </div>

          <div className="space-y-1 md:col-span-3">
            <label className="block text-[11px] font-medium text-stone-700">Commentaires</label>
            <input 
              type="text"
              value={comments}
              onChange={e => setComments(e.target.value)}
              className="w-full px-2 py-1 text-xs rounded-md border border-stone-200 focus:ring-2 focus:ring-emerald-500 outline-none"
              placeholder="Notes initiales..."
            />
          </div>

          {/* Row 6: Photo */}
          <div className="space-y-1 md:col-span-6 flex items-center gap-3 mt-1">
            <label className="block text-[11px] font-medium text-stone-700 w-12">Photo</label>
            {photo && (
              <img src={photo} alt="Aperçu" className="w-8 h-8 object-cover rounded-md border border-stone-200" />
            )}
            <label className="flex items-center justify-center gap-1.5 px-2 py-1 bg-stone-100 hover:bg-stone-200 text-stone-700 text-xs rounded-md cursor-pointer transition-colors border border-stone-200 border-dashed">
              <Camera className="w-3.5 h-3.5" />
              <span>{photo ? 'Changer' : 'Ajouter'}</span>
              <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} />
            </label>
            {photo && (
              <button type="button" onClick={() => setPhoto(undefined)} className="text-red-500 text-[11px] hover:underline">
                Supprimer
              </button>
            )}
          </div>
        </div>

        {/* Options automatiques : Journal de bord & Planning perpétuel */}
        <div className="pt-3 border-t border-stone-200/70 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-stone-700 uppercase tracking-wider">
              Actions automatiques & Synchronisation
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {/* Option 1: Journal de bord */}
            <div className={`p-2.5 rounded-lg border transition-all ${
              addToJournal 
                ? 'bg-emerald-50/80 border-emerald-300 text-emerald-950' 
                : 'bg-stone-50/70 border-stone-200 text-stone-600'
            }`}>
              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input 
                  type="checkbox"
                  checked={addToJournal}
                  onChange={e => setAddToJournal(e.target.checked)}
                  className="mt-0.5 rounded text-emerald-600 focus:ring-emerald-500 h-4 w-4 shrink-0 cursor-pointer"
                />
                <div className="space-y-0.5 flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 font-medium text-xs text-stone-900">
                    <BookOpen className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Ajouter une action au journal de bord</span>
                  </div>
                  <p className="text-[11px] text-stone-500 leading-tight">
                    Crée une note datée avec description, commentaire et statut « Fait ».
                  </p>
                </div>
              </label>
            </div>

            {/* Option 2: Planning perpétuel */}
            <div className={`p-2.5 rounded-lg border transition-all ${
              addToPerpetual 
                ? 'bg-blue-50/80 border-blue-300 text-blue-950' 
                : 'bg-stone-50/70 border-stone-200 text-stone-600'
            }`}>
              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input 
                  type="checkbox"
                  checked={addToPerpetual}
                  onChange={e => setAddToPerpetual(e.target.checked)}
                  className="mt-0.5 rounded text-blue-600 focus:ring-blue-500 h-4 w-4 shrink-0 cursor-pointer"
                />
                <div className="space-y-0.5 flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 font-medium text-xs text-stone-900">
                    <CalendarClock className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                    <span>Ajouter au planning perpétuel</span>
                  </div>
                  <p className="text-[11px] text-stone-500 leading-tight">
                    Mémorise ce geste chaque année comme repère pour vos futurs semis.
                  </p>
                </div>
              </label>
            </div>
          </div>

          {/* Configuration détaillée du planning perpétuel si activé */}
          {addToPerpetual && (
            <div className="p-3 bg-blue-50/60 rounded-lg border border-blue-200 space-y-2 animate-fade-in text-xs">
              <div className="flex items-center justify-between text-[11px] font-semibold text-blue-900">
                <span>Paramètres pour le calendrier perpétuel</span>
                <span className="text-blue-600 text-[10px]">Auto-rempli depuis la date de semis</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] text-stone-600 mb-0.5 font-medium">Catégorie de geste</label>
                  <select 
                    value={perpetualCategory}
                    onChange={e => setPerpetualCategory(e.target.value as any)}
                    className="w-full px-2 py-1 text-xs rounded border border-blue-200 bg-white focus:ring-2 focus:ring-blue-400 outline-none"
                  >
                    <option value="sowing">🌱 Semis</option>
                    <option value="planting">🪴 Plantation & Repiquage</option>
                    <option value="multiplication">🌿 Bouturage & Multiplication</option>
                    <option value="pruning">✂️ Taille & Pincement</option>
                    <option value="other">📌 Autre geste</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] text-stone-600 mb-0.5 font-medium">Mois de démarrage</label>
                  <select 
                    value={perpetualMonth}
                    onChange={e => setPerpetualMonth(Number(e.target.value))}
                    className="w-full px-2 py-1 text-xs rounded border border-blue-200 bg-white focus:ring-2 focus:ring-blue-400 outline-none"
                  >
                    {MONTH_NAMES.map((name, i) => (
                      <option key={i + 1} value={i + 1}>{name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] text-stone-600 mb-0.5 font-medium">Période du mois</label>
                  <select 
                    value={perpetualPeriod}
                    onChange={e => setPerpetualPeriod(e.target.value as any)}
                    className="w-full px-2 py-1 text-xs rounded border border-blue-200 bg-white focus:ring-2 focus:ring-blue-400 outline-none"
                  >
                    <option value="debut">Début (1-10)</option>
                    <option value="mi">Mi-mois (11-20)</option>
                    <option value="fin">Fin (21-31)</option>
                    <option value="mois_entier">Tout le mois</option>
                  </select>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-stone-100 flex justify-end gap-2">
          <button 
            type="button"
            onClick={() => onBack ? onBack() : setCurrentView('seedlings')}
            className="px-3 py-1 rounded-md text-xs font-medium text-stone-600 hover:bg-stone-100 transition-colors"
          >
            Annuler
          </button>
          <button 
            type="submit"
            className="bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-1 rounded-md text-xs font-medium shadow-sm transition-colors flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            Enregistrer
          </button>
        </div>
      </form>
    </div>
  );
}
