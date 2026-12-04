import React, { useState, useEffect, useMemo } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { CombinedEntry, JOURNAL_MONTHS, JOURNAL_QUARTERS } from '../views/Journal';
import { NoteUpdate, Season } from '../db';
import { formatDateShortFR, getSortedUpdates, toDateKey, getNoteLatestDate, parseSafeDate } from '../utils/notes';
import { X, Save, Camera, CheckCircle2, XCircle, Trash2, Calendar, Tag, Thermometer, Droplets, CloudRain, Sparkles, History, Plus, Edit2, Check, AlertTriangle, Copy, Eye, Upload, Download, FileSpreadsheet, AlertCircle, FileText, Layers, Info, HelpCircle, ArrowRight, Printer, BookOpen, Table, CheckSquare, Filter, PenLine, ArrowUpDown } from 'lucide-react';
import { compressImage, printElement } from '../utils/common';
import { fb, useFirebaseData } from '../hooks/useFirebaseData';
import { getEffectiveWeatherIndicators, matchBestWeatherIndicator, isWeatherOptionActive, WeatherIndicatorItem } from '../utils/weatherIndicators';
import { getCurrentWeather } from '../services/weatherService';
import { VoiceDictationControl } from './VoiceDictationControl';
import { ConfirmModal } from './Modals';

interface Props_0 {
  isOpen: boolean;
  onClose: () => void;
  entry: CombinedEntry | null;
  onDelete?: (id: string, type: string) => void;
  availableTags?: string[];
  rawSeedlings?: any[];
  rawTrees?: any[];
}

