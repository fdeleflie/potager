import React, { StrictMode, createContext, useContext, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { User, onAuthStateChanged } from 'firebase/auth';
import { Lock, LogOut, Sprout } from 'lucide-react';
import { auth, loginWithGoogle, logout } from './firebase';
import {
  getLocalOnlyMode,
  isWriteQuotaExceededToday,
  setRuntimeAccessState,
} from './hooks/useFirebaseData';
import {
  ALL_SHAREABLE_MENU_IDS,
  DEFAULT_READONLY_MENUS,
  LEGACY_MEMBER_EMAIL,
  OWNER_EMAIL,
  ensureOwnerBootstrapAndKdeleflieGrant,
  fetchAccessGrantForEmail,
  fetchOwnerShareUid,
  getFirstAllowedView,
  isViewAllowedForAccess,
  normalizeEmail,
  parseShareParamsFromUrl,
} from './services/accessControl';
import { AccessContextValue, AccessProvider } from './contexts/AccessContext';
import App from './App.tsx';
import './index.css';

class RootErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown) {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : String(error || 'Erreur inconnue'),
    };
  }

  componentDidCatch(error: unknown) {
    console.error('Erreur critique au chargement de Potager:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
          <div className="bg-white p-8 rounded-2xl shadow-lg border border-stone-200 max-w-md w-full text-center space-y-4">
            <div className="mx-auto w-14 h-14 bg-amber-100 text-amber-700 rounded-full flex items-center justify-center">
              <Sprout className="w-7 h-7" />
            </div>
            <h1 className="text-xl font-serif font-semibold text-stone-900">
              Impossible d’afficher la page
            </h1>
            <p className="text-sm text-stone-600">
              Une erreur est survenue pendant le chargement. Rechargez l’application pour réessayer.
            </p>
            {this.state.message && (
              <p className="text-xs text-stone-500 bg-stone-50 border border-stone-200 rounded-lg px-3 py-2 break-words">
                {this.state.message}
              </p>
            )}
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="w-full py-2.5 px-4 bg-emerald-600 text-white rounded-xl font-medium hover:bg-emerald-700 transition cursor-pointer"
            >
              Recharger l’application
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  login: async () => {},
  logout: async () => {},
});

export const useAuth = () => useContext(AuthContext);

