import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  Edit2,
  Eye,
  Link2,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import {
  AccessGrant,
  AccessRole,
  ALL_SHAREABLE_MENU_IDS,
  DEFAULT_READONLY_MENUS,
  Orchard3DPreset,
  OWNER_EMAIL,
  SHAREABLE_MENUS,
  ShareableMenuId,
  buildShareLink,
  fetchAllAccessGrants,
  isValidInviteEmail,
  normalizeEmail,
  removeAccessGrant,
  saveAccessGrant,
} from '../services/accessControl';
import { useAccess } from '../contexts/AccessContext';

const SEASON_LABELS: Record<'spring' | 'summer' | 'autumn' | 'winter', string> = {
  spring: 'Printemps',
  summer: 'Été',
  autumn: 'Automne',
  winter: 'Hiver',
};

const DEFAULT_3D_PRESET: Orchard3DPreset = {
  open3D: true,
  season: 'summer',
  growthMode: 'adult',
  showLabels: true,
  showVarieties: true,
  showCatalogRings: false,
  showLegend: false,
  cameraMode: 'orbit',
};

export function AccessSharingPanel() {
  const { isOwner, targetOwnerUid } = useAccess();
  const [grants, setGrants] = useState<AccessGrant[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Add/Edit form state
  const [editingEmail, setEditingEmail] = useState<string | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [roleInput, setRoleInput] = useState<AccessRole>('readonly');
  const [activeInput, setActiveInput] = useState(true);
  const [allowedMenusInput, setAllowedMenusInput] = useState<ShareableMenuId[]>(['plan-verger']);
  const [defaultViewInput, setDefaultViewInput] = useState<ShareableMenuId>('plan-verger');
  const [preset3D, setPreset3D] = useState<Orchard3DPreset>({ ...DEFAULT_3D_PRESET });
  const [deleteConfirmEmail, setDeleteConfirmEmail] = useState<string | null>(null);

  // Quick share link generator state
  const [quickView, setQuickView] = useState<ShareableMenuId>('plan-verger');
  const [quickPreset3D, setQuickPreset3D] = useState<Orchard3DPreset>({ ...DEFAULT_3D_PRESET });

  const loadGrants = async () => {
    setIsLoading(true);
    try {
      const list = await fetchAllAccessGrants();
      list.sort((a, b) => a.email.localeCompare(b.email));
      setGrants(list);
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.message || 'Impossible de charger la liste des accès.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOwner) {
      void loadGrants();
    }
  }, [isOwner]);

  if (!isOwner) {
    return (
      <div className="p-6 text-center text-sm text-stone-500">
        Cette section est réservée uniquement au propriétaire du jardin.
      </div>
    );
  }

  const resetForm = () => {
    setEditingEmail(null);
    setEmailInput('');
    setLabelInput('');
    setRoleInput('readonly');
    setActiveInput(true);
    setAllowedMenusInput(['plan-verger']);
    setDefaultViewInput('plan-verger');
    setPreset3D({ ...DEFAULT_3D_PRESET });
  };

  const handleEditGrant = (grant: AccessGrant) => {
    setEditingEmail(grant.email);
    setEmailInput(grant.email);
    setLabelInput(grant.label || '');
    setRoleInput(grant.role);
    setActiveInput(grant.active);
    const menus = grant.allowedMenus.length > 0 ? grant.allowedMenus : ['plan-verger'];
    setAllowedMenusInput(menus as ShareableMenuId[]);
    setDefaultViewInput(
      grant.defaultView && menus.includes(grant.defaultView)
        ? grant.defaultView
        : (menus[0] as ShareableMenuId)
    );
    setPreset3D({
      ...DEFAULT_3D_PRESET,
      ...(grant.orchard3DPreset || {}),
      open3D: Boolean(grant.orchard3DPreset?.open3D),
    });
    setFeedback(null);
  };

  const toggleMenu = (menuId: ShareableMenuId) => {
    setAllowedMenusInput((prev) => {
      const next = prev.includes(menuId) ? prev.filter((id) => id !== menuId) : [...prev, menuId];
      if (next.length > 0 && !next.includes(defaultViewInput)) {
        setDefaultViewInput(next[0]);
      }
      return next;
    });
  };

  const handleSaveGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const normalized = normalizeEmail(emailInput);
    if (!isValidInviteEmail(normalized)) {
      setFeedback({ type: 'err', text: 'Veuillez saisir une adresse e-mail Google valide.' });
      return;
    }
    if (normalized === OWNER_EMAIL) {
      setFeedback({
        type: 'err',
        text: 'Votre compte propriétaire dispose déjà de tous les droits.',
      });
      return;
    }
    if (roleInput === 'readonly' && allowedMenusInput.length === 0) {
      setFeedback({
        type: 'err',
        text: 'Sélectionnez au moins un menu visible pour cet accès en lecture seule.',
      });
      return;
    }
    if (!targetOwnerUid) {
      setFeedback({ type: 'err', text: 'Identifiant propriétaire introuvable.' });
      return;
    }

    setIsSaving(true);
    try {
      const finalMenus =
        roleInput === 'full' ? ALL_SHAREABLE_MENU_IDS : allowedMenusInput;
      const finalDefaultView = finalMenus.includes(defaultViewInput)
        ? defaultViewInput
        : finalMenus[0];

      await saveAccessGrant({
        email: normalized,
        label: labelInput,
        role: roleInput,
        active: activeInput,
        allowedMenus: finalMenus,
        defaultView: finalDefaultView,
        orchard3DPreset: finalMenus.includes('plan-verger') ? preset3D : undefined,
        ownerUid: targetOwnerUid,
      });

      setFeedback({
        type: 'ok',
        text: editingEmail
          ? `Droits mis à jour pour ${normalized}.`
          : `${normalized} ajouté(e) avec succès.`,
      });
      resetForm();
      await loadGrants();
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.message || 'Erreur lors de l’enregistrement.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleActive = async (grant: AccessGrant) => {
    if (!targetOwnerUid) return;
    try {
      await saveAccessGrant({
        email: grant.email,
        label: grant.label,
        role: grant.role,
        active: !grant.active,
        allowedMenus: grant.allowedMenus,
        defaultView: grant.defaultView,
        orchard3DPreset: grant.orchard3DPreset,
        ownerUid: grant.ownerUid || targetOwnerUid,
      });
      await loadGrants();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Erreur de mise à jour.' });
    }
  };

  const handleConfirmDelete = async (email: string) => {
    try {
      await removeAccessGrant(email);
      setDeleteConfirmEmail(null);
      if (editingEmail === email) resetForm();
      setFeedback({ type: 'ok', text: `Accès supprimé pour ${email}.` });
      await loadGrants();
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || 'Impossible de supprimer cet accès.' });
    }
  };

  const handleCopyText = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2200);
    } catch {
      setFeedback({ type: 'err', text: 'Copie impossible depuis ce navigateur.' });
    }
  };

  const quickShareUrl = buildShareLink({
    view: quickView,
    orchard3DPreset: quickView === 'plan-verger' ? quickPreset3D : undefined,
  });

  return (
    <div className="space-y-5">
      {/* Owner security summary */}
      <div className="p-4 rounded-xl bg-emerald-50/80 border border-emerald-200 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-emerald-100 text-emerald-800 shrink-0">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm font-semibold text-emerald-950">
                Propriétaire unique : {OWNER_EMAIL}
              </h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-200 text-emerald-900">
                Accès complet
              </span>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed">
              L’application est privée : seuls votre compte et les adresses Google autorisées ci-dessous peuvent s’y connecter. Les personnes en <strong>Lecture seule</strong> peuvent naviguer et modifier librement l’affichage 3D (saison, variétés, espèces…) sans jamais rien sauvegarder ni altérer.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadGrants()}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-stone-50 border border-stone-200 text-xs font-medium text-stone-700 cursor-pointer shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Actualiser</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-0.5 hover:opacity-70 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Authorized members list */}
      <div className="bg-white rounded-xl border border-stone-200 overflow-hidden">
        <div className="px-4 py-3 bg-stone-50 border-b border-stone-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-stone-800">
            <UserCheck className="w-4 h-4 text-emerald-600" />
            <span>Personnes autorisées ({grants.length})</span>
          </div>
          <span className="text-[11px] text-stone-500">
            Modification immédiate côté base de données
          </span>
        </div>

        {isLoading ? (
          <div className="p-6 text-center text-xs text-stone-500">Chargement des accès...</div>
        ) : grants.length === 0 ? (
          <div className="p-6 text-center text-xs text-stone-500">
            Aucune autre personne autorisée pour le moment. Vous êtes le seul à accéder à l’outil.
          </div>
        ) : (
          <div className="divide-y divide-stone-100">
            {grants.map((grant) => {
              const grantShareUrl = buildShareLink({
                view: grant.defaultView || grant.allowedMenus[0] || 'plan-verger',
                orchard3DPreset: grant.orchard3DPreset,
              });
              const isCopied = copiedId === `grant_${grant.email}`;
              const isConfirmingDelete = deleteConfirmEmail === grant.email;

              return (
                <div
                  key={grant.email}
                  className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    grant.active ? 'bg-white' : 'bg-stone-50/80 opacity-75'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm text-stone-900 truncate">
                        {grant.label ? `${grant.label} · ${grant.email}` : grant.email}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          grant.role === 'full'
                            ? 'bg-amber-100 text-amber-900'
                            : 'bg-sky-100 text-sky-900'
                        }`}
                      >
                        {grant.role === 'full' ? (
                          <ShieldCheck className="w-3 h-3" />
                        ) : (
                          <Eye className="w-3 h-3" />
                        )}
                        <span>{grant.role === 'full' ? 'Accès complet' : 'Lecture seule'}</span>
                      </span>
                      {!grant.active && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-stone-200 text-stone-700">
                          <Lock className="w-2.5 h-2.5" />
                          <span>Suspendu</span>
                        </span>
                      )}
                    </div>

                    <div className="text-[11px] text-stone-500 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      {grant.role === 'full' ? (
                        <span>Tous les menus (hors gestion des accès)</span>
                      ) : (
                        <span>
                          Menus :{' '}
                          <strong className="font-medium text-stone-700">
                            {grant.allowedMenus
                              .map(
                                (id) =>
                                  SHAREABLE_MENUS.find((m) => m.id === id)?.label || id
                              )
                              .join(', ') || 'Aucun'}
                          </strong>
                        </span>
                      )}
                      {grant.orchard3DPreset?.open3D && grant.allowedMenus.includes('plan-verger') && (
                        <span className="text-emerald-700 font-medium">
                          · Ouvre en 3D ({SEASON_LABELS[grant.orchard3DPreset.season || 'summer']}
                          {grant.orchard3DPreset.showVarieties ? ', variétés' : ''}
                          {grant.orchard3DPreset.showLabels ? ', espèces' : ''})
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleCopyText(grantShareUrl, `grant_${grant.email}`)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-50 hover:bg-emerald-50 border border-stone-200 hover:border-emerald-200 text-[11px] font-medium text-stone-700 cursor-pointer"
                      title="Copier le lien configuré pour cette personne"
                    >
                      {isCopied ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-stone-500" />
                      )}
                      <span>{isCopied ? 'Copié' : 'Lien'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleToggleActive(grant)}
                      className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-medium cursor-pointer ${
                        grant.active
                          ? 'bg-white border-stone-200 text-stone-700 hover:bg-amber-50'
                          : 'bg-emerald-600 border-emerald-600 text-white hover:bg-emerald-700'
                      }`}
                    >
                      {grant.active ? 'Suspendre' : 'Réactiver'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleEditGrant(grant)}
                      className="p-1.5 rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-100 cursor-pointer"
                      title="Modifier les menus et réglages"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>

                    {isConfirmingDelete ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleConfirmDelete(grant.email)}
                          className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Confirmer
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteConfirmEmail(null)}
                          className="px-2 py-1 rounded-lg bg-stone-200 text-stone-700 text-[11px] cursor-pointer"
                        >
                          Annuler
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setDeleteConfirmEmail(grant.email)}
                        className="p-1.5 rounded-lg border border-stone-200 text-stone-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Retirer l'accès"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add / Edit grant form */}
      <form
        onSubmit={handleSaveGrant}
        className="bg-white rounded-xl border border-stone-200 p-4 space-y-4"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-stone-900">
            <UserPlus className="w-4 h-4 text-emerald-600" />
            <span>
              {editingEmail
                ? `Modifier les droits de ${editingEmail}`
                : 'Autoriser une nouvelle personne'}
            </span>
          </div>
          {editingEmail && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-stone-500 hover:text-stone-800 underline cursor-pointer"
            >
              Annuler la modification
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-stone-600 mb-1">
              E-mail du compte Google *
            </label>
            <input
              type="email"
              required
              disabled={Boolean(editingEmail)}
              value={emailInput}
              onChange={(e) => setEmailInput(e.target.value)}
              placeholder="exemple@gmail.com"
              className="w-full px-3 py-2 text-xs rounded-lg border border-stone-300 focus:ring-2 focus:ring-emerald-500 outline-none disabled:bg-stone-100"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-stone-600 mb-1">
              Prénom ou note (optionnel)
            </label>
            <input
              type="text"
              maxLength={80}
              value={labelInput}
              onChange={(e) => setLabelInput(e.target.value)}
              placeholder="Ex. Karine, Voisin, Paysagiste..."
              className="w-full px-3 py-2 text-xs rounded-lg border border-stone-300 focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-stone-600 mb-1">
              Niveau d’accès
            </label>
            <select
              value={roleInput}
              onChange={(e) => setRoleInput(e.target.value as AccessRole)}
              className="w-full px-3 py-2 text-xs rounded-lg border border-stone-300 focus:ring-2 focus:ring-emerald-500 outline-none bg-white"
            >
              <option value="readonly">Lecture seule (aucune sauvegarde)</option>
              <option value="full">Accès complet (lecture + écriture)</option>
            </select>
          </div>
        </div>

        {roleInput === 'readonly' && (
          <div className="space-y-3 pt-1 border-t border-stone-100">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-stone-800">
                Menus visibles pour cette personne
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setAllowedMenusInput(['plan-verger']);
                    setDefaultViewInput('plan-verger');
                  }}
                  className="px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-[11px] font-medium border border-emerald-200 cursor-pointer"
                >
                  Uniquement Plan Verger
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAllowedMenusInput(['plan-verger', 'plan-potager', 'encyclopedia']);
                    setDefaultViewInput('plan-verger');
                  }}
                  className="px-2 py-1 rounded-md bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-medium cursor-pointer"
                >
                  Plans + Catalogue
                </button>
                <button
                  type="button"
                  onClick={() => setAllowedMenusInput([...DEFAULT_READONLY_MENUS])}
                  className="px-2 py-1 rounded-md bg-stone-100 hover:bg-stone-200 text-stone-700 text-[11px] font-medium cursor-pointer"
                >
                  Tout cocher
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {SHAREABLE_MENUS.map((menu) => {
                const checked = allowedMenusInput.includes(menu.id);
                return (
                  <label
                    key={menu.id}
                    className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                      checked
                        ? 'bg-emerald-50/70 border-emerald-300 text-stone-900'
                        : 'bg-stone-50/60 border-stone-200 text-stone-600 hover:bg-stone-100/70'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleMenu(menu.id)}
                      className="mt-0.5 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold leading-tight">{menu.label}</div>
                      <div className="text-[11px] text-stone-500 mt-0.5">{menu.description}</div>
                    </div>
                  </label>
                );
              })}
            </div>

            {allowedMenusInput.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div>
                  <label className="block text-[11px] font-semibold text-stone-600 mb-1">
                    Page d’ouverture par défaut
                  </label>
                  <select
                    value={
                      allowedMenusInput.includes(defaultViewInput)
                        ? defaultViewInput
                        : allowedMenusInput[0]
                    }
                    onChange={(e) => setDefaultViewInput(e.target.value as ShareableMenuId)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-stone-300 bg-white outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {allowedMenusInput.map((id) => (
                      <option key={id} value={id}>
                        {SHAREABLE_MENUS.find((m) => m.id === id)?.label || id}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {allowedMenusInput.includes('plan-verger') && (
              <div className="p-3 rounded-xl bg-stone-50 border border-stone-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-semibold text-stone-800">
                    Réglages d’ouverture de la Vue 3D du verger
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(preset3D.open3D)}
                      onChange={(e) =>
                        setPreset3D((prev) => ({ ...prev, open3D: e.target.checked }))
                      }
                      className="rounded border-stone-300 text-emerald-600"
                    />
                    <span>Ouvrir directement en 3D</span>
                  </label>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[10px] font-semibold text-stone-500 mb-1">
                      Saison au lancement
                    </label>
                    <select
                      value={preset3D.season || 'summer'}
                      onChange={(e) =>
                        setPreset3D((prev) => ({
                          ...prev,
                          season: e.target.value as Orchard3DPreset['season'],
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-stone-300 bg-white"
                    >
                      <option value="spring">Printemps</option>
                      <option value="summer">Été</option>
                      <option value="autumn">Automne</option>
                      <option value="winter">Hiver</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-stone-500 mb-1">
                      Taille des arbres
                    </label>
                    <select
                      value={preset3D.growthMode || 'adult'}
                      onChange={(e) =>
                        setPreset3D((prev) => ({
                          ...prev,
                          growthMode: e.target.value as 'adult' | 'young',
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-stone-300 bg-white"
                    >
                      <option value="adult">Adulte</option>
                      <option value="young">Jeune</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[10px] font-semibold text-stone-500 mb-1">
                      Caméra
                    </label>
                    <select
                      value={preset3D.cameraMode || 'orbit'}
                      onChange={(e) =>
                        setPreset3D((prev) => ({
                          ...prev,
                          cameraMode: e.target.value as 'orbit' | 'walk',
                        }))
                      }
                      className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-stone-300 bg-white"
                    >
                      <option value="orbit">Maquette</option>
                      <option value="walk">Balade</option>
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 pt-1">
                  {[
                    { key: 'showLabels', label: 'Afficher Espèces' },
                    { key: 'showVarieties', label: 'Afficher Variétés' },
                    { key: 'showCatalogRings', label: 'Afficher Anneaux' },
                    { key: 'showLegend', label: 'Ouvrir Légende' },
                  ].map((opt) => (
                    <label
                      key={opt.key}
                      className="inline-flex items-center gap-1.5 text-xs text-stone-700 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean((preset3D as any)[opt.key])}
                        onChange={(e) =>
                          setPreset3D((prev) => ({
                            ...prev,
                            [opt.key]: e.target.checked,
                          }))
                        }
                        className="rounded border-stone-300 text-emerald-600"
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs text-stone-700 cursor-pointer">
            <input
              type="checkbox"
              checked={activeInput}
              onChange={(e) => setActiveInput(e.target.checked)}
              className="rounded border-stone-300 text-emerald-600"
            />
            <span>Accès actif immédiatement</span>
          </label>

          <button
            type="submit"
            disabled={isSaving}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-sm cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>
              {isSaving
                ? 'Enregistrement...'
                : editingEmail
                  ? 'Mettre à jour'
                  : 'Ajouter cette personne'}
            </span>
          </button>
        </div>
      </form>

      {/* Quick Direct Share Link Generator */}
      <div className="bg-stone-50 rounded-xl border border-stone-200 p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold text-stone-800">
          <Link2 className="w-4 h-4 text-emerald-600" />
          <span>Créer un lien direct (ex. ouverture directe du verger en 3D)</span>
        </div>
        <p className="text-[11px] text-stone-600">
          Préparez un lien personnalisé à envoyer à une personne autorisée : elle arrivera directement sur la vue choisie avec ces paramètres de départ, tout en restant en lecture seule.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
          <div>
            <label className="block text-[10px] font-semibold text-stone-500 mb-1">
              Menu ciblé
            </label>
            <select
              value={quickView}
              onChange={(e) => setQuickView(e.target.value as ShareableMenuId)}
              className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-stone-300 bg-white"
            >
              {SHAREABLE_MENUS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          {quickView === 'plan-verger' && (
            <>
              <div>
                <label className="block text-[10px] font-semibold text-stone-500 mb-1">
                  Saison 3D
                </label>
                <select
                  value={quickPreset3D.season || 'summer'}
                  onChange={(e) =>
                    setQuickPreset3D((prev) => ({
                      ...prev,
                      season: e.target.value as Orchard3DPreset['season'],
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-stone-300 bg-white"
                >
                  <option value="spring">Printemps</option>
                  <option value="summer">Été</option>
                  <option value="autumn">Automne</option>
                  <option value="winter">Hiver</option>
                </select>
              </div>
              <div>
                <label className="block text-[10px] font-semibold text-stone-500 mb-1">
                  Taille 3D
                </label>
                <select
                  value={quickPreset3D.growthMode || 'adult'}
                  onChange={(e) =>
                    setQuickPreset3D((prev) => ({
                      ...prev,
                      growthMode: e.target.value as 'adult' | 'young',
                    }))
                  }
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-stone-300 bg-white"
                >
                  <option value="adult">Adulte</option>
                  <option value="young">Jeune</option>
                </select>
              </div>
              <div className="flex flex-wrap items-end gap-2.5 pb-1">
                <label className="inline-flex items-center gap-1 text-xs text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(quickPreset3D.open3D)}
                    onChange={(e) =>
                      setQuickPreset3D((prev) => ({ ...prev, open3D: e.target.checked }))
                    }
                    className="rounded border-stone-300 text-emerald-600"
                  />
                  <span>3D</span>
                </label>
                <label className="inline-flex items-center gap-1 text-xs text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(quickPreset3D.showLabels)}
                    onChange={(e) =>
                      setQuickPreset3D((prev) => ({ ...prev, showLabels: e.target.checked }))
                    }
                    className="rounded border-stone-300 text-emerald-600"
                  />
                  <span>Espèces</span>
                </label>
                <label className="inline-flex items-center gap-1 text-xs text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(quickPreset3D.showVarieties)}
                    onChange={(e) =>
                      setQuickPreset3D((prev) => ({ ...prev, showVarieties: e.target.checked }))
                    }
                    className="rounded border-stone-300 text-emerald-600"
                  />
                  <span>Variétés</span>
                </label>
                <label className="inline-flex items-center gap-1 text-xs text-stone-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(quickPreset3D.showCatalogRings)}
                    onChange={(e) =>
                      setQuickPreset3D((prev) => ({
                        ...prev,
                        showCatalogRings: e.target.checked,
                      }))
                    }
                    className="rounded border-stone-300 text-emerald-600"
                  />
                  <span>Anneaux</span>
                </label>
              </div>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            readOnly
            value={quickShareUrl}
            onClick={(e) => (e.target as HTMLInputElement).select()}
            className="flex-1 px-3 py-1.5 text-[11px] text-stone-600 bg-white border border-stone-200 rounded-lg outline-none"
          />
          <button
            type="button"
            onClick={() => void handleCopyText(quickShareUrl, 'quick_share')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            {copiedId === 'quick_share' ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Copié</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copier le lien</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
