import React, { useState } from 'react';
import { 
  LayoutDashboard, 
  Sprout, 
  BookOpen, 
  Book, 
  Settings, 
  Trash2, 
  Save, 
  Printer,
  BarChart3,
  Scale,
  Map,
  Calendar,
  Cloud,
  CheckSquare,
  Plus
} from 'lucide-react';

interface SidebarProps {
  currentView: string;
  setCurrentView: (view: string) => void;
}

import { useSeason } from '../contexts/SeasonContext';
import { NewSeasonModal } from './NewSeasonModal';

export function Sidebar({ currentView, setCurrentView }: SidebarProps) {
  const { seasons, currentSeasonId, setCurrentSeasonId, isLoading } = useSeason();
  const [isCreateSeasonModalOpen, setIsCreateSeasonModalOpen] = useState(false);

  const handleOpenCreateModal = () => {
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
  ];

  return (
    <div className="w-40 bg-stone-900 text-stone-300 flex flex-col h-full">
      <div className="p-2.5">
        <h1 className="text-base font-serif text-emerald-400 flex items-center gap-1.5 mb-2">
          <Sprout className="w-4 h-4" />
          PotagerApp
        </h1>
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
              <option value="__new__">+ Nouvelle saison...</option>
            </select>
            <button
              id="sidebar-add-season-btn"
              type="button"
              onClick={handleOpenCreateModal}
              className="p-1 text-stone-400 hover:text-emerald-400 hover:bg-stone-800 rounded transition-colors flex-shrink-0"
              title="Créer une nouvelle saison"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
      <nav className="flex-1 px-1.5 space-y-0.5">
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
      <div className="p-1.5 text-[8px] text-stone-500 text-center">
        Gestion de semis v1.0
      </div>

      <NewSeasonModal
        isOpen={isCreateSeasonModalOpen}
        onClose={() => setIsCreateSeasonModalOpen(false)}
      />
    </div>
  );
}