const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [accessState, setAccessState] = useState<AccessContextValue | null>(null);
  const [accessLoading, setAccessLoading] = useState(false);

  useEffect(() => {
    let activeSession = true;

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!activeSession) return;
      setUser(currentUser);

      if (!currentUser) {
        setRuntimeAccessState({ targetUid: null, isReadOnly: false, isOwner: false });
        setAccessState(null);
        setAccessLoading(false);
        setLoading(false);
        return;
      }

      setAccessLoading(true);
      setLoading(false);

      const email = normalizeEmail(currentUser.email);
      const urlPreset = parseShareParamsFromUrl();

      if (email === OWNER_EMAIL && currentUser.emailVerified !== false) {
        setRuntimeAccessState({
          targetUid: currentUser.uid,
          isReadOnly: false,
          isOwner: true,
        });

        const ownerAccess: AccessContextValue = {
          isOwner: true,
          isAuthorized: true,
          isReadOnly: false,
          role: 'full',
          userEmail: email,
          targetOwnerUid: currentUser.uid,
          allowedMenus: ALL_SHAREABLE_MENU_IDS,
          initialViewOverride: urlPreset.view,
          initialOrchard3DPreset: urlPreset.orchard3DPreset,
          grant: null,
          isMenuAllowed: () => true,
        };
        if (activeSession) {
          setAccessState(ownerAccess);
          setAccessLoading(false);
        }

        if (
          (typeof navigator === 'undefined' || navigator.onLine !== false) &&
          !getLocalOnlyMode() &&
          !isWriteQuotaExceededToday()
        ) {
          void ensureOwnerBootstrapAndKdeleflieGrant(currentUser.uid);
        }
        return;
      }

      // Non-owner Google account: verify invitation in access_grants + owner share UID
      try {
        const grant = await fetchAccessGrantForEmail(email).catch(() => null);
        const isLegacyKdeleflie = !grant && email === LEGACY_MEMBER_EMAIL;

        if (!grant && !isLegacyKdeleflie) {
          setRuntimeAccessState({ targetUid: null, isReadOnly: true, isOwner: false });
          if (activeSession) {
            setAccessState({
              isOwner: false,
              isAuthorized: false,
              isReadOnly: true,
              role: 'readonly',
              userEmail: email,
              targetOwnerUid: null,
              allowedMenus: [],
              grant: null,
              isMenuAllowed: () => false,
            });
            setAccessLoading(false);
          }
          return;
        }

        if (grant && !grant.active) {
          setRuntimeAccessState({ targetUid: null, isReadOnly: true, isOwner: false });
          if (activeSession) {
            setAccessState({
              isOwner: false,
              isAuthorized: false,
              isReadOnly: true,
              role: 'readonly',
              userEmail: email,
              targetOwnerUid: null,
              allowedMenus: [],
              grant,
              isMenuAllowed: () => false,
            });
            setAccessLoading(false);
          }
          return;
        }

        const ownerUid =
          grant?.ownerUid ||
          (await fetchOwnerShareUid().catch(() => null)) ||
          (() => {
            try {
              return localStorage.getItem('potager_shared_uid_fdeleflie');
            } catch {
              return null;
            }
          })();

        if (!ownerUid) {
          setRuntimeAccessState({ targetUid: null, isReadOnly: true, isOwner: false });
          if (activeSession) {
            setAccessState({
              isOwner: false,
              isAuthorized: false,
              isReadOnly: true,
              role: 'readonly',
              userEmail: email,
              targetOwnerUid: null,
              allowedMenus: [],
              grant,
              isMenuAllowed: () => false,
            });
            setAccessLoading(false);
          }
          return;
        }

        try {
          localStorage.setItem('potager_shared_uid_fdeleflie', ownerUid);
        } catch {}

        const role = grant?.role === 'full' ? 'full' : 'readonly';
        const isReadOnly = role !== 'full';
        const allowedMenus =
          role === 'full'
            ? ALL_SHAREABLE_MENU_IDS
            : grant?.allowedMenus && grant.allowedMenus.length > 0
              ? grant.allowedMenus
              : isLegacyKdeleflie
                ? DEFAULT_READONLY_MENUS
                : [];

        const isAllowedForUser = (viewId: string) =>
          isViewAllowedForAccess(viewId, { isOwner: false, role, allowedMenus });

        const preferredView =
          urlPreset.view && isAllowedForUser(urlPreset.view)
            ? urlPreset.view
            : grant?.defaultView && isAllowedForUser(grant.defaultView)
              ? grant.defaultView
              : undefined;

        const initialViewOverride = getFirstAllowedView({
          isOwner: false,
          role,
          allowedMenus,
          preferredView,
        });

        const mergedPreset =
          urlPreset.orchard3DPreset || grant?.orchard3DPreset
            ? {
                ...(grant?.orchard3DPreset || {}),
                ...(urlPreset.orchard3DPreset || {}),
              }
            : undefined;

        setRuntimeAccessState({
          targetUid: ownerUid,
          isReadOnly,
          isOwner: false,
        });

        if (activeSession) {
          setAccessState({
            isOwner: false,
            isAuthorized: allowedMenus.length > 0 || role === 'full',
            isReadOnly,
            role,
            userEmail: email,
            targetOwnerUid: ownerUid,
            allowedMenus,
            initialViewOverride,
            initialOrchard3DPreset: mergedPreset,
            grant,
            isMenuAllowed: isAllowedForUser,
          });
          setAccessLoading(false);
        }
      } catch (err) {
        console.warn('Access resolution failed:', err);
        setRuntimeAccessState({ targetUid: null, isReadOnly: true, isOwner: false });
        if (activeSession) {
          setAccessState({
            isOwner: false,
            isAuthorized: false,
            isReadOnly: true,
            role: 'readonly',
            userEmail: email,
            targetOwnerUid: null,
            allowedMenus: [],
            grant: null,
            isMenuAllowed: () => false,
          });
          setAccessLoading(false);
        }
      }
    });

    return () => {
      activeSession = false;
      unsubscribe();
    };
  }, []);

  if (loading || (user && accessLoading)) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center">
        <div className="flex flex-col items-center gap-4 text-emerald-600">
          <Sprout className="w-12 h-12 animate-pulse" />
          <p className="font-medium">Chargement...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
        <div className="bg-white p-8 rounded-2xl shadow-xl max-w-md w-full text-center space-y-6">
          <div className="mx-auto w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mb-6">
            <Sprout className="w-8 h-8" />
          </div>
          <h1 className="text-2xl font-serif font-bold text-stone-900">Bienvenue sur Potager</h1>
          <p className="text-stone-600">
            Connectez-vous avec votre compte Google autorisé pour accéder au jardin.
          </p>
          <button
            onClick={loginWithGoogle}
            className="w-full py-3 px-4 bg-emerald-600 text-white rounded-xl font-medium hover:bg-emerald-700 transition shadow-sm hover:shadow-md cursor-pointer"
          >
            Se connecter avec Google
          </button>
        </div>
      </div>
    );
  }

  if (!accessState || !accessState.isAuthorized) {
    return (
      <div className="min-h-screen bg-stone-50 flex items-center justify-center p-4">
        <div className="bg-white p-8 rounded-2xl shadow-xl border border-stone-200 max-w-md w-full text-center space-y-5">
          <div className="mx-auto w-14 h-14 bg-amber-100 text-amber-700 rounded-full flex items-center justify-center">
            <Lock className="w-7 h-7" />
          </div>
          <h1 className="text-xl font-serif font-bold text-stone-900">Accès privé réservé</h1>
          <p className="text-sm text-stone-600 leading-relaxed">
            Ce jardin est privé. Le compte{' '}
            <span className="font-semibold text-stone-900">{user.email || 'connecté'}</span>{' '}
            n’est pas autorisé à consulter cet espace (ou aucun menu ne lui a été attribué).
          </p>
          <button
            type="button"
            onClick={logout}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 bg-stone-900 hover:bg-stone-800 text-white rounded-xl text-sm font-medium transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Changer de compte Google</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ user, loading, login: loginWithGoogle, logout }}>
      <AccessProvider value={accessState}>{children}</AccessProvider>
    </AuthContext.Provider>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RootErrorBoundary>
      <AuthProvider>
        <App />
      </AuthProvider>
    </RootErrorBoundary>
  </StrictMode>
);
