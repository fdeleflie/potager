import React, { useState, useEffect } from 'react';
import {
  Menu, ChevronLeft, RefreshCw, Mic, PenLine, Calendar,
  LayoutDashboard, Sprout, BookOpen, Book, Settings, Trash2, Save,
  Scale, Map, Cloud, CheckSquare, Plus,
  AlertCircle, ExternalLink, X, ChevronDown, ChevronUp, ShieldCheck, CheckCircle, Zap,
  BellRing, CheckCircle2, Clock, Download
} from 'lucide-react';
import {
  getFirebaseQuotaStats,
  syncPriorityCollections,
  syncAllCollections,
  testFirebaseConnection,
  getTargetUid,
  QuotaStats
} from '../hooks/useFirebaseData';
import {
  backupService,
  formatBackupSize,
  MANUAL_EXPORT_UPDATED_EVENT,
  ManualExportReminderStatus
} from '../backupService';
import { getAllIdbCollectionsForUid } from '../services/localCacheDb';
import { useSeason } from '../contexts/SeasonContext';
import { useAccess } from '../contexts/AccessContext';
import { useAuth } from '../main';
import { Eye, LogOut } from 'lucide-react';
import { NewSeasonModal } from './NewSeasonModal';

interface SidebarProps {
  currentView: string;
  setCurrentView: (view: string) => void;
}