export function JournalEditModal({ isOpen, onClose, entry, onDelete, availableTags = [], rawSeedlings = [], rawTrees = [] }: Props_0) {
  const [title, setTitle] = useState('');
  const [tags, setTags] = useState<string[]>([]);
  const [content, setContent] = useState('');
  const [date, setDate] = useState('');
  const [statut, setStatut] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [successStatus, setSuccessStatus] = useState<'none' | 'success' | 'failure'>('none');
  const [weatherCondition, setWeatherCondition] = useState('');
  const [temperature, setTemperature] = useState('');
  const [temperatureMin, setTemperatureMin] = useState('');
  const [temperatureMax, setTemperatureMax] = useState('');
  const [rainfall, setRainfall] = useState('');
  const [updates, setUpdates] = useState<NoteUpdate[]>([]);
  const [newUpdateDate, setNewUpdateDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [newUpdateText, setNewUpdateText] = useState('');
  const [editingUpdateId, setEditingUpdateId] = useState<string | null>(null);
  const [editUpdateDate, setEditUpdateDate] = useState('');
  const [editUpdateText, setEditUpdateText] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  const { data: rawConfig } = useFirebaseData<any>('config');
  const effectiveIndicators = useMemo(() => getEffectiveWeatherIndicators(rawConfig), [rawConfig]);
  const weatherLocation = useMemo(() => {
    return (rawConfig || []).find((c: any) => c.id === 'weather_location' && c.type === 'setting')?.value || '';
  }, [rawConfig]);

  const [isFetchingWeather, setIsFetchingWeather] = useState(false);
  const [autoWeatherFeedback, setAutoWeatherFeedback] = useState<string | null>(null);

  const handleFetchAutoWeather = async () => {
    setIsFetchingWeather(true);
    setAutoWeatherFeedback(null);
    try {
      const data = await getCurrentWeather(weatherLocation);
      if (data) {
        const matched = matchBestWeatherIndicator(effectiveIndicators, {
          weatherCode: data.weatherCode,
          temperature: data.temperature,
          rainfall: data.rainfall,
          windSpeed: data.windSpeed
        });
        const finalCondition = `${matched.emoji} ${matched.label}`;
        setWeatherCondition(finalCondition);
        setTemperature(data.temperature.toString());
        if (data.tempMin !== undefined) setTemperatureMin(data.tempMin.toString());
        if (data.tempMax !== undefined) setTemperatureMax(data.tempMax.toString());
        if (data.rainfall !== undefined && data.rainfall > 0) setRainfall(data.rainfall.toString());
        if (!tags.includes('❄️ Météo & Gelée')) {
          setTags(prev => [...prev, '❄️ Météo & Gelée']);
        }
        setAutoWeatherFeedback(`✓ Validé : ${finalCondition} (${data.temperature}°C)`);
        setTimeout(() => setAutoWeatherFeedback(null), 4000);
      } else {
        setAutoWeatherFeedback("⚠️ Ville non configurée ou GPS indisponible");
        setTimeout(() => setAutoWeatherFeedback(null), 4000);
      }
    } catch (err) {
      console.error(err);
      setAutoWeatherFeedback("Erreur relevé météo");
      setTimeout(() => setAutoWeatherFeedback(null), 3000);
    } finally {
      setIsFetchingWeather(false);
    }
  };

  useEffect(() => {
    if (entry && isOpen) {
      setTitle(entry.title || '');
      setTags(entry.tags || []);
      setContent(entry.content || '');
      setDate(toDateKey(entry.date) || entry.date || new Date().toISOString().split('T')[0]);
      setStatut(entry.statut || (entry.success === true ? 'Réussite' : entry.success === false ? 'Échec' : 'Fait'));
      setPhotos(entry.photos || []);
      setSuccessStatus(
        entry.success === true ? 'success' :
        entry.success === false ? 'failure' : 'none'
      );
      setWeatherCondition(entry.weatherCondition || '');
      setTemperature(entry.temperature !== undefined ? entry.temperature.toString() : '');
      setTemperatureMin(entry.temperatureMin !== undefined ? entry.temperatureMin.toString() : '');
      setTemperatureMax(entry.temperatureMax !== undefined ? entry.temperatureMax.toString() : '');
      setRainfall(entry.rainfall !== undefined ? entry.rainfall.toString() : '');
      setUpdates(getSortedUpdates(entry.updates));
      setNewUpdateDate(new Date().toISOString().split('T')[0]);
      setNewUpdateText('');
      setEditingUpdateId(null);
    }
  }, [entry, isOpen]);

  if (!isOpen || !entry) return null;

  const handleToggleTag = (tag: string) => {
    setTags(prev => 
      prev.includes(tag) ? prev.filter(t => t !== tag) : [...prev, tag]
    );
  };

  const handleToggleWeather = (opt: any) => {
    const full = `${opt.emoji} ${opt.label}`;
    if (weatherCondition === full) {
      setWeatherCondition('');
    } else {
      setWeatherCondition(full);
      // Also attach weather tag if not present
      if (!tags.includes('❄️ Météo & Gelée')) {
        setTags(prev => [...prev, '❄️ Météo & Gelée']);
      }
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingPhoto(true);
    try {
      const base64 = await compressImage(file, 800, 800, 0.7);
      setPhotos(prev => [...prev, base64]);
    } catch (err) {
      console.error('Failed to compress image:', err);
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleRemovePhoto = (index: number) => {
    setPhotos(prev => prev.filter((_, idx) => idx !== index));
  };

  const handleAddUpdateDraft = () => {
    if (!newUpdateText.trim() || !newUpdateDate) return;
    const item: NoteUpdate = {
      id: uuidv4(),
      date: newUpdateDate,
      text: newUpdateText.trim()
    };
    setUpdates(prev => getSortedUpdates([...prev, item]));
    setNewUpdateText('');
    setNewUpdateDate(new Date().toISOString().split('T')[0]);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!content.trim() || !entry) return;

    setIsSaving(true);
    try {
      const isSuccess = successStatus === 'success' || statut.toLowerCase().includes('réussi') || statut.toLowerCase().includes('succès');
      const isFailure = successStatus === 'failure' || statut.toLowerCase().includes('échec') || statut.toLowerCase().includes('raté');

      let finalUpdates = [...updates];
      if (newUpdateText.trim() && newUpdateDate) {
        finalUpdates.push({
          id: uuidv4(),
          date: newUpdateDate,
          text: newUpdateText.trim()
        });
      }
      finalUpdates = getSortedUpdates(finalUpdates);

      if (entry.type === 'journal') {
        await fb.update('journal', entry.id, {
          title: title.trim() || undefined,
          description: title.trim() || undefined,
          statut: statut.trim() || (isSuccess ? 'Réussite' : isFailure ? 'Échec' : 'Fait'),
          commentaire: content.trim(),
          tags: tags.length > 0 ? tags : [],
          content: content.trim(),
          date,
          photos,
          updates: finalUpdates,
          successStatus: isSuccess ? 'success' : isFailure ? 'failure' : successStatus,
          success: isSuccess ? true : isFailure ? false : undefined,
          weatherCondition: weatherCondition || undefined,
          temperature: temperature.trim() !== '' ? parseFloat(temperature) : undefined,
          temperatureMin: temperatureMin.trim() !== '' ? parseFloat(temperatureMin) : undefined,
          temperatureMax: temperatureMax.trim() !== '' ? parseFloat(temperatureMax) : undefined,
          rainfall: rainfall.trim() !== '' ? parseFloat(rainfall) : undefined
        });
      } else if (entry.type === 'seedling' && entry.sourceId && entry.noteId) {
        const seedling = rawSeedlings.find((s: any) => s.id === entry.sourceId);
        if (seedling) {
          const updatedNotes = (seedling.notes || []).map((n: any) =>
            n.id === entry.noteId
              ? {
                  ...n,
                  date,
                  text: content.trim(),
                  photos,
                  updates: finalUpdates,
                  successStatus: isSuccess ? 'success' : isFailure ? 'failure' : 'none'
                }
              : n
          );
          await fb.update('seedlings', entry.sourceId, { notes: updatedNotes });
        }
      } else if (entry.type === 'tree' && entry.sourceId && entry.noteId) {
        const tree = rawTrees.find((t: any) => t.id === entry.sourceId);
        if (tree) {
          const updatedNotes = (tree.notes || []).map((n: any) =>
            n.id === entry.noteId
              ? {
                  ...n,
                  date,
                  text: content.trim(),
                  photos,
                  updates: finalUpdates,
                  successStatus: isSuccess ? 'success' : isFailure ? 'failure' : 'none'
                }
              : n
          );
          await fb.update('trees', entry.sourceId, { notes: updatedNotes });
        }
      }
      onClose();
    } catch (err) {
      console.error('Failed to update journal entry:', err);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-stone-900/50 backdrop-blur-xs flex items-center justify-center p-4 z-50 animate-in fade-in duration-150">
      <div 
        className="bg-white rounded-2xl shadow-xl border border-stone-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[90vh]"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200/80 bg-stone-50/50">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
              <Calendar className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-serif font-medium text-stone-900 text-base">Modifier l'observation</h2>
              <p className="text-xs text-stone-500">Mettez à jour le texte, la date, les photos ou le statut.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-600 hover:bg-stone-100 rounded-lg transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="p-5 space-y-4 overflow-y-auto flex-1">
          {entry.type === 'journal' ? (
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Titre de l'observation (optionnel)
              </label>
              <input
                type="text"
                value={title}
                onChange={e => setTitle(e.target.value)}
                placeholder="Ex: Première récolte de courgettes, Taille des tomates..."
                className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-white text-stone-800 placeholder:text-stone-400 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
              />
            </div>
          ) : (
            <div className="px-3 py-2 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs font-semibold text-emerald-900">
              {entry.type === 'seedling' ? 'Note de semis / plant' : 'Note d\'arbre'} : {entry.sourceName}
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1">
              Date de l'observation
            </label>
            <input
              type="date"
              required
              value={date}
              onChange={e => setDate(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-white text-stone-800 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-stone-700 mb-1 flex items-center justify-between">
              <span>Statut de l'observation</span>
              {entry.type === 'journal' && (
                <span className="text-[11px] font-normal text-stone-400">Intégration outil : {statut || 'Fait'}</span>
              )}
            </label>
            {entry.type === 'journal' ? (
              <>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 mb-2">
                  {[
                    { label: 'Fait', color: 'bg-emerald-50 text-emerald-800 border-emerald-300' },
                    { label: 'En cours', color: 'bg-amber-50 text-amber-800 border-amber-300' },
                    { label: 'À faire', color: 'bg-blue-50 text-blue-800 border-blue-300' },
                    { label: 'Réussite', color: 'bg-emerald-600 text-white border-emerald-600' },
                    { label: 'Échec', color: 'bg-red-600 text-white border-red-600' },
                    { label: 'Neutre', color: 'bg-stone-100 text-stone-700 border-stone-300' }
                  ].map(item => (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => {
                        setStatut(item.label);
                        if (item.label === 'Réussite') setSuccessStatus('success');
                        else if (item.label === 'Échec') setSuccessStatus('failure');
                        else setSuccessStatus('none');
                      }}
                      className={`py-1.5 px-2 rounded-xl border text-xs font-semibold transition-all cursor-pointer text-center ${
                        statut === item.label
                          ? 'ring-2 ring-emerald-500 shadow-2xs font-bold scale-102 ' + item.color
                          : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={statut}
                  onChange={e => setStatut(e.target.value)}
                  placeholder="Ou saisissez un statut personnalisé (ex: Validé, Récolté...)"
                  className="w-full px-3 py-1.5 text-xs rounded-xl border border-stone-200 bg-white text-stone-800 placeholder:text-stone-400 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none"
                />
              </>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => { setSuccessStatus('none'); setStatut('Neutre'); }}
                  className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer ${
                    successStatus === 'none'
                      ? 'bg-stone-100 text-stone-900 border-stone-400 ring-2 ring-emerald-500'
                      : 'bg-white border-stone-200 text-stone-600 hover:bg-stone-50'
                  }`}
                >
                  ⚪ Sans statut
                </button>
                <button
                  type="button"
                  onClick={() => { setSuccessStatus('success'); setStatut('Réussite'); }}
                  className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer inline-flex items-center justify-center gap-1 ${
                    successStatus === 'success'
                      ? 'bg-emerald-600 text-white border-emerald-600 ring-2 ring-emerald-500'
                      : 'bg-white border-stone-200 text-stone-600 hover:bg-emerald-50'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Réussite
                </button>
                <button
                  type="button"
                  onClick={() => { setSuccessStatus('failure'); setStatut('Échec'); }}
                  className={`py-2 px-3 rounded-xl border text-xs font-semibold transition-all cursor-pointer inline-flex items-center justify-center gap-1 ${
                    successStatus === 'failure'
                      ? 'bg-red-600 text-white border-red-600 ring-2 ring-red-400'
                      : 'bg-white border-stone-200 text-stone-600 hover:bg-red-50'
                  }`}
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Échec
                </button>
              </div>
            )}
          </div>

          {/* Quick Activity Tags */}
          {entry.type === 'journal' && availableTags && availableTags.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1 flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-emerald-600" />
                <span>Tags d'activités</span>
              </label>
              <div className="flex flex-wrap items-center gap-1.5">
                {availableTags.map(tag => {
                  const isSelected = tags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleToggleTag(tag)}
                      className={`px-2.5 py-0.5 rounded-full text-xs font-medium transition-all flex items-center gap-1 cursor-pointer border ${
                        isSelected
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs font-semibold'
                          : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-emerald-50 hover:text-emerald-800'
                      }`}
                    >
                      <span>{tag}</span>
                      {isSelected && <CheckCircle2 className="w-3 h-3 text-white" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Quick Weather Indicators & Temperature */}
          {entry.type === 'journal' && (
          <div className="p-3 bg-stone-50/80 rounded-xl border border-stone-200/80 space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <label className="text-xs font-semibold text-stone-700 flex items-center gap-1.5">
                <CloudRain className="w-3.5 h-3.5 text-blue-500" />
                <span>Météo & Indicateurs en 1 clic</span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleFetchAutoWeather}
                  disabled={isFetchingWeather}
                  className="px-2.5 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50 shadow-2xs"
                  title="Récupérer la météo en direct et sélectionner l'indicateur automatiquement"
                >
                  <Sparkles className={`w-3.5 h-3.5 text-blue-600 ${isFetchingWeather ? 'animate-spin' : ''}`} />
                  <span>{isFetchingWeather ? 'Relevé...' : weatherLocation ? `Météo auto (${weatherLocation})` : 'Météo auto (GPS)'}</span>
                </button>

                {weatherCondition && (
                  <button
                    type="button"
                    onClick={() => {
                      setWeatherCondition('');
                      setAutoWeatherFeedback(null);
                    }}
                    className="text-[11px] text-stone-400 hover:text-stone-600 underline cursor-pointer"
                  >
                    Effacer
                  </button>
                )}
              </div>
            </div>

            {autoWeatherFeedback && (
              <div className="p-2 bg-blue-50 border border-blue-200 text-blue-900 rounded-lg text-xs font-medium flex items-center gap-1.5 animate-fade-in">
                <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>{autoWeatherFeedback}</span>
              </div>
            )}

            {/* Weather Emojis Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-1.5">
              {effectiveIndicators.map(opt => {
                const isSelected = isWeatherOptionActive(weatherCondition, opt);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleToggleWeather(opt)}
                    className={`px-2 py-1.5 rounded-lg border text-xs font-medium flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                      isSelected ? `${opt.activeClass} ring-2 ring-emerald-500 font-bold shadow-xs scale-102` : opt.colorClass
                    }`}
                  >
                    <span className="text-sm leading-none">{opt.emoji}</span>
                    <span className="truncate">{opt.label}</span>
                    {isSelected && <CheckCircle2 className="w-3 h-3 text-white shrink-0" />}
                  </button>
                );
              })}
            </div>

            {/* Temperature & Rainfall inline inputs */}
            <div className="grid grid-cols-3 gap-2 pt-1 border-t border-stone-200/60">
              <div>
                <label className="block text-[10px] font-semibold text-stone-600 mb-0.5 flex items-center gap-1">
                  <Thermometer className="w-3 h-3 text-orange-500" />
                  <span>T° (°C)</span>
                </label>
                <input
                  type="number"
                  step="0.1"
                  value={temperature}
                  onChange={e => setTemperature(e.target.value)}
                  placeholder="ex: 18.5"
                  className="w-full px-2 py-1 text-xs rounded-lg border border-stone-200 bg-white text-stone-900 outline-none focus:ring-1 focus:ring-orange-500"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-stone-600 mb-0.5">
                  <span className="text-blue-500 font-bold">Min</span> / <span className="text-red-500 font-bold">Max</span>
                </label>
                <div className="flex items-center gap-1">
                  <input
                    type="number"
                    step="0.1"
                    value={temperatureMin}
                    onChange={e => setTemperatureMin(e.target.value)}
                    placeholder="Min"
                    className="w-1/2 px-1.5 py-1 text-xs rounded-lg border border-stone-200 bg-white text-stone-900 outline-none focus:ring-1 focus:ring-blue-500"
                  />
                  <input
                    type="number"
                    step="0.1"
                    value={temperatureMax}
                    onChange={e => setTemperatureMax(e.target.value)}
                    placeholder="Max"
                    className="w-1/2 px-1.5 py-1 text-xs rounded-lg border border-stone-200 bg-white text-stone-900 outline-none focus:ring-1 focus:ring-red-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-semibold text-stone-600 mb-0.5 flex items-center gap-1">
                  <Droplets className="w-3 h-3 text-blue-500" />
                  <span>Pluie (mm)</span>
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={rainfall}
                  onChange={e => setRainfall(e.target.value)}
                  placeholder="ex: 8"
                  className="w-full px-2 py-1 text-xs rounded-lg border border-stone-200 bg-white text-stone-900 outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>
          )}

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-stone-700">
              Contenu de la note / observation
            </label>
            <VoiceDictationControl 
              value={content}
              onChange={setContent}
            />
            <textarea
              required
              rows={4}
              value={content}
              onChange={e => setContent(e.target.value)}
              placeholder="Décrivez vos observations, la météo, un geste accompli (ou dictez oralement au micro)..."
              className="w-full px-3 py-2 text-sm rounded-xl border border-stone-200 bg-white text-stone-800 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 outline-none resize-y"
            />
          </div>

          {/* Dated Follow-up Updates Section */}
          <div className="p-3 bg-amber-50/40 rounded-xl border border-amber-200/80 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-amber-950 flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-amber-600" />
                <span>Mises à jour de suivi datées ({updates.length})</span>
              </label>
              <span className="text-[10px] text-stone-500">Conserve la date d'origine</span>
            </div>

            {updates.length > 0 && (
              <div className="space-y-1.5 border-l-2 border-amber-300 ml-1.5 pl-2.5">
                {updates.map(u => (
                  <div key={u.id} className="bg-white p-2 rounded-lg border border-stone-200/80 text-xs space-y-1">
                    {editingUpdateId === u.id ? (
                      <div className="space-y-1.5">
                        <input
                          type="date"
                          value={editUpdateDate}
                          onChange={e => setEditUpdateDate(e.target.value)}
                          className="px-2 py-0.5 text-xs rounded border border-stone-200 outline-none"
                        />
                        <textarea
                          rows={2}
                          value={editUpdateText}
                          onChange={e => setEditUpdateText(e.target.value)}
                          className="w-full px-2 py-1 text-xs rounded border border-stone-200 outline-none resize-y"
                        />
                        <div className="flex justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingUpdateId(null)}
                            className="px-2 py-0.5 text-[11px] text-stone-600 hover:bg-stone-100 rounded"
                          >
                            Annuler
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (!editUpdateText.trim() || !editUpdateDate) return;
                              setUpdates(prev => getSortedUpdates(prev.map(x => x.id === u.id ? { ...x, date: editUpdateDate, text: editUpdateText.trim() } : x)));
                              setEditingUpdateId(null);
                            }}
                            className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-600 text-white rounded inline-flex items-center gap-1"
                          >
                            <Check className="w-3 h-3" /> Valider
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <span className="inline-block text-[10px] font-bold text-amber-900 bg-amber-50 border border-amber-200 px-1.5 py-0.2 rounded">
                            {formatDateShortFR(u.date) || u.date}
                          </span>
                          <p className="text-xs text-stone-700 whitespace-pre-wrap">{u.text}</p>
                        </div>
                        <div className="flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingUpdateId(u.id);
                              setEditUpdateDate(toDateKey(u.date) || new Date().toISOString().split('T')[0]);
                              setEditUpdateText(u.text);
                            }}
                            className="p-1 text-stone-400 hover:text-emerald-600 rounded"
                            title="Modifier"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setUpdates(prev => prev.filter(x => x.id !== u.id))}
                            className="p-1 text-stone-400 hover:text-red-600 rounded"
                            title="Supprimer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="bg-white p-2.5 rounded-lg border border-amber-200/70 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-semibold text-stone-700">Nouvelle mise à jour :</span>
                <input
                  type="date"
                  value={newUpdateDate}
                  onChange={e => setNewUpdateDate(e.target.value)}
                  className="px-2 py-0.5 text-xs font-medium rounded-md border border-stone-200 outline-none focus:ring-1 focus:ring-emerald-500"
                />
              </div>
              <textarea
                rows={2}
                value={newUpdateText}
                onChange={e => setNewUpdateText(e.target.value)}
                placeholder="Ex: Reprise confirmée, apparition des bourgeons..."
                className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-stone-200 outline-none focus:ring-1 focus:ring-emerald-500 resize-y"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={!newUpdateText.trim() || !newUpdateDate}
                  onClick={handleAddUpdateDraft}
                  className="px-2.5 py-1 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-40 transition-colors cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Ajouter au suivi</span>
                </button>
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-stone-700">Photos</label>
              <label className="cursor-pointer inline-flex items-center gap-1 text-xs text-emerald-700 hover:text-emerald-800 font-medium">
                <Camera className="w-3.5 h-3.5" />
                <span>{isUploadingPhoto ? 'Chargement...' : '+ Ajouter une photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={isUploadingPhoto}
                  className="hidden"
                  onChange={handlePhotoUpload}
                />
              </label>
            </div>

            {photos.length > 0 ? (
              <div className="grid grid-cols-3 gap-2">
                {photos.map((photo, index) => (
                  <div key={index} className="relative group rounded-xl overflow-hidden border border-stone-200 aspect-video bg-stone-100">
                    <img src={photo} alt="" className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => handleRemovePhoto(index)}
                      className="absolute top-1 right-1 p-1 bg-black/60 text-white rounded-full hover:bg-red-600 transition-colors opacity-90"
                      title="Supprimer cette photo"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-stone-400 italic">Aucune photo jointe.</p>
            )}
          </div>

          <div className="pt-3 border-t border-stone-100 flex items-center justify-between">
            {onDelete && entry.type === 'journal' ? (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onDelete(entry.id, entry.type);
                }}
                className="px-3 py-2 text-xs font-medium text-red-600 hover:bg-red-50 rounded-xl transition-colors inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Supprimer
              </button>
            ) : <div />}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 text-xs font-medium text-stone-600 hover:bg-stone-100 rounded-xl transition-colors"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={isSaving || !content.trim()}
                className="px-4 py-2 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-xs transition-colors inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {isSaving ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export interface DuplicateGroup {
  key: string;
  date: string;
  content: string;
  entries: any[];
}

interface JournalDuplicatesModalProps {
  isOpen: boolean;
  onClose: () => void;
  duplicateGroups: DuplicateGroup[];
  onDeleteEntry: (id: string) => Promise<void>;
  onKeepOnlyThisEntry: (group: DuplicateGroup, keepId: string) => Promise<void>;
  onCleanAllDuplicates: () => Promise<void>;
  isProcessing?: boolean;
}

export function JournalDuplicatesModal({
  isOpen,
  onClose,
  duplicateGroups,
  onDeleteEntry,
  onKeepOnlyThisEntry,
  onCleanAllDuplicates,
  isProcessing = false
}: JournalDuplicatesModalProps) {
  const [confirmCleanAll, setConfirmCleanAll] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  if (!isOpen) return null;

  const totalRedundantCount = duplicateGroups.reduce(
    (acc, g) => acc + Math.max(0, g.entries.length - 1),
    0
  );

  const handleDeleteSingle = async (id: string, groupDate: string) => {
    setDeletingId(id);
    try {
      await onDeleteEntry(id);
      setActionFeedback(`Entrée du ${groupDate} supprimée.`);
      setTimeout(() => setActionFeedback(null), 3500);
    } catch (e) {
      console.error(e);
    } finally {
      setDeletingId(null);
    }
  };

  const handleKeepOnly = async (group: DuplicateGroup, keepId: string) => {
    setDeletingId(keepId);
    try {
      await onKeepOnlyThisEntry(group, keepId);
      setActionFeedback(`Doublons supprimés pour le groupe du ${group.date}.`);
      setTimeout(() => setActionFeedback(null), 3500);
    } catch (e) {
      console.error(e);
    } finally {
      setDeletingId(null);
    }
  };

  const handleCleanAll = async () => {
    setConfirmCleanAll(false);
    try {
      await onCleanAllDuplicates();
      setActionFeedback('Tous les doublons superflus ont été nettoyés avec succès !');
      setTimeout(() => setActionFeedback(null), 4000);
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
      <ConfirmModal
        isOpen={confirmCleanAll}
        onClose={() => setConfirmCleanAll(false)}
        title="Nettoyer tous les doublons"
        message={`Voulez-vous vraiment supprimer ${totalRedundantCount} doublon(s) superflu(s) ?\nPour chaque groupe d'entrées identiques à la même date, la première note sera conservée et les copies redondantes seront effacées.`}
        confirmText="Supprimer les doublons"
        cancelText="Annuler"
        isDanger={true}
        onConfirm={handleCleanAll}
      />

      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden border border-stone-200 animate-in fade-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="px-5 py-4 border-b border-stone-200/80 bg-stone-50/70 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 border border-amber-300/80 flex items-center justify-center text-amber-700 shrink-0">
              <Copy className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-stone-900 flex items-center gap-2">
                <span>Gestion des doublons du journal</span>
                {totalRedundantCount > 0 && (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold border border-amber-200">
                    {totalRedundantCount} doublon{totalRedundantCount > 1 ? 's' : ''}
                  </span>
                )}
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">
                Examinez les notes ayant le même contenu et la même date, et décidez de les conserver ou de les supprimer.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-700 hover:bg-stone-200/60 rounded-xl transition-colors cursor-pointer"
            title="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Action feedback */}
        {actionFeedback && (
          <div className="px-5 py-2.5 bg-emerald-50 border-b border-emerald-200 text-emerald-800 text-xs flex items-center gap-2 shrink-0">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-medium">{actionFeedback}</span>
          </div>
        )}

        {/* Scrollable list of duplicate groups */}
        <div className="p-5 overflow-y-auto space-y-4 flex-1">
          {duplicateGroups.length === 0 ? (
            <div className="text-center py-12 px-4 bg-stone-50 rounded-2xl border border-stone-200 border-dashed">
              <CheckCircle2 className="w-12 h-12 text-emerald-500 mx-auto mb-3" />
              <h3 className="text-base font-semibold text-stone-800">Aucun doublon dans le journal</h3>
              <p className="text-xs text-stone-500 max-w-md mx-auto mt-1">
                Toutes les entrées de votre journal de bord sont uniques et bien synchronisées.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold shadow-sm transition-colors cursor-pointer"
              >
                Fermer
              </button>
            </div>
          ) : (
            <>
              {/* Header banner explaining choices */}
              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200/80 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2 max-w-xl">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    <strong>{duplicateGroups.length} groupe{duplicateGroups.length > 1 ? 's' : ''} d'entrées identiques</strong> détecté{duplicateGroups.length > 1 ? 's' : ''}. Vous pouvez supprimer chaque copie individuellement ou choisir quelle note conserver.
                  </span>
                </div>
                {totalRedundantCount > 0 && (
                  <button
                    type="button"
                    onClick={() => setConfirmCleanAll(true)}
                    disabled={isProcessing}
                    className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-semibold text-xs transition-colors flex items-center gap-1.5 shadow-2xs cursor-pointer ml-auto"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Nettoyer tout ({totalRedundantCount})</span>
                  </button>
                )}
              </div>

              {/* Group items */}
              {duplicateGroups.map((group, groupIdx) => (
                <div
                  key={group.key || groupIdx}
                  className="bg-white rounded-xl border border-stone-200 shadow-2xs overflow-hidden"
                >
                  {/* Group header */}
                  <div className="px-4 py-2.5 bg-stone-50/90 border-b border-stone-200/70 flex items-center justify-between flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-lg bg-emerald-100 text-emerald-800 text-[11px] font-semibold flex items-center gap-1">
                        <Calendar className="w-3 h-3 text-emerald-600" />
                        {new Date(group.date).toLocaleDateString('fr-FR', {
                          day: 'numeric',
                          month: 'long',
                          year: 'numeric'
                        })}
                      </span>
                      <span className="text-xs font-semibold text-stone-700">
                        {group.entries.length} copies identiques
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleKeepOnly(group, group.entries[0]?.id)}
                      disabled={isProcessing || deletingId !== null}
                      className="text-[11px] text-amber-700 hover:text-amber-900 hover:underline font-medium flex items-center gap-1 cursor-pointer"
                      title="Garder automatiquement la première note et supprimer toutes les autres copies de ce groupe"
                    >
                      <Sparkles className="w-3 h-3 text-amber-600" />
                      <span>Garder la 1ère & supprimer les autres</span>
                    </button>
                  </div>

                  {/* Duplicate entries list in this group */}
                  <div className="divide-y divide-stone-100">
                    {group.entries.map((entry, idx) => {
                      const isFirst = idx === 0;
                      const isDeletingThis = deletingId === entry.id;

                      return (
                        <div
                          key={entry.id || idx}
                          className={`p-3.5 transition-colors flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 ${
                            isFirst ? 'bg-emerald-50/20' : 'bg-white hover:bg-stone-50/60'
                          }`}
                        >
                          <div className="flex-1 space-y-1.5 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`text-[10px] px-2 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                                  isFirst
                                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                    : 'bg-stone-100 text-stone-600 border border-stone-200'
                                }`}
                              >
                                {isFirst ? 'Copie originale (#1)' : `Copie doublon (#${idx + 1})`}
                              </span>

                              {entry.successStatus === 'success' || entry.success === true ? (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium inline-flex items-center gap-1">
                                  <Check className="w-2.5 h-2.5" />
                                  Réussite
                                </span>
                              ) : entry.successStatus === 'failure' || entry.success === false ? (
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200 font-medium">
                                  Échec
                                </span>
                              ) : null}

                              {entry.photos && entry.photos.length > 0 && (
                                <span className="text-[10px] text-stone-500 font-medium">
                                  📸 {entry.photos.length} photo{entry.photos.length > 1 ? 's' : ''}
                                </span>
                              )}

                              <span className="text-[10px] text-stone-400 font-mono">
                                ID: {entry.id?.substring(0, 8)}...
                              </span>
                            </div>

                            {entry.title && (
                              <h4 className="text-xs font-bold text-stone-900 truncate">
                                {entry.title}
                              </h4>
                            )}
                            <p className="text-xs text-stone-800 whitespace-pre-wrap line-clamp-3">
                              {entry.content}
                            </p>

                            {entry.photos && entry.photos.length > 0 && (
                              <div className="flex gap-1.5 overflow-x-auto pt-1">
                                {entry.photos.map((p: string, pIdx: number) => (
                                  <img
                                    key={pIdx}
                                    src={p}
                                    alt="Miniature"
                                    className="w-10 h-10 rounded-md object-cover border border-stone-200 shrink-0"
                                  />
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Individual entry actions */}
                          <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                            {!isFirst && (
                              <button
                                type="button"
                                onClick={() => handleKeepOnly(group, entry.id)}
                                disabled={isProcessing || isDeletingThis}
                                className="px-2.5 py-1 text-[11px] font-medium text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
                                title="Conserver cette note et supprimer les autres copies du groupe"
                              >
                                Garder celle-ci
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleDeleteSingle(entry.id, group.date)}
                              disabled={isProcessing || isDeletingThis}
                              className="px-2.5 py-1 text-[11px] font-medium text-red-600 hover:text-red-700 hover:bg-red-50 border border-red-200 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                              title="Supprimer cette note spécifique"
                            >
                              <Trash2 className="w-3 h-3 text-red-500" />
                              <span>{isDeletingThis ? 'Suppression...' : 'Supprimer'}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-stone-200 bg-stone-50/80 flex items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-stone-500 hidden sm:block">
            Vous pouvez fermer cette fenêtre à tout moment sans supprimer vos notes.
          </p>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-200/70 border border-stone-200 rounded-xl transition-colors cursor-pointer"
            >
              Fermer (Conserver tel quel)
            </button>
            {totalRedundantCount > 0 && (
              <button
                type="button"
                onClick={() => setConfirmCleanAll(true)}
                disabled={isProcessing}
                className="px-4 py-2 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-xl transition-colors shadow-sm flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Nettoyer tous les doublons ({totalRedundantCount})</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface Props_2 {
  isOpen: boolean;
  onClose: () => void;
  entries: CombinedEntry[];
  seasons: Season[];
  currentSeasonId: string;
}

interface ParsedImportRow {
  id: string;
  date: string;
  description: string;
  commentaire: string;
  statut: string;
  isValid: boolean;
  error?: string;
}

export function JournalIntegrationModal({
  isOpen,
  onClose,
  entries,
  seasons,
  currentSeasonId
}: Props_2) {
  const [activeTab, setActiveTab] = useState<'export' | 'import'>('export');

  // Export state
  const [exportSeason, setExportSeason] = useState<string>('all');
  const [exportScope, setExportScope] = useState<'journal_only' | 'all'>('journal_only');
  const [csvDelimiter, setCsvDelimiter] = useState<';' | ','>(';');
  const [copied, setCopied] = useState(false);

  // Import state
  const [importSeason, setImportSeason] = useState<string>(currentSeasonId !== 'all' ? currentSeasonId : (seasons[0]?.id || ''));
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [parsedRows, setParsedRows] = useState<ParsedImportRow[]>([]);
  const [fileName, setFileName] = useState<string | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [importResult, setImportResult] = useState<{ imported: number; skipped: number } | null>(null);

  // Filter entries to export
  const exportableEntries = useMemo(() => {
    return entries.filter(e => {
      if (exportScope === 'journal_only' && e.type !== 'journal') return false;
      if (exportSeason !== 'all' && e.seasonId !== exportSeason) return false;
      return true;
    });
  }, [entries, exportScope, exportSeason]);

  // Transform entries into the 4 target fields
  const formattedExportData = useMemo(() => {
    return exportableEntries.map(e => {
      // 1. Date (YYYY-MM-DD)
      const dateVal = e.date || '';

      // 2. Description (title or primary action / plant)
      let descVal = (e.description || e.title || '').trim();
      if (!descVal) {
        if (e.sourceName) {
          descVal = e.sourceName;
        } else if (e.content) {
          const firstLine = e.content.split('\n')[0].trim();
          descVal = firstLine.length > 60 ? firstLine.slice(0, 57) + '...' : firstLine;
        } else {
          descVal = 'Observation potager';
        }
      }

      // 3. Commentaire (detailed observations / notes + dated follow-ups)
      let commVal = (e.commentaire || e.content || '').trim();
      // If description was derived from first line and identical to comment, keep comment intact
      if (!commVal) {
        commVal = descVal;
      }
      const sortedUpdates = getSortedUpdates(e.updates);
      if (sortedUpdates.length > 0) {
        const followUpLines = sortedUpdates
          .map(u => `[Suivi ${formatDateShortFR(u.date) || u.date}] ${u.text}`)
          .join('\n');
        commVal = commVal ? `${commVal}\n${followUpLines}` : followUpLines;
      }

      // 4. Statut (Status text)
      let statutVal = (e.statut || '').trim();
      if (!statutVal) {
        if (e.success === true) statutVal = 'Réussite';
        else if (e.success === false) statutVal = 'Échec';
        else statutVal = 'Fait';
      }

      return {
        date: dateVal,
        description: descVal,
        commentaire: commVal,
        statut: statutVal
      };
    });
  }, [exportableEntries]);

  if (!isOpen) return null;

  // CSV Generator with UTF-8 BOM
  const generateCSVString = (delimiter: string = ';'): string => {
    const headers = ['Date', 'Description', 'Commentaire', 'Statut'];
    const escape = (val: string) => {
      const str = (val || '').toString();
      if (str.includes(delimiter) || str.includes('"') || str.includes('\n') || str.includes('\r')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const headerLine = headers.map(escape).join(delimiter);
    const lines = formattedExportData.map(row => 
      [row.date, row.description, row.commentaire, row.statut].map(escape).join(delimiter)
    );

    return '\uFEFF' + [headerLine, ...lines].join('\r\n');
  };

  const handleDownloadCSV = () => {
    const csvContent = generateCSVString(csvDelimiter);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const dateStr = new Date().toISOString().split('T')[0];
    link.download = `journal_potager_${dateStr}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadJSON = () => {
    const jsonStr = JSON.stringify(formattedExportData, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const dateStr = new Date().toISOString().split('T')[0];
    link.download = `journal_potager_${dateStr}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCopyClipboard = async () => {
    const csvContent = generateCSVString('\t'); // Tab-separated is great for pasting in Excel / Sheets
    try {
      await navigator.clipboard.writeText(csvContent.replace(/^\uFEFF/, ''));
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch (e) {
      console.error('Clipboard copy failed', e);
    }
  };

  const handleDownloadSample = () => {
    const sampleHeaders = ['Date', 'Description', 'Commentaire', 'Statut'];
    const sampleRows = [
      ['2026-04-10', 'Semis de tomates Marmande', 'Semis en terrine au chaud sur lit de terreau semis', 'Fait'],
      ['2026-04-18', 'Arrosage et aération de la serre', 'Température de 22°C sous abri, levée en cours', 'Fait'],
      ['2026-04-25', 'Repiquage en godets individuels', '32 plants vigoureux repiqués avec succès', 'Réussite'],
      ['2026-05-02', 'Désherbage de la planche carottes', 'Désherbage manuel à la gouge, arrosage fin', 'En cours'],
      ['2026-05-15', 'Plantation des courgettes en pleine terre', 'Ajout de compost mûr et paillage de foin', 'À faire']
    ];

    const escape = (val: string) => {
      if (val.includes(';') || val.includes('"')) {
        return `"${val.replace(/"/g, '""')}"`;
      }
      return val;
    };

    const csvContent = '\uFEFF' + [
      sampleHeaders.map(escape).join(';'),
      ...sampleRows.map(r => r.map(escape).join(';'))
    ].join('\r\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `modele_journal_4colonnes.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Robust CSV parser supporting quotes & newlines
  const parseCSVText = (text: string): string[][] => {
    const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    const firstLine = normalized.split('\n')[0] || '';
    
    // Auto-detect delimiter
    const semiCount = (firstLine.match(/;/g) || []).length;
    const commaCount = (firstLine.match(/,/g) || []).length;
    const tabCount = (firstLine.match(/\t/g) || []).length;
    let delimiter = ';';
    if (tabCount > semiCount && tabCount > commaCount) delimiter = '\t';
    else if (commaCount > semiCount) delimiter = ',';

    const rows: string[][] = [];
    let currentRow: string[] = [];
    let currentVal = '';
    let inQuotes = false;
    let i = 0;

    while (i < normalized.length) {
      const char = normalized[i];
      const nextChar = normalized[i + 1];

      if (inQuotes) {
        if (char === '"') {
          if (nextChar === '"') {
            currentVal += '"';
            i += 2;
            continue;
          } else {
            inQuotes = false;
            i++;
            continue;
          }
        } else {
          currentVal += char;
          i++;
          continue;
        }
      } else {
        if (char === '"') {
          inQuotes = true;
          i++;
          continue;
        } else if (char === delimiter) {
          currentRow.push(currentVal.trim());
          currentVal = '';
          i++;
          continue;
        } else if (char === '\n') {
          currentRow.push(currentVal.trim());
          if (currentRow.some(c => c.length > 0)) {
            rows.push(currentRow);
          }
          currentRow = [];
          currentVal = '';
          i++;
          continue;
        } else {
          currentVal += char;
          i++;
          continue;
        }
      }
    }

    if (currentVal.length > 0 || currentRow.length > 0) {
      currentRow.push(currentVal.trim());
      if (currentRow.some(c => c.length > 0)) {
        rows.push(currentRow);
      }
    }

    return rows;
  };

  // Normalize French and international date formats to YYYY-MM-DD
  const normalizeDate = (raw: string): string => {
    if (!raw) return new Date().toISOString().split('T')[0];
    const trimmed = raw.trim();
    // DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
    const frMatch = trimmed.match(/^(\d{1,2})[\/\-\.](\d{1,2})[\/\-\.](\d{4})$/);
    if (frMatch) {
      const d = frMatch[1].padStart(2, '0');
      const m = frMatch[2].padStart(2, '0');
      const y = frMatch[3];
      return `${y}-${m}-${d}`;
    }
    // YYYY-MM-DD
    const isoMatch = trimmed.match(/^(\d{4})[\/\-\.](\d{1,2})[\/\-\.](\d{1,2})/);
    if (isoMatch) {
      const y = isoMatch[1];
      const m = isoMatch[2].padStart(2, '0');
      const d = isoMatch[3].padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    // Fallback standard parse
    const parsed = new Date(trimmed);
    if (!isNaN(parsed.getTime())) {
      return parsed.toISOString().split('T')[0];
    }
    return new Date().toISOString().split('T')[0];
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setParseError(null);
    setImportResult(null);

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (!text) {
        setParseError("Le fichier est vide.");
        return;
      }

      try {
        if (file.name.endsWith('.json')) {
          // JSON format parsing
          const data = JSON.parse(text);
          const list = Array.isArray(data) ? data : (data.journal || data.entries || []);
          if (!Array.isArray(list) || list.length === 0) {
            setParseError("Aucune liste d'observations trouvée dans le fichier JSON.");
            return;
          }

          const rows: ParsedImportRow[] = list.map((item: any, idx: number) => {
            const rawDate = item.date || item.Date || item.jour || '';
            const desc = item.description || item.Description || item.titre || item.title || item.action || '';
            const comm = item.commentaire || item.Commentaire || item.commentaires || item.notes || item.content || item.contenu || '';
            const stat = item.statut || item.Statut || item.status || item.Status || item.etat || 'Fait';

            const cleanDate = normalizeDate(rawDate);
            const isValid = Boolean(cleanDate && (desc || comm));

            return {
              id: `json-${idx}`,
              date: cleanDate,
              description: desc || comm.slice(0, 50),
              commentaire: comm || desc,
              statut: stat,
              isValid,
              error: !isValid ? 'Date ou description manquante' : undefined
            };
          });

          setParsedRows(rows);
        } else {
          // CSV parsing
          const table = parseCSVText(text);
          if (table.length < 2) {
            setParseError("Le fichier CSV doit comporter au moins une ligne d'en-tête et une ligne de données.");
            return;
          }

          const headers = table[0].map(h => h.toLowerCase().trim().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));
          
          // Identify column indexes
          let dateIdx = headers.findIndex(h => h.includes('date') || h.includes('jour') || h === 'd');
          let descIdx = headers.findIndex(h => h.includes('desc') || h.includes('titre') || h.includes('action') || h.includes('sujet'));
          let commIdx = headers.findIndex(h => h.includes('comment') || h.includes('note') || h.includes('obs') || h.includes('detail') || h.includes('contenu'));
          let statIdx = headers.findIndex(h => h.includes('stat') || h.includes('etat') || h.includes('result'));

          // Default fallback if headers weren't named standard: 0=date, 1=desc, 2=comment, 3=statut
          if (dateIdx === -1 && table[0].length >= 1) dateIdx = 0;
          if (descIdx === -1 && table[0].length >= 2) descIdx = 1;
          if (commIdx === -1 && table[0].length >= 3) commIdx = 2;
          if (statIdx === -1 && table[0].length >= 4) statIdx = 3;

          const rows: ParsedImportRow[] = [];
          for (let r = 1; r < table.length; r++) {
            const row = table[r];
            if (!row || row.length === 0 || (row.length === 1 && !row[0])) continue;

            const rawDate = dateIdx !== -1 && row[dateIdx] ? row[dateIdx] : '';
            const desc = descIdx !== -1 && row[descIdx] ? row[descIdx] : '';
            const comm = commIdx !== -1 && row[commIdx] ? row[commIdx] : '';
            const stat = statIdx !== -1 && row[statIdx] ? row[statIdx] : 'Fait';

            const cleanDate = normalizeDate(rawDate);
            const isValid = Boolean(cleanDate && (desc || comm));

            rows.push({
              id: `csv-${r}`,
              date: cleanDate,
              description: desc || comm.slice(0, 50),
              commentaire: comm || desc,
              statut: stat || 'Fait',
              isValid,
              error: !isValid ? 'Date ou description manquante' : undefined
            });
          }

          if (rows.length === 0) {
            setParseError("Aucune ligne de données valide trouvée.");
          } else {
            setParsedRows(rows);
          }
        }
      } catch (err: any) {
        console.error('Failed to parse import file:', err);
        setParseError(`Erreur lors de la lecture du fichier : ${err.message || 'Format invalide'}`);
      }
    };

    reader.readAsText(file);
  };

  const handleExecuteImport = async () => {
    const validRows = parsedRows.filter(r => r.isValid);
    if (validRows.length === 0) return;

    setIsImporting(true);
    setImportResult(null);

    try {
      // Build index of existing items to detect duplicates if requested
      const existingSignatures = new Set<string>();
      if (skipDuplicates) {
        entries.forEach(e => {
          const normDesc = (e.description || e.title || '').trim().toLowerCase();
          const normContent = (e.commentaire || e.content || '').trim().toLowerCase();
          existingSignatures.add(`${e.date}__${normDesc}`);
          existingSignatures.add(`${e.date}__${normContent}`);
        });
      }

      let importedCount = 0;
      let skippedCount = 0;

      for (const row of validRows) {
        const normDesc = row.description.trim().toLowerCase();
        const normComm = row.commentaire.trim().toLowerCase();

        if (skipDuplicates && (
          existingSignatures.has(`${row.date}__${normDesc}`) ||
          existingSignatures.has(`${row.date}__${normComm}`)
        )) {
          skippedCount++;
          continue;
        }

        // Determine success status based on statut text
        const lowerStat = row.statut.toLowerCase();
        let successStatus: 'none' | 'success' | 'failure' = 'none';
        let successVal: boolean | undefined = undefined;

        if (lowerStat.includes('réussi') || lowerStat.includes('reussi') || lowerStat.includes('succès') || lowerStat.includes('succes')) {
          successStatus = 'success';
          successVal = true;
        } else if (lowerStat.includes('échec') || lowerStat.includes('echec') || lowerStat.includes('raté') || lowerStat.includes('rate')) {
          successStatus = 'failure';
          successVal = false;
        }

        const newEntry = {
          id: uuidv4(),
          date: row.date,
          title: row.description,
          description: row.description,
          content: row.commentaire || row.description,
          commentaire: row.commentaire,
          statut: row.statut,
          seasonId: importSeason || (seasons[0]?.id || undefined),
          isDeleted: false,
          successStatus,
          success: successVal
        };

        await fb.add('journal', newEntry);
        existingSignatures.add(`${row.date}__${normDesc}`);
        existingSignatures.add(`${row.date}__${normComm}`);
        importedCount++;
      }

      setImportResult({ imported: importedCount, skipped: skippedCount });
      setParsedRows([]);
      setFileName(null);
    } catch (err: any) {
      console.error('Import failed:', err);
      setParseError(`Erreur lors de l'enregistrement : ${err.message || 'Erreur inconnue'}`);
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-stone-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-in fade-in duration-150">
      <div 
        className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-3xl overflow-hidden flex flex-col max-h-[92vh]"
        onClick={e => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-stone-200/80 bg-stone-50/70">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-700 flex items-center justify-center shadow-2xs">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-serif font-bold text-stone-900 text-base sm:text-lg">
                  Intégration du journal de bord
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-100 text-indigo-800">
                  4 champs : Date • Description • Commentaire • Statut
                </span>
              </div>
              <p className="text-xs text-stone-500">
                Exportez ou importez vos observations en parfaite compatibilité avec votre nouvel outil
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-600 hover:bg-stone-100 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-stone-200 bg-stone-50/50 px-5 pt-2 gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('export')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-t-xl transition-all cursor-pointer border-t border-x ${
              activeTab === 'export'
                ? 'bg-white border-stone-200 text-indigo-700 shadow-2xs border-b-white -mb-px'
                : 'border-transparent text-stone-500 hover:text-stone-800 hover:bg-stone-100/60'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>Exporter vers mon outil ({formattedExportData.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`flex items-center gap-2 px-4 py-2.5 text-xs font-semibold rounded-t-xl transition-all cursor-pointer border-t border-x ${
              activeTab === 'import'
                ? 'bg-white border-stone-200 text-indigo-700 shadow-2xs border-b-white -mb-px'
                : 'border-transparent text-stone-500 hover:text-stone-800 hover:bg-stone-100/60'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Importer depuis mon outil</span>
          </button>
        </div>

        {/* Tab Contents */}
        <div className="p-5 overflow-y-auto flex-1 space-y-4">
          {/* TAB 1: EXPORT */}
          {activeTab === 'export' && (
            <div className="space-y-4">
              <div className="p-3.5 bg-indigo-50/70 rounded-xl border border-indigo-100 flex items-start gap-3 text-xs text-indigo-950">
                <Info className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-indigo-900">
                    Structure d'export conforme à votre outil :
                  </p>
                  <p className="text-indigo-800 leading-relaxed">
                    Le fichier généré contient exactement les 4 colonnes souhaitées : 
                    <span className="font-bold"> Date</span>, 
                    <span className="font-bold"> Description</span>, 
                    <span className="font-bold"> Commentaire</span>, et 
                    <span className="font-bold"> Statut</span>.
                  </p>
                </div>
              </div>

              {/* Filters for export */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Saison à exporter
                  </label>
                  <select
                    value={exportSeason}
                    onChange={e => setExportSeason(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-stone-200 bg-white text-stone-800 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none"
                  >
                    <option value="all">Toutes les saisons ({entries.length})</option>
                    {seasons.map(s => (
                      <option key={s.id} value={s.id}>{s.name}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Périmètre des données
                  </label>
                  <select
                    value={exportScope}
                    onChange={e => setExportScope(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-stone-200 bg-white text-stone-800 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none"
                  >
                    <option value="journal_only">Journal & observations seules</option>
                    <option value="all">Tout le registre (avec semis & arbres)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    Séparateur CSV
                  </label>
                  <select
                    value={csvDelimiter}
                    onChange={e => setCsvDelimiter(e.target.value as any)}
                    className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-stone-200 bg-white text-stone-800 focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 outline-none"
                  >
                    <option value=";">Point-virgule ( ; ) – Standard Excel France</option>
                    <option value=",">Virgule ( , ) – Standard US / Web</option>
                  </select>
                </div>
              </div>

              {/* Preview table of exported data */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-semibold text-stone-700">
                    Aperçu des données prêtes à être exportées ({formattedExportData.length} lignes) :
                  </span>
                </div>
                <div className="border border-stone-200 rounded-xl overflow-hidden shadow-2xs max-h-48 overflow-y-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 font-semibold sticky top-0">
                      <tr>
                        <th className="px-3 py-2 w-28">Date</th>
                        <th className="px-3 py-2 w-48">Description</th>
                        <th className="px-3 py-2">Commentaire</th>
                        <th className="px-3 py-2 w-28">Statut</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-100">
                      {formattedExportData.slice(0, 5).map((row, idx) => (
                        <tr key={idx} className="hover:bg-stone-50/50">
                          <td className="px-3 py-2 font-mono text-stone-600">{row.date}</td>
                          <td className="px-3 py-2 font-medium text-stone-800 truncate max-w-[180px]">{row.description}</td>
                          <td className="px-3 py-2 text-stone-600 truncate max-w-[240px]">{row.commentaire}</td>
                          <td className="px-3 py-2">
                            <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-stone-100 text-stone-700">
                              {row.statut}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {formattedExportData.length > 5 && (
                    <div className="p-2 bg-stone-50 text-center text-[11px] text-stone-500 border-t border-stone-200">
                      ... et {formattedExportData.length - 5} autres lignes prêtes dans l'export.
                    </div>
                  )}
                  {formattedExportData.length === 0 && (
                    <div className="p-6 text-center text-stone-400 italic text-xs">
                      Aucune observation trouvée pour ces filtres.
                    </div>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-2 flex flex-wrap items-center justify-between gap-2 border-t border-stone-100">
                <button
                  type="button"
                  onClick={handleCopyClipboard}
                  disabled={formattedExportData.length === 0}
                  className="px-3 py-2 bg-stone-100 hover:bg-stone-200 text-stone-700 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  title="Copier les données tabulées pour coller directement dans Excel ou un tableur"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-stone-500" />}
                  <span>{copied ? 'Copié dans le presse-papier !' : 'Copier pour tableur (Presse-papier)'}</span>
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadJSON}
                    disabled={formattedExportData.length === 0}
                    className="px-3.5 py-2 bg-white hover:bg-stone-50 text-stone-700 border border-stone-200 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <FileText className="w-3.5 h-3.5 text-stone-500" />
                    <span>Télécharger JSON</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleDownloadCSV}
                    disabled={formattedExportData.length === 0}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Télécharger CSV (Excel FR)</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: IMPORT */}
          {activeTab === 'import' && (
            <div className="space-y-4">
              <div className="p-3.5 bg-emerald-50/80 rounded-xl border border-emerald-200 flex items-start justify-between gap-3 text-xs">
                <div className="flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold text-emerald-950">
                      Importez vos données depuis votre nouvel outil
                    </p>
                    <p className="text-emerald-800 leading-relaxed">
                      Le fichier peut être un <span className="font-bold">CSV</span> ou <span className="font-bold">JSON</span>. 
                      Les 4 colonnes (<span className="font-semibold">Date, Description, Commentaire, Statut</span>) 
                      sont reconnues automatiquement (avec ou sans accents, séparateurs ; ou ,).
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleDownloadSample}
                  className="shrink-0 px-2.5 py-1 bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg font-semibold text-[11px] inline-flex items-center gap-1 transition-colors cursor-pointer"
                  title="Télécharger un fichier CSV modèle prêt à remplir"
                >
                  <Download className="w-3 h-3 text-emerald-600" />
                  <span>Modèle CSV exemple</span>
                </button>
              </div>

              {/* Upload Drop Zone */}
              <div className="border-2 border-dashed border-stone-200 hover:border-indigo-400 rounded-2xl p-6 text-center bg-stone-50/50 hover:bg-indigo-50/20 transition-all">
                <input
                  type="file"
                  accept=".csv,.txt,.tsv,.json"
                  id="journal-import-input"
                  className="hidden"
                  onChange={handleFileUpload}
                />
                <label 
                  htmlFor="journal-import-input"
                  className="cursor-pointer flex flex-col items-center justify-center space-y-2"
                >
                  <div className="w-12 h-12 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-600 flex items-center justify-center">
                    <Upload className="w-6 h-6" />
                  </div>
                  <div>
                    <span className="text-xs font-bold text-indigo-700 hover:text-indigo-800 underline">
                      Cliquez pour choisir un fichier
                    </span>
                    <span className="text-xs text-stone-500"> ou glissez-le ici</span>
                  </div>
                  <p className="text-[11px] text-stone-400">
                    Fichiers acceptés : .csv, .json, .txt (détection automatique des 4 colonnes)
                  </p>
                </label>
              </div>

              {/* File feedback */}
              {fileName && (
                <div className="p-3 bg-stone-100 rounded-xl border border-stone-200 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-indigo-600" />
                    <span className="font-semibold text-stone-800">{fileName}</span>
                    {parsedRows.length > 0 && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800">
                        {parsedRows.filter(r => r.isValid).length} ligne(s) valide(s)
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFileName(null);
                      setParsedRows([]);
                      setParseError(null);
                    }}
                    className="text-stone-400 hover:text-stone-600 p-1"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Error Banner */}
              {parseError && (
                <div className="p-3 bg-red-50 border border-red-200 text-red-800 rounded-xl text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>{parseError}</span>
                </div>
              )}

              {/* Success Result */}
              {importResult && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-center justify-between gap-2 animate-fade-in">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="font-semibold">
                      {importResult.imported} observation(s) importée(s) avec succès dans le journal !
                      {importResult.skipped > 0 && ` (${importResult.skipped} doublon(s) ignoré(s))`}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setImportResult(null)}
                    className="text-emerald-700 hover:text-emerald-900 p-0.5"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {/* Preview of Parsed Rows */}
              {parsedRows.length > 0 && (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-stone-50 rounded-xl border border-stone-200">
                    <div>
                      <label className="block text-xs font-semibold text-stone-700 mb-1">
                        Saison d'affectation
                      </label>
                      <select
                        value={importSeason}
                        onChange={e => setImportSeason(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs rounded-xl border border-stone-200 bg-white text-stone-800 outline-none"
                      >
                        {seasons.map(s => (
                          <option key={s.id} value={s.id}>{s.name}</option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center pt-5">
                      <label className="flex items-center gap-2 text-xs text-stone-700 font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={skipDuplicates}
                          onChange={e => setSkipDuplicates(e.target.checked)}
                          className="rounded text-indigo-600 focus:ring-indigo-500"
                        />
                        <span>Ignorer les entrées déjà présentes (éviter les doublons)</span>
                      </label>
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-semibold text-stone-700">
                        Aperçu des colonnes détectées :
                      </span>
                    </div>

                    <div className="border border-stone-200 rounded-xl overflow-hidden shadow-2xs max-h-52 overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-stone-50 border-b border-stone-200 text-stone-600 font-semibold sticky top-0">
                          <tr>
                            <th className="px-3 py-2 w-28">Date</th>
                            <th className="px-3 py-2 w-44">Description</th>
                            <th className="px-3 py-2">Commentaire</th>
                            <th className="px-3 py-2 w-28">Statut</th>
                            <th className="px-2 py-2 w-16 text-center">État</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-100">
                          {parsedRows.slice(0, 10).map((row, idx) => (
                            <tr key={idx} className={row.isValid ? 'hover:bg-stone-50/50' : 'bg-red-50/30'}>
                              <td className="px-3 py-2 font-mono text-stone-700">{row.date}</td>
                              <td className="px-3 py-2 font-medium text-stone-900 truncate max-w-[160px]">{row.description}</td>
                              <td className="px-3 py-2 text-stone-600 truncate max-w-[220px]">{row.commentaire}</td>
                              <td className="px-3 py-2">
                                <span className="px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-stone-100 text-stone-700">
                                  {row.statut}
                                </span>
                              </td>
                              <td className="px-2 py-2 text-center">
                                {row.isValid ? (
                                  <span className="text-emerald-600 font-bold" title="Ligne valide">✓</span>
                                ) : (
                                  <span className="text-red-500 font-bold" title={row.error}>✕</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {parsedRows.length > 10 && (
                        <div className="p-2 bg-stone-50 text-center text-[11px] text-stone-500 border-t border-stone-200">
                          ... et {parsedRows.length - 10} autres lignes prêtes à être importées.
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Execute Button */}
                  <div className="pt-2 flex justify-end">
                    <button
                      type="button"
                      onClick={handleExecuteImport}
                      disabled={isImporting || parsedRows.filter(r => r.isValid).length === 0}
                      className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-2 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>
                        {isImporting 
                          ? 'Importation en cours...' 
                          : `Importer les ${parsedRows.filter(r => r.isValid).length} observations`
                        }
                      </span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-stone-200/80 bg-stone-50 flex items-center justify-between text-xs text-stone-500">
          <span>Format : Date (AAAA-MM-JJ), Description, Commentaire, Statut</span>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 bg-white hover:bg-stone-100 text-stone-700 border border-stone-200 rounded-lg font-medium cursor-pointer"
          >
            Fermer
          </button>
        </div>
      </div>
    </div>
  );
}

export type JournalPrintLayout = 'chronicle' | 'table' | 'experience_review' | 'by_plant' | 'calendar';
export type JournalPrintScope = 'filtered' | 'all' | 'season' | 'success_only' | 'failure_only';

export interface JournalPrintModalProps {
  isOpen: boolean;
  onClose: () => void;
  entries: CombinedEntry[];
  filteredEntries: CombinedEntry[];
  seasons: Season[];
  currentSeasonId?: string;
  activeFilterSeason?: string;
  activeSearchTerm?: string;
  activeFilterYear?: string;
  activeFilterQuarter?: string;
  activeFilterMonth?: string;
}

export function JournalPrintModal({
  isOpen,
  onClose,
  entries,
  filteredEntries,
  seasons,
  currentSeasonId,
  activeFilterSeason = 'all',
  activeSearchTerm = '',
  activeFilterYear = 'all',
  activeFilterQuarter = 'all',
  activeFilterMonth = 'all'
}: JournalPrintModalProps) {
  const currentYear = new Date().getFullYear();

  // Print controls
  const [layoutMode, setLayoutMode] = useState<JournalPrintLayout>('chronicle');
  const [printScope, setPrintScope] = useState<JournalPrintScope>('filtered');
  const [selectedSeasonId, setSelectedSeasonId] = useState<string>(
    activeFilterSeason !== 'all' ? activeFilterSeason : (currentSeasonId || (seasons[0]?.id || 'all'))
  );
  const [orientation, setOrientation] = useState<'portrait' | 'landscape'>('portrait');
  const [scale, setScale] = useState<number>(90);

  // Date filters for print
  const [printYear, setPrintYear] = useState<string>(activeFilterYear || 'all');
  const [printQuarter, setPrintQuarter] = useState<string>(activeFilterQuarter || 'all');
  const [printMonth, setPrintMonth] = useState<string>(activeFilterMonth || 'all');

  useEffect(() => {
    if (isOpen) {
      setPrintYear(activeFilterYear || 'all');
      setPrintQuarter(activeFilterQuarter || 'all');
      setPrintMonth(activeFilterMonth || 'all');
    }
  }, [isOpen, activeFilterYear, activeFilterQuarter, activeFilterMonth]);

  // Customization options
  const [docTitle, setDocTitle] = useState<string>('Journal de Bord du Potager');
  const [docSubtitle, setDocSubtitle] = useState<string>(`Observations, bilans et chroniques de culture • ${currentYear}`);
  const [includePhotos, setIncludePhotos] = useState<boolean>(true);
  const [showStatusBadges, setShowStatusBadges] = useState<boolean>(true);
  const [showFieldNotes, setShowFieldNotes] = useState<boolean>(true);
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  const availableYears = useMemo(() => {
    const yearSet = new Set<string>();
    const currentY = new Date().getFullYear().toString();
    yearSet.add(currentY);
    (entries || []).forEach(e => {
      const candidateDates = [e.date, ...(e.updates || []).map(u => u.date)];
      candidateDates.forEach(dtStr => {
        const d = parseSafeDate(dtStr);
        if (d) {
          yearSet.add(d.getFullYear().toString());
        }
      });
    });
    return Array.from(yearSet).sort((a, b) => b.localeCompare(a));
  }, [entries]);

  const dateFilterSummary = useMemo(() => {
    const parts: string[] = [];
    if (printYear !== 'all') parts.push(`Année ${printYear}`);
    if (printQuarter !== 'all') {
      const q = JOURNAL_QUARTERS.find(x => x.value === printQuarter);
      parts.push(q ? q.shortLabel : printQuarter);
    }
    if (printMonth !== 'all') {
      const m = JOURNAL_MONTHS.find(x => x.value === printMonth);
      parts.push(m ? m.label : `Mois ${printMonth}`);
    }
    return parts.length > 0 ? parts.join(' • ') : null;
  }, [printYear, printQuarter, printMonth]);

  // Compute targeted entries according to chosen scope and temporal filters
  const targetEntries = useMemo(() => {
    let list: CombinedEntry[] = [];

    if (printScope === 'filtered') {
      list = [...filteredEntries];
    } else if (printScope === 'all') {
      list = [...entries];
    } else if (printScope === 'season') {
      if (selectedSeasonId === 'all') {
        list = [...entries];
      } else {
        list = entries.filter(e => e.seasonId === selectedSeasonId);
      }
    } else if (printScope === 'success_only') {
      list = entries.filter(e => e.success === true);
    } else if (printScope === 'failure_only') {
      list = entries.filter(e => e.success === false);
    } else {
      list = [...entries];
    }

    // Apply Year / Quarter / Month refinement if not in filtered mode
    if (printScope !== 'filtered') {
      if (printYear !== 'all') {
        list = list.filter(e => {
          const candidates = [e.date, ...getSortedUpdates(e.updates).map(u => u.date)];
          return candidates.some(dtStr => {
            const d = parseSafeDate(dtStr);
            return d !== null && d.getFullYear().toString() === printYear;
          });
        });
      }

      if (printQuarter !== 'all') {
        list = list.filter(e => {
          const candidates = [e.date, ...getSortedUpdates(e.updates).map(u => u.date)];
          return candidates.some(dtStr => {
            const d = parseSafeDate(dtStr);
            if (!d) return false;
            const m = d.getMonth() + 1;
            const q = m <= 3 ? 'Q1' : m <= 6 ? 'Q2' : m <= 9 ? 'Q3' : 'Q4';
            return q === printQuarter;
          });
        });
      }

      if (printMonth !== 'all') {
        list = list.filter(e => {
          const candidates = [e.date, ...getSortedUpdates(e.updates).map(u => u.date)];
          return candidates.some(dtStr => {
            const d = parseSafeDate(dtStr);
            if (!d) return false;
            const m = d.getMonth() + 1;
            return m.toString() === printMonth;
          });
        });
      }
    }

    return list.sort((a, b) => {
      const dateA = parseSafeDate(a.latestDate || getNoteLatestDate(a.date, a.updates))?.getTime() ?? 0;
      const dateB = parseSafeDate(b.latestDate || getNoteLatestDate(b.date, b.updates))?.getTime() ?? 0;
      return sortOrder === 'desc' ? dateB - dateA : dateA - dateB;
    });
  }, [printScope, filteredEntries, entries, selectedSeasonId, sortOrder, printYear, printQuarter, printMonth]);

  // Derived metrics
  const successCount = useMemo(() => targetEntries.filter(e => e.success === true).length, [targetEntries]);
  const failureCount = useMemo(() => targetEntries.filter(e => e.success === false).length, [targetEntries]);
  const neutralCount = useMemo(() => targetEntries.filter(e => e.success === undefined).length, [targetEntries]);
  const photoCount = useMemo(() => targetEntries.reduce((sum, e) => sum + (e.photos?.length || 0), 0), [targetEntries]);

  // Entries grouped by plant / source for "by_plant" layout
  const entriesByPlant = useMemo(() => {
    const map = new Map<string, CombinedEntry[]>();
    targetEntries.forEach(e => {
      const key = e.sourceName || (e.type === 'journal' ? 'Observations générales' : 'Autres notes');
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(e);
    });
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [targetEntries]);

  // Entries split for "experience_review" (Successes vs Failures)
  const experienceSuccesses = useMemo(() => targetEntries.filter(e => e.success === true), [targetEntries]);
  const experienceFailures = useMemo(() => targetEntries.filter(e => e.success === false), [targetEntries]);
  const experienceObservations = useMemo(() => targetEntries.filter(e => e.success === undefined), [targetEntries]);

  if (!isOpen) return null;

  const handlePrint = () => {
    printElement('journal-printable-area', docTitle, {
      orientation,
      scale,
      hideHeader: true,
      extraStyles: `
        @media print {
          body {
            background-color: white !important;
            padding: 8mm;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .page-break-inside-avoid {
            break-inside: avoid;
            page-break-inside: avoid;
          }
          .page-break-after {
            page-break-after: always;
            break-after: page;
          }
          table {
            border-collapse: collapse !important;
            width: 100% !important;
          }
          th, td {
            border-color: #d6d3d1 !important;
          }
        }
      `
    });
  };

  const getSeasonName = (seasonId?: string) => {
    if (!seasonId) return null;
    const s = seasons.find(x => x.id === seasonId);
    return s ? s.name : null;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/50 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl border border-stone-200 w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
        
        {/* Modal Header */}
        <div className="p-4 sm:p-5 border-b border-stone-100 flex items-center justify-between bg-stone-50/70 shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-100 text-emerald-700 rounded-xl shadow-xs">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-serif text-lg sm:text-xl font-medium text-stone-900">
                  Module d'Impression du Journal de Bord
                </h3>
                <span className="text-[11px] font-semibold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full border border-emerald-200">
                  Édition Papier & PDF
                </span>
              </div>
              <p className="text-xs text-stone-500 mt-0.5">
                Mise en page de vos chroniques, retours d'expérience et observations de culture pour carnet ou archivage.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-stone-400 hover:text-stone-600 rounded-xl hover:bg-stone-100 transition-colors"
            title="Fermer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Configuration Bar */}
        <div className="p-4 bg-stone-50/90 border-b border-stone-200/80 shrink-0 space-y-3">
          
          {/* Row 1: Layout Mode & Scope */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Layout selector */}
            <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-stone-200 shadow-2xs">
              <button
                type="button"
                onClick={() => { setLayoutMode('chronicle'); setOrientation('portrait'); }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                  layoutMode === 'chronicle' ? 'bg-emerald-600 text-white font-semibold shadow-xs' : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Chronique de bord</span>
              </button>

              <button
                type="button"
                onClick={() => { setLayoutMode('table'); setOrientation('landscape'); }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                  layoutMode === 'table' ? 'bg-emerald-600 text-white font-semibold shadow-xs' : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                <Table className="w-3.5 h-3.5" />
                <span>Registre compact (Tableau)</span>
              </button>

              <button
                type="button"
                onClick={() => { setLayoutMode('experience_review'); setOrientation('portrait'); }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                  layoutMode === 'experience_review' ? 'bg-emerald-600 text-white font-semibold shadow-xs' : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                <span>Bilan Réussites & Échecs</span>
              </button>

              <button
                type="button"
                onClick={() => { setLayoutMode('by_plant'); setOrientation('portrait'); }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                  layoutMode === 'by_plant' ? 'bg-emerald-600 text-white font-semibold shadow-xs' : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Par Plante / Culture</span>
              </button>

              <button
                type="button"
                onClick={() => { setLayoutMode('calendar'); setOrientation('landscape'); }}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer ${
                  layoutMode === 'calendar' ? 'bg-emerald-600 text-white font-semibold shadow-xs' : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Calendrier</span>
              </button>
            </div>

            {/* Scope selector */}
            <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-stone-200 text-xs shadow-2xs">
              <span className="text-stone-400 pl-2 pr-1 font-medium flex items-center gap-1">
                <Filter className="w-3 h-3" />
                Périmètre :
              </span>
              <button
                type="button"
                onClick={() => setPrintScope('filtered')}
                className={`px-2.5 py-1 rounded-md transition-all ${
                  printScope === 'filtered' ? 'bg-stone-800 text-white font-semibold' : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                Filtre en cours ({filteredEntries.length})
              </button>
              <button
                type="button"
                onClick={() => setPrintScope('all')}
                className={`px-2.5 py-1 rounded-md transition-all ${
                  printScope === 'all' ? 'bg-stone-800 text-white font-semibold' : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                Tout le journal ({entries.length})
              </button>
              <button
                type="button"
                onClick={() => setPrintScope('success_only')}
                className={`px-2.5 py-1 rounded-md transition-all ${
                  printScope === 'success_only' ? 'bg-stone-800 text-white font-semibold' : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                ✅ Réussites ({entries.filter(e => e.success === true).length})
              </button>
              <button
                type="button"
                onClick={() => setPrintScope('failure_only')}
                className={`px-2.5 py-1 rounded-md transition-all ${
                  printScope === 'failure_only' ? 'bg-stone-800 text-white font-semibold' : 'text-stone-600 hover:bg-stone-100'
                }`}
              >
                ⚠️ Échecs ({entries.filter(e => e.success === false).length})
              </button>
            </div>

            {/* Date filter: Année, Trimestre, Mois, Tout */}
            <div className="flex items-center gap-1.5 bg-white p-1 rounded-xl border border-stone-200 text-xs shadow-2xs">
              <span className="text-stone-400 pl-2 pr-1 font-medium flex items-center gap-1">
                <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                Période :
              </span>
              <button
                type="button"
                onClick={() => {
                  setPrintYear('all');
                  setPrintQuarter('all');
                  setPrintMonth('all');
                }}
                className={`px-2 py-1 rounded-md transition-all cursor-pointer font-medium ${
                  printYear === 'all' && printQuarter === 'all' && printMonth === 'all'
                    ? 'bg-emerald-600 text-white font-semibold shadow-2xs'
                    : 'text-stone-600 hover:bg-stone-100'
                }`}
                title="Toutes les dates sans restriction"
              >
                Tout
              </button>

              <select
                value={printYear}
                onChange={e => setPrintYear(e.target.value)}
                className={`px-2 py-1 rounded-md border text-xs outline-none cursor-pointer ${
                  printYear !== 'all' ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold' : 'bg-stone-50 border-stone-200 text-stone-700'
                }`}
                title="Filtrer par année"
              >
                <option value="all">Toutes les années</option>
                {availableYears.map(yr => (
                  <option key={yr} value={yr}>Année {yr}</option>
                ))}
              </select>

              <select
                value={printQuarter}
                onChange={e => {
                  const q = e.target.value;
                  setPrintQuarter(q);
                  if (q !== 'all' && printMonth !== 'all') {
                    const qObj = JOURNAL_QUARTERS.find(x => x.value === q);
                    if (qObj && !qObj.months.includes(Number(printMonth))) {
                      setPrintMonth('all');
                    }
                  }
                }}
                className={`px-2 py-1 rounded-md border text-xs outline-none cursor-pointer ${
                  printQuarter !== 'all' ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold' : 'bg-stone-50 border-stone-200 text-stone-700'
                }`}
                title="Filtrer par trimestre"
              >
                <option value="all">Tous trimestres</option>
                {JOURNAL_QUARTERS.map(q => (
                  <option key={q.value} value={q.value}>{q.shortLabel}</option>
                ))}
              </select>

              <select
                value={printMonth}
                onChange={e => {
                  const m = e.target.value;
                  setPrintMonth(m);
                  if (m !== 'all') {
                    const monthNum = Number(m);
                    const q = monthNum <= 3 ? 'Q1' : monthNum <= 6 ? 'Q2' : monthNum <= 9 ? 'Q3' : 'Q4';
                    setPrintQuarter(q);
                  }
                }}
                className={`px-2 py-1 rounded-md border text-xs outline-none cursor-pointer ${
                  printMonth !== 'all' ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-semibold' : 'bg-stone-50 border-stone-200 text-stone-700'
                }`}
                title="Filtrer par mois"
              >
                <option value="all">Tous mois</option>
                {JOURNAL_MONTHS.map(m => (
                  <option key={m.value} value={m.value}>{m.label}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Row 2: Print Settings & Toggles */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-stone-600 pt-2 border-t border-stone-200/70">
            <div className="flex items-center gap-4 flex-wrap">
              {/* Orientation */}
              <div className="flex items-center gap-2">
                <span className="text-stone-400 font-medium">Format :</span>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    name="journal_orientation"
                    checked={orientation === 'portrait'}
                    onChange={() => setOrientation('portrait')}
                    className="text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Portrait (A4)</span>
                </label>
                <label className="flex items-center gap-1 cursor-pointer">
                  <input
                    type="radio"
                    name="journal_orientation"
                    checked={orientation === 'landscape'}
                    onChange={() => setOrientation('landscape')}
                    className="text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Paysage (A4)</span>
                </label>
              </div>

              {/* Scale */}
              <div className="flex items-center gap-2">
                <span className="text-stone-400 font-medium">Échelle :</span>
                <select
                  value={scale}
                  onChange={(e) => setScale(Number(e.target.value))}
                  className="px-2 py-1 bg-white border border-stone-200 rounded-lg text-xs outline-none"
                >
                  <option value={75}>75% (très compact)</option>
                  <option value={85}>85% (compact)</option>
                  <option value={90}>90% (recommandé)</option>
                  <option value={100}>100% (standard)</option>
                </select>
              </div>

              {/* Photos Toggle */}
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={includePhotos}
                  onChange={(e) => setIncludePhotos(e.target.checked)}
                  className="rounded text-emerald-600 focus:ring-emerald-500"
                />
                <span className="flex items-center gap-1">
                  <Camera className="w-3.5 h-3.5 text-stone-500" />
                  Inclure les photos
                </span>
              </label>

              {/* Status Badges */}
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showStatusBadges}
                  onChange={(e) => setShowStatusBadges(e.target.checked)}
                  className="rounded text-emerald-600 focus:ring-emerald-500"
                />
                <span>Badges de réussite/échec</span>
              </label>

              {/* Field Notes Area */}
              <label className="flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showFieldNotes}
                  onChange={(e) => setShowFieldNotes(e.target.checked)}
                  className="rounded text-emerald-600 focus:ring-emerald-500"
                />
                <span>Zone de notes manuscrites</span>
              </label>

              {/* Sort Order */}
              <div className="flex items-center gap-1.5">
                <ArrowUpDown className="w-3 h-3 text-stone-400" />
                <select
                  value={sortOrder}
                  onChange={(e) => setSortOrder(e.target.value as 'desc' | 'asc')}
                  className="px-2 py-1 bg-white border border-stone-200 rounded-lg text-xs outline-none"
                >
                  <option value="desc">Plus récent en premier</option>
                  <option value="asc">Ordre chronologique ancien</option>
                </select>
              </div>
            </div>

            <div className="text-stone-500 font-medium text-[11px] bg-stone-100 px-2.5 py-1 rounded-lg">
              {targetEntries.length} note(s) • {successCount} succès • {failureCount} échec(s)
            </div>
          </div>

          {/* Row 3: Document Title & Subtitle */}
          <div className="pt-2 border-t border-stone-200/50 flex flex-col sm:flex-row items-center gap-2">
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <span className="text-[11px] text-stone-400 font-medium whitespace-nowrap">Titre du document :</span>
              <input
                type="text"
                value={docTitle}
                onChange={(e) => setDocTitle(e.target.value)}
                className="px-2.5 py-1 bg-white border border-stone-200 rounded-lg text-xs font-semibold text-stone-800 w-full sm:w-64 outline-none focus:ring-1 focus:ring-emerald-500"
                placeholder="Titre imprimé..."
              />
            </div>
            <div className="flex items-center gap-2 w-full sm:flex-1">
              <span className="text-[11px] text-stone-400 font-medium whitespace-nowrap">Sous-titre :</span>
              <input
                type="text"
                value={docSubtitle}
                onChange={(e) => setDocSubtitle(e.target.value)}
                className="px-2.5 py-1 bg-white border border-stone-200 rounded-lg text-xs text-stone-600 w-full outline-none focus:ring-1 focus:ring-emerald-500"
                placeholder="Sous-titre imprimé..."
              />
            </div>
          </div>

        </div>

        {/* Printable Preview Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-stone-100/70 custom-scrollbar">
          
          <div
            id="journal-printable-area"
            className="bg-white p-6 sm:p-8 rounded-xl shadow-md border border-stone-200 mx-auto max-w-full text-stone-900"
            style={{ minHeight: '650px' }}
          >
            {/* Printable Document Header */}
            <div className="border-b-2 border-emerald-700 pb-4 mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl bg-emerald-700 text-white flex items-center justify-center font-serif font-bold text-2xl shadow-xs">
                  📖
                </div>
                <div>
                  <h1 className="text-xl sm:text-2xl font-serif font-bold text-stone-900 m-0">
                    {docTitle}
                  </h1>
                  <p className="text-xs text-stone-500 mt-0.5">
                    {docSubtitle}
                  </p>
                </div>
              </div>

              <div className="flex flex-col items-end text-right text-[11px] text-stone-500">
                <div className="font-semibold text-stone-700">
                  Édition du {new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-1 justify-end">
                  {dateFilterSummary && (
                    <span className="bg-emerald-100 text-emerald-900 border border-emerald-300 font-semibold px-2 py-0.5 rounded text-[10px]">
                      📅 {dateFilterSummary}
                    </span>
                  )}
                  <span className="bg-stone-100 text-stone-700 font-medium px-2 py-0.5 rounded text-[10px]">
                    {targetEntries.length} observation(s)
                  </span>
                  {successCount > 0 && (
                    <span className="bg-emerald-50 text-emerald-800 border border-emerald-200 font-medium px-2 py-0.5 rounded text-[10px]">
                      {successCount} réussite(s)
                    </span>
                  )}
                  {failureCount > 0 && (
                    <span className="bg-rose-50 text-rose-800 border border-rose-200 font-medium px-2 py-0.5 rounded text-[10px]">
                      {failureCount} échec(s)
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Layout 1: Chronicle / Timeline Cards */}
            {layoutMode === 'chronicle' && (
              <div className="space-y-4">
                {targetEntries.length === 0 ? (
                  <div className="p-8 text-center text-stone-400 italic">
                    Aucune entrée du journal ne correspond aux critères sélectionnés.
                  </div>
                ) : (
                  targetEntries.map((entry, index) => {
                    const sortedUpdates = getSortedUpdates(entry.updates);
                    const latestDate = entry.latestDate || getNoteLatestDate(entry.date, sortedUpdates);
                    const hasUpdates = sortedUpdates.length > 0;
                    const entryDate = parseSafeDate(entry.date) || new Date(entry.date);
                    const formattedDate = entryDate.toLocaleDateString('fr-FR', {
                      weekday: 'long',
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric'
                    });
                    const seasonName = getSeasonName(entry.seasonId);

                    return (
                      <div
                        key={entry.id || index}
                        className="page-break-inside-avoid border border-stone-200 rounded-xl p-4 bg-white shadow-2xs space-y-2.5"
                      >
                        {/* Entry Header */}
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-stone-100">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-serif font-bold text-stone-900 text-sm capitalize">
                              {formattedDate}
                            </span>
                            {hasUpdates && (
                              <span className="text-[10px] font-bold text-amber-900 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded">
                                MÀJ : {formatDateShortFR(latestDate)} ({sortedUpdates.length})
                              </span>
                            )}
                            {seasonName && (
                              <span className="text-[10px] text-stone-500 bg-stone-100 px-2 py-0.5 rounded font-medium">
                                {seasonName}
                              </span>
                            )}
                            {entry.sourceName && (
                              <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                                🌱 {entry.sourceName}
                              </span>
                            )}
                          </div>

                          {showStatusBadges && entry.success !== undefined && (
                            <div>
                              {entry.success ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-100 px-2.5 py-0.5 rounded-full border border-emerald-300">
                                  <CheckCircle2 className="w-3 h-3 text-emerald-700" />
                                  Réussite
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-800 bg-rose-100 px-2.5 py-0.5 rounded-full border border-rose-300">
                                  <XCircle className="w-3 h-3 text-rose-700" />
                                  Échec
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Title if present */}
                        {entry.title && (
                          <h4 className="text-xs font-bold text-stone-900 pt-1">
                            {entry.title}
                          </h4>
                        )}

                        {/* Tags if present */}
                        {entry.tags && entry.tags.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1">
                            {entry.tags.map(tag => (
                              <span key={tag} className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                                {tag}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Content text */}
                        <p className="text-xs text-stone-800 whitespace-pre-wrap leading-relaxed">
                          {entry.content}
                        </p>

                        {/* Dated follow-up updates */}
                        {hasUpdates && (
                          <div className="pt-1.5 border-l-2 border-amber-300 pl-2.5 space-y-1">
                            {sortedUpdates.map(u => (
                              <div key={u.id} className="text-[11px] text-stone-800 bg-amber-50/50 border border-amber-100 rounded-md px-2 py-1">
                                <span className="font-bold text-amber-900 mr-1.5">
                                  [Suivi {formatDateShortFR(u.date) || u.date}]
                                </span>
                                <span className="whitespace-pre-wrap">{u.text}</span>
                              </div>
                            ))}
                          </div>
                        )}

                        {/* Failure reason if any */}
                        {entry.failureReason && (
                          <div className="text-[11px] text-rose-900 bg-rose-50 border border-rose-200 rounded-lg p-2 flex items-start gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-rose-600 shrink-0 mt-0.5" />
                            <div>
                              <span className="font-bold">Cause identifiée de l'échec :</span> {entry.failureReason}
                            </div>
                          </div>
                        )}

                        {/* Photos preview */}
                        {includePhotos && entry.photos && entry.photos.length > 0 && (
                          <div className="flex gap-2 flex-wrap pt-1">
                            {entry.photos.map((ph, pIdx) => (
                              <div
                                key={pIdx}
                                className="w-20 h-20 rounded-lg overflow-hidden border border-stone-200 bg-stone-50 shrink-0"
                              >
                                <img
                                  src={ph}
                                  alt="Photo de suivi"
                                  className="w-full h-full object-cover"
                                  referrerPolicy="no-referrer"
                                />
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* Layout 2: Compact Dense Table */}
            {layoutMode === 'table' && (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs border border-stone-200">
                  <thead>
                    <tr className="bg-stone-100 text-stone-700 uppercase tracking-wider text-[10px] font-bold border-b border-stone-300">
                      <th className="py-2 px-2.5 w-28 border-r border-stone-200">Date</th>
                      <th className="py-2 px-2.5 w-48 border-r border-stone-200">Source / Plante</th>
                      <th className="py-2 px-2.5 w-28 border-r border-stone-200">Statut</th>
                      <th className="py-2 px-3 border-r border-stone-200">Observation / Note de bord</th>
                      {includePhotos && <th className="py-2 px-2 w-20 text-center">Photos</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {targetEntries.map((entry, idx) => {
                      const sortedUpdates = getSortedUpdates(entry.updates);
                      const latestDate = entry.latestDate || getNoteLatestDate(entry.date, sortedUpdates);
                      const hasUpdates = sortedUpdates.length > 0;
                      const latestDateObj = parseSafeDate(latestDate) || new Date(entry.date);
                      return (
                      <tr
                        key={entry.id || idx}
                        className={`border-b border-stone-200 page-break-inside-avoid ${idx % 2 === 1 ? 'bg-stone-50/50' : 'bg-white'}`}
                      >
                        <td className="py-2 px-2.5 border-r border-stone-200 font-medium text-stone-900 whitespace-nowrap align-top">
                          <div>
                            {latestDateObj.toLocaleDateString('fr-FR', {
                              day: 'numeric',
                              month: 'short',
                              year: 'numeric'
                            })}
                          </div>
                          {hasUpdates && (
                            <div className="text-[9px] text-amber-800 font-normal mt-0.5">
                              Orig. : {formatDateShortFR(entry.date)}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-2.5 border-r border-stone-200 align-top">
                          {entry.sourceName ? (
                            <span className="font-semibold text-emerald-900">{entry.sourceName}</span>
                          ) : (
                            <span className="text-stone-500 italic">Note générale</span>
                          )}
                        </td>
                        <td className="py-2 px-2.5 border-r border-stone-200 align-top">
                          {entry.success === true ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                              Réussite
                            </span>
                          ) : entry.success === false ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-100 text-rose-800">
                              Échec
                            </span>
                          ) : (
                            <span className="text-stone-400 text-[10px]">Neutre</span>
                          )}
                        </td>
                        <td className="py-2 px-3 border-r border-stone-200 text-stone-800 whitespace-pre-wrap align-top">
                          {entry.title && (
                            <div className="font-bold text-stone-900 text-xs mb-0.5">{entry.title}</div>
                          )}
                          {entry.tags && entry.tags.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 mb-1">
                              {entry.tags.map(tag => (
                                <span key={tag} className="text-[9px] font-semibold px-1.5 py-0.2 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                                  {tag}
                                </span>
                              ))}
                            </div>
                          )}
                          <div>{entry.content}</div>
                          {hasUpdates && (
                            <div className="mt-1.5 pt-1 border-t border-amber-100 space-y-1">
                              {sortedUpdates.map(u => (
                                <div key={u.id} className="text-[10px] text-stone-700">
                                  <span className="font-bold text-amber-900">[Suivi {formatDateShortFR(u.date) || u.date}]</span>{' '}
                                  <span>{u.text}</span>
                                </div>
                              ))}
                            </div>
                          )}
                          {entry.failureReason && (
                            <div className="mt-1 text-[10px] text-rose-700 font-medium">
                              Cause : {entry.failureReason}
                            </div>
                          )}
                        </td>
                        {includePhotos && (
                          <td className="py-2 px-2 text-center align-middle">
                            {entry.photos && entry.photos.length > 0 ? (
                              <span className="text-[10px] font-semibold text-stone-600 bg-stone-100 px-1.5 py-0.5 rounded">
                                📷 {entry.photos.length}
                              </span>
                            ) : (
                              <span className="text-stone-300 text-[10px]">—</span>
                            )}
                          </td>
                        )}
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* Layout 3: Experience Review (Réussites & Échecs) */}
            {layoutMode === 'experience_review' && (
              <div className="space-y-6">
                {/* Section 1: Successes */}
                <div className="page-break-inside-avoid space-y-3">
                  <div className="flex items-center justify-between pb-2 border-b-2 border-emerald-600">
                    <h2 className="font-serif font-bold text-emerald-900 text-base flex items-center gap-2">
                      <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                      <span>Répertoire des Réussites & Bonnes Pratiques ({experienceSuccesses.length})</span>
                    </h2>
                    <span className="text-xs text-stone-500 italic">Variétés vigoureuses et techniques gagnantes</span>
                  </div>

                  {experienceSuccesses.length === 0 ? (
                    <p className="text-xs text-stone-400 italic py-2">Aucune note de réussite enregistrée.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {experienceSuccesses.map((e, idx) => {
                        const updates = getSortedUpdates(e.updates);
                        return (
                        <div
                          key={e.id || idx}
                          className="page-break-inside-avoid p-3 rounded-xl border border-emerald-200 bg-emerald-50/40 text-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between font-bold text-emerald-900">
                            <span>{e.sourceName || 'Observation'}</span>
                            <span className="text-[10px] font-normal text-stone-500">
                              {formatDateShortFR(e.date)}
                            </span>
                          </div>
                          <p className="text-stone-700 whitespace-pre-wrap">{e.content}</p>
                          {updates.length > 0 && (
                            <div className="pt-1 border-t border-emerald-200/60 space-y-0.5">
                              {updates.map(u => (
                                <div key={u.id} className="text-[10px] text-stone-700">
                                  <span className="font-bold text-amber-900">[Suivi {formatDateShortFR(u.date)}]</span> {u.text}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Section 2: Failures & Lessons */}
                <div className="page-break-inside-avoid space-y-3 pt-4">
                  <div className="flex items-center justify-between pb-2 border-b-2 border-rose-500">
                    <h2 className="font-serif font-bold text-rose-900 text-base flex items-center gap-2">
                      <XCircle className="w-5 h-5 text-rose-600" />
                      <span>Retours d'Échecs & Enseignements ({experienceFailures.length})</span>
                    </h2>
                    <span className="text-xs text-stone-500 italic">Problèmes rencontrés, maladies et aléas à corriger</span>
                  </div>

                  {experienceFailures.length === 0 ? (
                    <p className="text-xs text-stone-400 italic py-2">Aucun échec enregistré.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {experienceFailures.map((e, idx) => {
                        const updates = getSortedUpdates(e.updates);
                        return (
                        <div
                          key={e.id || idx}
                          className="page-break-inside-avoid p-3 rounded-xl border border-rose-200 bg-rose-50/40 text-xs space-y-1.5"
                        >
                          <div className="flex items-center justify-between font-bold text-rose-900">
                            <span>{e.sourceName || 'Observation'}</span>
                            <span className="text-[10px] font-normal text-stone-500">
                              {formatDateShortFR(e.date)}
                            </span>
                          </div>
                          <p className="text-stone-700 whitespace-pre-wrap">{e.content}</p>
                          {updates.length > 0 && (
                            <div className="pt-1 border-t border-rose-200/60 space-y-0.5">
                              {updates.map(u => (
                                <div key={u.id} className="text-[10px] text-stone-700">
                                  <span className="font-bold text-amber-900">[Suivi {formatDateShortFR(u.date)}]</span> {u.text}
                                </div>
                              ))}
                            </div>
                          )}
                          {e.failureReason && (
                            <div className="text-[11px] text-rose-800 bg-rose-100/70 p-1.5 rounded font-medium">
                              Cause : {e.failureReason}
                            </div>
                          )}
                        </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Section 3: Other observations */}
                {experienceObservations.length > 0 && (
                  <div className="page-break-inside-avoid space-y-3 pt-4">
                    <div className="flex items-center justify-between pb-2 border-b border-stone-200">
                      <h2 className="font-serif font-bold text-stone-800 text-base flex items-center gap-2">
                        <BookOpen className="w-4 h-4 text-stone-600" />
                        <span>Autres observations générales ({experienceObservations.length})</span>
                      </h2>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {experienceObservations.map((e, idx) => {
                        const updates = getSortedUpdates(e.updates);
                        return (
                        <div
                          key={e.id || idx}
                          className="page-break-inside-avoid p-3 rounded-xl border border-stone-200 bg-stone-50 text-xs space-y-1"
                        >
                          <div className="flex items-center justify-between font-semibold text-stone-800">
                            <span>{e.sourceName || 'Note générale'}</span>
                            <span className="text-[10px] text-stone-500 font-normal">
                              {formatDateShortFR(e.date)}
                            </span>
                          </div>
                          <p className="text-stone-600 whitespace-pre-wrap">{e.content}</p>
                          {updates.length > 0 && (
                            <div className="pt-1 border-t border-stone-200/80 space-y-0.5">
                              {updates.map(u => (
                                <div key={u.id} className="text-[10px] text-stone-700">
                                  <span className="font-bold text-amber-900">[Suivi {formatDateShortFR(u.date)}]</span> {u.text}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Layout 4: Grouped by Plant / Crop */}
            {layoutMode === 'by_plant' && (
              <div className="space-y-6">
                {entriesByPlant.map(([plantName, plantEntries]) => (
                  <div key={plantName} className="page-break-inside-avoid space-y-2 border border-stone-200 rounded-xl p-4 bg-white">
                    <div className="flex items-center justify-between pb-2 border-b border-stone-200 bg-stone-50/60 -mx-4 -mt-4 px-4 pt-3 rounded-t-xl">
                      <div className="flex items-center gap-2">
                        <span className="font-serif font-bold text-stone-900 text-sm">
                          🌱 {plantName}
                        </span>
                        <span className="text-[11px] text-stone-500">
                          ({plantEntries.length} note{plantEntries.length > 1 ? 's' : ''})
                        </span>
                      </div>
                      <div className="text-[11px] text-stone-500">
                        {plantEntries.filter(p => p.success === true).length > 0 && (
                          <span className="text-emerald-700 font-semibold mr-2">
                            ✓ {plantEntries.filter(p => p.success === true).length} succès
                          </span>
                        )}
                        {plantEntries.filter(p => p.success === false).length > 0 && (
                          <span className="text-rose-700 font-semibold">
                            ✗ {plantEntries.filter(p => p.success === false).length} échec
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="space-y-3 pt-2">
                      {plantEntries.map((pe, pIdx) => {
                        const updates = getSortedUpdates(pe.updates);
                        const latest = pe.latestDate || getNoteLatestDate(pe.date, updates);
                        return (
                        <div key={pe.id || pIdx} className="text-xs border-b border-stone-100 last:border-0 pb-2.5 last:pb-0 space-y-1">
                          <div className="flex items-center justify-between text-stone-500 text-[10px]">
                            <span className="font-semibold text-stone-700">
                              {(parseSafeDate(pe.date) || new Date(pe.date)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}
                              {updates.length > 0 && (
                                <span className="ml-1.5 text-amber-800 font-bold">
                                  (MÀJ : {formatDateShortFR(latest)})
                                </span>
                              )}
                            </span>
                            {pe.success === true && (
                              <span className="text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded">
                                Réussite
                              </span>
                            )}
                            {pe.success === false && (
                              <span className="text-rose-700 font-semibold bg-rose-50 px-2 py-0.5 rounded">
                                Échec
                              </span>
                            )}
                          </div>
                          <p className="text-stone-800 whitespace-pre-wrap">{pe.content}</p>
                          {updates.length > 0 && (
                            <div className="pl-2 border-l-2 border-amber-300 space-y-0.5">
                              {updates.map(u => (
                                <div key={u.id} className="text-[10px] text-stone-700">
                                  <span className="font-bold text-amber-900">[Suivi {formatDateShortFR(u.date)}]</span> {u.text}
                                </div>
                              ))}
                            </div>
                          )}
                          {pe.failureReason && (
                            <div className="text-[10px] text-rose-800 bg-rose-50 p-1.5 rounded">
                              Cause d'échec : {pe.failureReason}
                            </div>
                          )}
                        </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* Layout 4: Calendar Grid */}
            {layoutMode === 'calendar' && (
              <div className="space-y-8">
                {Array.from(new Set(targetEntries.flatMap(e => {
                  const dates = [e.date, ...getSortedUpdates(e.updates).map(u => u.date)];
                  return dates.map(dtStr => {
                    const d = parseSafeDate(dtStr);
                    return d ? `${d.getFullYear()}-${String(d.getMonth()).padStart(2, '0')}` : null;
                  });
                }).filter(Boolean) as string[])).sort().map(monthKey => {
                  const [yearStr, monthStr] = monthKey.split('-');
                  const year = parseInt(yearStr, 10);
                  const month = parseInt(monthStr, 10);
                  
                  const daysInMonth = new Date(year, month + 1, 0).getDate();
                  const firstDayOfMonth = new Date(year, month, 1).getDay();
                  const startOffset = firstDayOfMonth === 0 ? 6 : firstDayOfMonth - 1;
                  
                  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);
                  const blanks = Array.from({ length: startOffset }, (_, i) => i);
                  
                  const monthName = new Date(year, month, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
                  const formattedMonthName = monthName.charAt(0).toUpperCase() + monthName.slice(1);
                  
                  return (
                    <div key={monthKey} className="page-break-inside-avoid border border-stone-200 rounded-lg overflow-hidden mb-6">
                      <div className="bg-stone-100 px-4 py-2 border-b border-stone-200">
                        <h3 className="font-bold text-stone-800 text-sm uppercase tracking-wider">{formattedMonthName}</h3>
                      </div>
                      <div className="grid grid-cols-7 border-b border-stone-200 bg-stone-50">
                        {['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map(day => (
                          <div key={day} className="py-1.5 text-center text-[10px] font-bold text-stone-500 uppercase tracking-wider">
                            {day}
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-7 bg-stone-200 gap-px">
                        {blanks.map(blank => (
                          <div key={`blank-${blank}`} className="bg-white min-h-[80px]" />
                        ))}
                        {days.map(day => {
                          const cellKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                          const dayEntries = targetEntries.filter(e => toDateKey(e.date) === cellKey);
                          const followUpItems: { entry: CombinedEntry; updateText: string }[] = [];
                          targetEntries.forEach(e => {
                            if (toDateKey(e.date) === cellKey) return;
                            getSortedUpdates(e.updates).forEach(u => {
                              if (toDateKey(u.date) === cellKey) {
                                followUpItems.push({ entry: e, updateText: u.text });
                              }
                            });
                          });
                          
                          return (
                            <div key={day} className="bg-white min-h-[80px] p-1 flex flex-col gap-0.5">
                              <span className="text-[10px] font-bold text-stone-400 mb-1">{day}</span>
                              {dayEntries.map((entry, eIdx) => (
                                <div key={entry.id ? `${entry.id}-${eIdx}` : eIdx} className="text-[8px] leading-tight p-0.5 bg-stone-50 border border-stone-100 rounded text-stone-700 truncate">
                                  <span className="font-bold">
                                    {entry.type === 'seedling' ? entry.sourceName : (entry.title || entry.sourceName || 'Note')}
                                  </span>
                                  {' '}
                                  {entry.success === true ? '✅' : entry.success === false ? '❌' : ''}
                                </div>
                              ))}
                              {followUpItems.map((item, fIdx) => (
                                <div key={`suivi-${item.entry.id}-${fIdx}`} className="text-[8px] leading-tight p-0.5 bg-amber-50 border border-amber-200 rounded text-amber-900 truncate">
                                  <span className="font-bold">[Suivi]</span>{' '}
                                  {item.entry.sourceName || item.entry.title || item.updateText}
                                </div>
                              ))}
                            </div>
                          );
                        })}
                        {Array.from({ length: (7 - ((blanks.length + days.length) % 7)) % 7 }).map((_, i) => (
                          <div key={`end-blank-${i}`} className="bg-white min-h-[80px]" />
                        ))}
                      </div>
                    </div>
                  );
                })}
                {targetEntries.length === 0 && (
                  <div className="text-center py-8 text-stone-500 italic text-sm">
                    Aucune donnée à afficher dans le calendrier pour cette sélection.
                  </div>
                )}
              </div>
            )}

            {/* Optional Field Notes area */}
            {showFieldNotes && (
              <div className="page-break-inside-avoid mt-8 pt-4 border-t-2 border-stone-200">
                <div className="flex items-center gap-2 mb-2 font-serif font-bold text-stone-900 text-sm">
                  <PenLine className="w-4 h-4 text-emerald-700" />
                  <span>Notes manuscrites & Observations futures :</span>
                </div>
                <div className="space-y-3">
                  <div className="border-b border-stone-300 h-6"></div>
                  <div className="border-b border-stone-300 h-6"></div>
                  <div className="border-b border-stone-300 h-6"></div>
                </div>
              </div>
            )}

            {/* Printable Document Footer */}
            <div className="mt-8 pt-4 border-t border-stone-200 flex items-center justify-between text-[10px] text-stone-400">
              <div>
                Mon Potager • Journal de bord • Imprimé le {new Date().toLocaleDateString('fr-FR')}
              </div>
              <div>
                Document généré pour consultation papier et carnet d'exploitation
              </div>
            </div>

          </div>

        </div>

        {/* Modal Footer Actions */}
        <div className="p-4 bg-stone-50 border-t border-stone-200 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-stone-500 text-center sm:text-left">
            Conseil : Pour enregistrer en PDF, choisissez <strong>« Enregistrer au format PDF »</strong> comme imprimante de destination.
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white hover:bg-stone-100 text-stone-700 border border-stone-200 text-xs font-medium rounded-xl transition-colors"
            >
              Fermer
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-semibold rounded-xl shadow-sm transition-all flex items-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Lancer l'impression</span>
            </button>
          </div>
        </div>

      </div>
    </div>
  );
}
