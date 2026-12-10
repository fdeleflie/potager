import React, { StrictMode, createContext, useContext, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { User, onAuthStateChanged } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { Sprout } from 'lucide-react';
import { auth, loginWithGoogle, logout, dbFirebase } from './firebase';
import { getLocalOnlyMode, isWriteQuotaExceededToday, markWriteQuotaExceeded } from './hooks/useFirebaseData';
import App from './App.tsx';
import './index.css';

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
  logout: async () => {}
});

export const useAuth = () => useContext(AuthContext);

const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setLoading(false);

      if (
        currentUser &&
        currentUser.email === 'fdeleflie@gmail.com' &&
        (typeof navigator === 'undefined' || navigator.onLine !== false) &&
        !getLocalOnlyMode() &&
        !isWriteQuotaExceededToday()
      ) {
        let alreadySynced = false;
        try {
          alreadySynced = localStorage.getItem('potager_public_share_synced_uid') === currentUser.uid;
        } catch {}
        if (!alreadySynced) {
          try {
            const ref = doc(dbFirebase, 'public_shares', 'fdeleflie');
            await setDoc(ref, { uid: currentUser.uid }, { merge: true });
            try {
              localStorage.setItem('potager_public_share_synced_uid', currentUser.uid);
            } catch {}
          } catch (e: any) {
            const msg = String(e?.message || '');
            if (e?.code === 'resource-exhausted' || msg.includes('Quota') || msg.includes('quota')) {
              markWriteQuotaExceeded('public_shares');
            }
            console.warn('Could not update shared UID:', e);
          }
        }
      }
    });

    return () => unsubscribe();
  }, []);

  if (loading) {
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
          <p className="text-stone-600">Connectez-vous pour accéder à votre potager et retrouver vos données sauvegardées.</p>
          <button
            onClick={loginWithGoogle}
            className="w-full py-3 px-4 bg-emerald-600 text-white rounded-xl font-medium hover:bg-emerald-700 transition shadow-sm hover:shadow-md"
          >
            Se connecter avec Google
          </button>
        </div>
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ user, loading, login: loginWithGoogle, logout }}>
      {children}
    </AuthContext.Provider>
  );
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <App />
    </AuthProvider>
  </StrictMode>,
);