export function Sidebar({ currentView, setCurrentView }: SidebarProps) {
  const { seasons, currentSeasonId, setCurrentSeasonId, isLoading } = useSeason();
  const { isReadOnly, isMenuAllowed, userEmail, grant } = useAccess();
  const { logout } = useAuth();
  const [isCreateSeasonModalOpen, setIsCreateSeasonModalOpen] = useState(false);

  const handleOpenCreateModal = () => {
    if (isReadOnly) return;
    setIsCreateSeasonModalOpen(true);
  };

  const navItems = [
    { id: 'journal', label: 'Journal de bord', icon: Book },
    { id: 'seedlings', label: 'Mes Semis', icon: Sprout },
    { id: 'encyclopedia', label: 'Catalogue des Plantes', icon: BookOpen },
    { id: 'calendar', label: 'Calendriers', icon: Calendar },
    { id: 'harvests', label: 'Récoltes', icon: Scale },
    { id: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
    { id: 'tasks', label: 'Tâches', icon: CheckSquare },
    { id: 'weather', label: 'Météo', icon: Cloud },
    { id: 'plan', label: 'Plan', icon: Map },
    { id: 'config', label: 'Configuration', icon: Settings },
    { id: 'backup', label: 'Sauvegarde', icon: Save },
    { id: 'trash', label: 'Corbeille', icon: Trash2 },
  ].filter((item) => isMenuAllowed(item.id));

  return (
    <div className="w-40 bg-stone-900 text-stone-300 flex flex-col h-full">
      <div className="p-2.5">
        <h1 className="text-base font-serif text-emerald-400 flex items-center gap-1.5 mb-2">
          <Sprout className="w-4 h-4" />
          PotagerApp
        </h1>
        {isReadOnly && (
          <div className="mb-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/30 text-sky-300 text-[10px] font-semibold">
            <Eye className="w-3 h-3 shrink-0" />
            <span>Lecture seule</span>
          </div>
        )}
        {!isLoading && seasons.length > 0 && (
          <div className="flex items-center gap-1">
            <select
              id="sidebar-season-select"
              value={currentSeasonId || 'all'}
              onChange={(e) => {
                if (e.target.value === '__new__') {
                  handleOpenCreateModal();
                } else {
                  setCurrentSeasonId(e.target.value);
                }
              }}
              className="flex-1 min-w-0 bg-stone-800 text-stone-200 text-[10px] rounded-md px-1.5 py-1 border border-stone-700 outline-none focus:border-emerald-500 transition-colors"
            >
              <option value="all">Toutes les saisons</option>
              {seasons.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
              {!isReadOnly && <option value="__new__">+ Nouvelle saison...</option>}
            </select>
            {!isReadOnly && (
              <button
                id="sidebar-add-season-btn"
                type="button"
                onClick={handleOpenCreateModal}
                className="p-1 text-stone-400 hover:text-emerald-400 hover:bg-stone-800 rounded transition-colors flex-shrink-0"
                title="Créer une nouvelle saison"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
      <nav className="flex-1 px-1.5 space-y-0.5 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = currentView === item.id ||
            (currentView.startsWith('seedling-') && item.id === 'seedlings') ||
            ((currentView === 'plan-potager' || currentView === 'plan-verger' || currentView === 'orchard' || currentView === 'garden-plan') && item.id === 'plan') ||
            ((currentView === 'calendar-perpetual' || currentView === 'perpetual' || currentView === 'calendar-multiplications' || currentView === 'multiplications' || currentView === 'calendar-harvest-storage') && item.id === 'calendar');
          return (
            <button
              key={item.id}
              onClick={() => {
                if (item.id === 'seedlings') {
                  sessionStorage.removeItem('seedlings_filter_archived');
                  sessionStorage.removeItem('seedlings_filter_states');
                  sessionStorage.removeItem('seedlings_filter_vegetable');
                  sessionStorage.removeItem('seedlings_search');
                }
                setCurrentView(item.id);
              }}
              className={`w-full flex items-center justify-between px-2 py-1.5 rounded-lg transition-colors ${
                isActive
                  ? 'bg-emerald-500/20 text-emerald-400'
                  : 'hover:bg-stone-800 hover:text-stone-100'
              }`}
            >
              <div className="flex items-center gap-1.5">
                <Icon className="w-3.5 h-3.5" />
                <span className="text-[11px] font-medium">{item.label}</span>
              </div>
            </button>
          );
        })}
      </nav>
      <div className="p-2 border-t border-stone-800/80 space-y-1.5">
        {userEmail && (
          <div className="text-[9px] text-stone-400 truncate px-1" title={userEmail}>
            {grant?.label ? `${grant.label} (${userEmail})` : userEmail}
          </div>
        )}
        <button
          type="button"
          onClick={() => void logout()}
          className="w-full flex items-center justify-center gap-1.5 px-2 py-1 rounded-lg bg-stone-800/80 hover:bg-stone-800 text-stone-300 hover:text-white text-[10px] font-medium transition-colors cursor-pointer"
          title="Se déconnecter ou changer de compte Google"
        >
          <LogOut className="w-3 h-3" />
          <span>Déconnexion</span>
        </button>
      </div>

      {!isReadOnly && (
        <NewSeasonModal
          isOpen={isCreateSeasonModalOpen}
          onClose={() => setIsCreateSeasonModalOpen(false)}
        />
      )}
    </div>
  );
}

export function QuotaBanner() {
  const [showBanner, setShowBanner] = useState(() => {
    return sessionStorage.getItem('dismissed_quota_banner') !== 'true';
  });
  const [isExpanded, setIsExpanded] = useState(false);
  const [stats, setStats] = useState<QuotaStats>(getFirebaseQuotaStats);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<string | null>(null);

  useEffect(() => {
    const handleUpdate = () => {
      setStats(getFirebaseQuotaStats());
    };

    window.addEventListener('firebase_quota_warning', handleUpdate);
    window.addEventListener('firebase_reads_updated', handleUpdate);
    window.addEventListener('firebase_writes_updated', handleUpdate);
    window.addEventListener('firebase_priority_synced', handleUpdate);

    return () => {
      window.removeEventListener('firebase_quota_warning', handleUpdate);
      window.removeEventListener('firebase_reads_updated', handleUpdate);
      window.removeEventListener('firebase_writes_updated', handleUpdate);
      window.removeEventListener('firebase_priority_synced', handleUpdate);
    };
  }, []);

  const shouldDisplay = (stats.isQuotaExceeded || stats.isMarginActive) && showBanner;

  if (!shouldDisplay) {
    return null;
  }

  const upgradeUrl = "https://console.firebase.google.com/project/gen-lang-client-0410975419/firestore/databases/ai-studio-5e99e311-d3dc-4085-9892-a0b63aed5f7a/data?openUpgradeDialog=true";

  const handleDismiss = () => {
    setShowBanner(false);
    sessionStorage.setItem('dismissed_quota_banner', 'true');
  };

  const handlePrioritySync = async () => {
    setIsSyncing(true);
    setSyncFeedback(null);
    try {
      const res = await syncPriorityCollections();
      if (res.success) {
        setSyncFeedback(`Synchronisé (${res.syncedCount} entrées à ${res.time})`);
      } else {
        setSyncFeedback(res.error || 'Erreur de synchro');
      }
    } catch (e: any) {
      setSyncFeedback(e.message || 'Erreur');
    } finally {
      setIsSyncing(false);
      setTimeout(() => setSyncFeedback(null), 5000);
    }
  };

  const handleTestConnection = async () => {
    setIsTesting(true);
    setSyncFeedback(null);
    try {
      const res = await testFirebaseConnection();
      setSyncFeedback(res.message);
      setStats(getFirebaseQuotaStats());
    } catch (e: any) {
      setSyncFeedback(e.message || 'Erreur de test');
    } finally {
      setIsTesting(false);
      setTimeout(() => setSyncFeedback(null), 6000);
    }
  };

  if (!isExpanded) {
    return (
      <div className={`mb-3 border rounded-xl px-3 py-1.5 text-xs text-stone-800 shadow-2xs backdrop-blur-sm print:hidden flex items-center justify-between gap-2 animate-fade-in ${
        stats.isQuotaExceeded
          ? 'bg-amber-50/90 border-amber-300 text-amber-950'
          : 'bg-emerald-50/80 border-emerald-300 text-emerald-950'
      }`}>
        <div className="flex items-center gap-2 truncate">
          {stats.isQuotaExceeded ? (
            <AlertCircle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
          ) : (
            <Zap className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
          )}
          <span className="font-semibold truncate text-[11px] sm:text-xs">
            {stats.isWriteQuotaExceeded
              ? 'Mode Cache Local Actif (Quota journalier d’écriture Firestore atteint)'
              : stats.isQuotaExceeded
                ? (stats.readsToday < stats.maxDailyReads
                    ? `Mode Cache Local Actif (Alerte quota serveur Firebase • ${stats.readsToday.toLocaleString('fr-FR')} lues ici)`
                    : 'Mode Cache Local Actif (Quota Spark journalier atteint)')
                : 'Protection Quota Active : Journal & Perpétuel prioritaires'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsExpanded(true)}
            className="text-[11px] font-semibold text-stone-600 hover:text-stone-900 px-2 py-0.5 rounded-md hover:bg-stone-100/60 border border-stone-200/80 bg-white/70 flex items-center gap-1 cursor-pointer transition-colors"
          >
            <span>Détails</span>
            <ChevronDown className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={handleDismiss}
            className="p-1 text-stone-400 hover:text-stone-700 hover:bg-stone-200/50 rounded-md transition-colors cursor-pointer"
            title="Masquer cet avertissement"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`mb-4 border rounded-xl p-3.5 sm:p-4 text-stone-900 shadow-sm backdrop-blur-sm print:hidden animate-fade-in ${
      stats.isQuotaExceeded
        ? 'bg-amber-50/95 border-amber-300 text-amber-950'
        : 'bg-emerald-50/90 border-emerald-300 text-emerald-950'
    }`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 flex-1">
          <div className={`p-2 rounded-lg shrink-0 mt-0.5 ${
            stats.isQuotaExceeded ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'
          }`}>
            {stats.isQuotaExceeded ? <AlertCircle className="w-5 h-5" /> : <Zap className="w-5 h-5" />}
          </div>
          <div className="space-y-1.5 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-sm">
                {stats.isQuotaExceeded
                  ? 'Mode Cache Local Actif'
                  : 'Marge Quota Active : Journal & Calendrier Perpétuel prioritaires'}
              </span>
              <span className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full ${
                stats.isQuotaExceeded
                  ? 'bg-amber-200/80 text-amber-900'
                  : 'bg-emerald-200/80 text-emerald-900'
              }`}>
                <ShieldCheck className="w-3 h-3" />
                {stats.isQuotaExceeded ? 'Cache Local Sécurisé' : 'Protection Prioritaire Active'}
              </span>
            </div>

            <div className="w-full max-w-md pt-0.5">
              <div className="flex justify-between items-center text-[11px] text-stone-600 mb-1">
                <span>Lectures estimées sur cet appareil : <strong className="text-stone-800">{stats.readsToday.toLocaleString('fr-FR')}</strong> / {stats.maxDailyReads.toLocaleString('fr-FR')}</span>
                <span>{stats.readPercent}%</span>
              </div>
              <div className="w-full bg-stone-200/80 h-1.5 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 ${
                    stats.readPercent >= 90 ? 'bg-red-500' : stats.readPercent >= 70 ? 'bg-amber-500' : 'bg-emerald-500'
                  }`}
                  style={{ width: `${Math.min(100, stats.readPercent)}%` }}
                />
              </div>
            </div>

            <div className="text-xs text-stone-700 leading-relaxed max-w-3xl space-y-1.5">
              {stats.isQuotaExceeded ? (
                <>
                  <p>
                    Vos données restent <strong>100% consultables et modifiables</strong> grâce au cache local sécurisé (IndexedDB) de votre navigateur.{' '}
                    {stats.isWriteQuotaExceeded
                      ? 'Le quota gratuit d’unités d’écriture Firestore est atteint pour aujourd’hui et sera réinitialisé à minuit heure du Pacifique (environ 9h en France).'
                      : 'Le quota gratuit Spark (50 000 lectures) est réinitialisé chaque jour par Google (vers 9h-10h).'}
                  </p>
                  {!stats.isWriteQuotaExceeded && stats.readsToday < stats.maxDailyReads && (
                    <p className="text-[11px] text-amber-950 bg-amber-100/70 p-2.5 rounded-lg border border-amber-200/90 leading-snug">
                      💡 <strong>Comprendre les {stats.readsToday.toLocaleString('fr-FR')} lectures :</strong> Ce compteur mesure uniquement les requêtes effectuées depuis ce navigateur. Cependant, la limite de 50&nbsp;000 lectures de Firebase s'applique <strong>à tout votre projet Google</strong> (cumul de votre téléphone, PC, ou connexions précédentes). Dès que le serveur Google signale la limite, l'application bascule automatiquement en cache local pour éviter tout blocage.
                    </p>
                  )}
                </>
              ) : (
                <p>Pour garantir que votre <strong>Journal</strong> et votre <strong>Calendrier perpétuel</strong> restent accessibles et synchronisés sur votre téléphone et PC, les 15&nbsp;000 lectures restantes leur sont strictement réservées.</p>
              )}
            </div>

            <div className="pt-2 flex items-center gap-3 flex-wrap text-xs">
              <button
                type="button"
                onClick={handleTestConnection}
                disabled={isTesting}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-stone-300 text-stone-800 font-medium rounded-lg shadow-2xs hover:bg-stone-50 active:scale-98 transition-all disabled:opacity-50 cursor-pointer"
              >
                <CheckCircle className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin text-amber-600' : 'text-emerald-600'}`} />
                <span>{isTesting ? 'Vérification...' : 'Tester connexion Firestore'}</span>
              </button>

              <button
                type="button"
                onClick={handlePrioritySync}
                disabled={isSyncing}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-stone-300 text-stone-800 font-medium rounded-lg shadow-2xs hover:bg-stone-50 active:scale-98 transition-all disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-emerald-600' : 'text-stone-500'}`} />
                <span>{isSyncing ? 'Synchronisation...' : 'Synchroniser Journal & Perpétuel'}</span>
              </button>

              {syncFeedback && (
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800 bg-emerald-100/80 px-2.5 py-1 rounded-md border border-emerald-200">
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>{syncFeedback}</span>
                </span>
              )}

              <a
                href={upgradeUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-stone-600 hover:text-stone-900 underline underline-offset-2 transition-colors ml-auto text-[11px]"
              >
                <span>Forfait Blaze (sans limite)</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setIsExpanded(false)}
            className="p-1.5 text-stone-500 hover:text-stone-800 hover:bg-stone-200/50 rounded-lg transition-colors flex items-center gap-1 text-xs font-medium cursor-pointer"
            title="Réduire l'encart"
          >
            <ChevronUp className="w-4 h-4" />
            <span className="hidden sm:inline text-[11px]">Réduire</span>
          </button>
          <button
            onClick={handleDismiss}
            className="p-1.5 text-stone-400 hover:text-stone-700 hover:bg-stone-200/50 rounded-lg transition-colors cursor-pointer"
            title="Masquer cet avertissement"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

export function ManualExportReminderBanner({ setCurrentView }: { setCurrentView: (view: string) => void }) {
  const [status, setStatus] = useState<ManualExportReminderStatus>(() =>
    backupService.getManualExportReminderStatus()
  );
  const [hasUserData, setHasUserData] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportedMessage, setExportedMessage] = useState<string | null>(null);

  const checkDataAndStatus = async () => {
    setStatus(backupService.getManualExportReminderStatus());
    try {
      const uid = await getTargetUid();
      if (!uid) {
        setHasUserData(false);
        return;
      }
      const colls = await getAllIdbCollectionsForUid(uid);
      const count = Object.values(colls).reduce(
        (acc, items) => acc + (Array.isArray(items) ? items.length : 0),
        0
      );
      setHasUserData(count > 0);
    } catch {
      setHasUserData(false);
    }
  };

  useEffect(() => {
    void checkDataAndStatus();
    const timer = window.setTimeout(() => void checkDataAndStatus(), 3500);

    const handleRefresh = () => {
      void checkDataAndStatus();
    };
    window.addEventListener(MANUAL_EXPORT_UPDATED_EVENT, handleRefresh);
    window.addEventListener('targetUidResolved', handleRefresh);
    window.addEventListener('potager_local_sync_status_changed', handleRefresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener(MANUAL_EXPORT_UPDATED_EVENT, handleRefresh);
      window.removeEventListener('targetUidResolved', handleRefresh);
      window.removeEventListener('potager_local_sync_status_changed', handleRefresh);
    };
  }, []);

  const handleQuickExport = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const res = await backupService.exportJsonFile(true);
      if (!res.cancelled) {
        setExportedMessage(
          `Export complet enregistré (${res.totalItems} fiches, ${formatBackupSize(
            res.sizeBytes
          )}). Prochain rappel dans ${status.intervalDays} jours.`
        );
        setTimeout(() => setExportedMessage(null), 6000);
      }
    } catch (err) {
      console.error('Quick export failed:', err);
    } finally {
      setIsExporting(false);
    }
  };

  if (exportedMessage) {
    return (
      <div className="mb-3 border border-emerald-300 bg-emerald-50/90 rounded-xl px-3.5 py-2 text-xs text-emerald-950 shadow-2xs print:hidden flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{exportedMessage}</span>
        </div>
        <button
          type="button"
          onClick={() => setExportedMessage(null)}
          className="p-1 text-emerald-700 hover:bg-emerald-100 rounded-md cursor-pointer"
          title="Fermer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    );
  }

  if (!hasUserData || !status.isDue) {
    return null;
  }

  return (
    <div className="mb-3 border border-blue-200 bg-blue-50/90 rounded-xl px-3.5 py-2 text-xs text-blue-950 shadow-2xs print:hidden flex items-center justify-between gap-3 flex-wrap">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="p-1.5 rounded-lg bg-blue-100 text-blue-700 shrink-0">
          <BellRing className="w-4 h-4" />
        </div>
        <div className="min-w-0">
          <span className="font-semibold">Rappel d'export manuel : </span>
          <span className="text-blue-900">
            {status.daysSinceLastExport === null
              ? "pensez à télécharger une copie complète (.json) sur votre appareil ou Google Drive (puis tous les " +
                status.intervalDays +
                ' jours).'
              : `votre dernier fichier .json date d'il y a ${status.daysSinceLastExport} jour${
                  status.daysSinceLastExport > 1 ? 's' : ''
                }. Téléchargez une nouvelle copie de sécurité.`}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
        <button
          type="button"
          disabled={isExporting}
          onClick={() => void handleQuickExport()}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-semibold transition-colors cursor-pointer shadow-2xs"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{isExporting ? 'Export...' : 'Exporter .json complet'}</span>
        </button>
        <button
          type="button"
          onClick={() => setCurrentView('backup')}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-blue-100/70 text-blue-800 border border-blue-200 font-medium transition-colors cursor-pointer"
        >
          <span>Options</span>
        </button>
        <button
          type="button"
          onClick={() => backupService.snoozeManualExportReminder(24)}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-blue-700 hover:bg-blue-100 transition-colors font-medium cursor-pointer"
          title="Rappeler demain (dans 24h)"
        >
          <Clock className="w-3 h-3" />
          <span>Demain</span>
        </button>
      </div>
    </div>
  );
}

interface LayoutProps {
  children: React.ReactNode;
  currentView: string;
  setCurrentView: (view: string) => void;
  onBack?: () => void;
  canGoBack?: boolean;
}

export function Layout({ children, currentView, setCurrentView, onBack, canGoBack }: LayoutProps) {
  const { isReadOnly, isMenuAllowed } = useAccess();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [quotaStats, setQuotaStats] = useState<QuotaStats>(getFirebaseQuotaStats);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncTime, setLastSyncTime] = useState<string | null>(null);

  useEffect(() => {
    const updateStats = () => setQuotaStats(getFirebaseQuotaStats());
    window.addEventListener('firebase_reads_updated', updateStats);
    window.addEventListener('firebase_writes_updated', updateStats);
    window.addEventListener('firebase_quota_warning', updateStats);
    window.addEventListener('firebase_priority_synced', (e: any) => {
      updateStats();
      if (e?.detail?.time) setLastSyncTime(e.detail.time);
    });

    return () => {
      window.removeEventListener('firebase_reads_updated', updateStats);
      window.removeEventListener('firebase_writes_updated', updateStats);
      window.removeEventListener('firebase_quota_warning', updateStats);
      window.removeEventListener('firebase_priority_synced', updateStats);
    };
  }, []);

  const handleQuickSync = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      const res = await syncAllCollections();
      if (res.success) {
        setLastSyncTime(res.time);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleJumpToQuickNote = (startVoice: boolean) => {
    try {
      sessionStorage.setItem('journal_quick_capture', startVoice ? 'voice' : 'text');
    } catch {}
    setCurrentView('journal');
  };

  return (
    <div className="flex h-screen bg-white text-stone-900 font-sans print:bg-white print:h-auto">
      {isSidebarOpen && (
        <div
          className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setIsSidebarOpen(false)}
        />
      )}

      <div className={`print:hidden fixed lg:relative z-50 lg:z-20 transition-transform duration-300 ${isSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <Sidebar
          currentView={currentView}
          setCurrentView={(view) => {
            setCurrentView(view);
            setIsSidebarOpen(false);
          }}
        />
      </div>

      <main className="flex-1 overflow-y-auto p-4 md:p-8 print:p-0 print:overflow-visible flex flex-col">
        <div className="flex items-center justify-between mb-4 bg-white/50 backdrop-blur-sm p-2 rounded-xl border border-stone-200/60 lg:hidden">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsSidebarOpen(true)}
              className="p-2 text-stone-500 hover:bg-stone-100 rounded-lg transition-colors"
            >
              <Menu className="w-6 h-6" />
            </button>
            {canGoBack && (
              <button
                onClick={onBack}
                className="p-2 text-stone-500 hover:bg-stone-100 rounded-lg transition-colors flex items-center gap-1"
              >
                <ChevronLeft className="w-5 h-5" />
                <span className="text-sm font-medium">Retour</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 pr-1">
            <button
              type="button"
              onClick={handleQuickSync}
              disabled={isSyncing}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium border transition-colors ${
                quotaStats.isQuotaExceeded
                  ? 'bg-amber-50 text-amber-800 border-amber-200'
                  : quotaStats.isMarginActive
                    ? 'bg-amber-50 text-amber-800 border-amber-200'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200'
              }`}
              title="Actualiser toutes les données depuis Firestore (plan, catalogue, semis, journal, tâches...)"
            >
              <RefreshCw className={`w-3 h-3 ${isSyncing ? 'animate-spin text-emerald-600' : 'text-stone-500'}`} />
              <span>{isSyncing ? 'Synchro...' : quotaStats.isQuotaExceeded ? 'Cache' : 'Synchro'}</span>
            </button>
            <span className="text-base font-serif font-medium text-stone-900 pr-2">Mon Potager</span>
          </div>
        </div>

        <div className="hidden lg:flex items-center justify-between mb-4 gap-4">
          <div>
            {canGoBack && (
              <button
                onClick={onBack}
                className="flex items-center gap-1.5 text-stone-500 hover:text-emerald-600 transition-colors text-sm font-medium group bg-white/50 backdrop-blur-sm px-3 py-1.5 rounded-lg border border-stone-200/60"
              >
                <ChevronLeft className="w-4 h-4" />
                Retour
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleQuickSync}
              disabled={isSyncing}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium border transition-all shadow-2xs ${
                quotaStats.isQuotaExceeded
                  ? 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                  : quotaStats.isMarginActive
                    ? 'bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
              }`}
              title="Forcer l’actualisation complète depuis Firestore (plan, catalogue, santé, dépenses, semis, arbres, journal, tâches et calendrier perpétuel)"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin text-emerald-600' : 'text-emerald-700'}`} />
              <span>
                {isSyncing
                  ? 'Synchronisation complète...'
                  : quotaStats.isQuotaExceeded
                    ? 'Mode Cache Local Actif'
                    : lastSyncTime
                      ? `Tout synchronisé à ${lastSyncTime}`
                      : 'Tout synchroniser'}
              </span>
            </button>
          </div>
        </div>

        <div className="max-w-6xl mx-auto w-full pb-16 lg:pb-6">
          <QuotaBanner />
          {!isReadOnly && <ManualExportReminderBanner setCurrentView={setCurrentView} />}
          {children}
        </div>
      </main>

      {(() => {
        const isJournalView = currentView === 'journal';
        const isCalendarView =
          currentView === 'calendar' ||
          currentView === 'calendar-perpetual' ||
          currentView === 'perpetual' ||
          currentView === 'calendar-multiplications' ||
          currentView === 'multiplications' ||
          currentView === 'calendar-harvest-storage';

        const showCalendarBtn = !isCalendarView && isMenuAllowed('calendar');
        const showJournalBtns = !isReadOnly && !isJournalView && isMenuAllowed('journal');

        if (!showCalendarBtn && !showJournalBtns) return null;

        return (
          <div className="fixed bottom-4 right-4 z-40 flex items-center gap-2 print:hidden">
            {showCalendarBtn && (
              <button
                type="button"
                onClick={() => setCurrentView('calendar')}
                className="flex items-center gap-1.5 px-3 sm:px-3.5 py-2.5 rounded-full bg-white hover:bg-stone-50 text-stone-800 border border-stone-200 shadow-lg text-xs font-semibold transition-transform active:scale-95 cursor-pointer"
                title="Ouvrir les Calendriers (Agenda, Perpétuel, Multiplications, Récolte & Stockage)"
              >
                <Calendar className="w-4 h-4 text-amber-600" />
                <span>Calendriers</span>
              </button>
            )}
            {showJournalBtns && (
              <>
                <button
                  type="button"
                  onClick={() => handleJumpToQuickNote(false)}
                  className="flex items-center gap-1.5 px-3 sm:px-3.5 py-2.5 rounded-full bg-white hover:bg-stone-50 text-stone-800 border border-stone-200 shadow-lg text-xs font-semibold transition-transform active:scale-95 cursor-pointer"
                  title="Ouvrir le Journal et saisir une note rapide"
                >
                  <PenLine className="w-4 h-4 text-emerald-600" />
                  <span className="hidden sm:inline">+ Note journal</span>
                  <span className="sm:hidden">+ Note</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleJumpToQuickNote(true)}
                  className="flex items-center gap-1.5 px-3.5 sm:px-4 py-2.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-600/30 text-xs font-bold transition-transform active:scale-95 cursor-pointer"
                  title="Dicter immédiatement une note vocale dans le Journal"
                >
                  <Mic className="w-4 h-4" />
                  <span>Note vocale</span>
                </button>
              </>
            )}
          </div>
        );
      })()}
    </div>
  );
}
