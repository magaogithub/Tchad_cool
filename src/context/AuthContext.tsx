import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleAuthProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../lib/firebase.ts';

export type UserRole =
  | 'super_admin'
  | 'admin'
  | 'gis_analyst'
  | 'climate_expert'
  | 'project_manager'
  | 'field_agent'
  | 'observer'
  | 'institutional_partner';

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Super administrateur',
  admin: 'Administrateur',
  gis_analyst: 'Analyste SIG',
  climate_expert: 'Expert climat',
  project_manager: 'Gestionnaire de projets',
  field_agent: 'Agent de terrain',
  observer: 'Observateur',
  institutional_partner: 'Partenaire institutionnel',
};

export interface UserProfileRecord {
  uid: string;
  displayName: string;
  role: UserRole;
  organization: string;
  provinceScope: string;
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfileRecord | null;
  authReady: boolean;
  firestoreConnected: boolean;
  isAdmin: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const BOOTSTRAP_ADMIN_EMAIL = 'bournenbe-magao.genserbe.tc2026@etu-usenghor.org';

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfileRecord | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [firestoreConnected, setFirestoreConnected] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    testFirestoreConnection().then((ok) => setFirestoreConnected(ok));

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setProfile(null);
        setAuthReady(true);
        return;
      }

      const isBootstrapAdmin =
        firebaseUser.emailVerified && firebaseUser.email === BOOTSTRAP_ADMIN_EMAIL;

      try {
        const userDocRef = doc(db, 'users', firebaseUser.uid);
        const snap = await getDoc(userDocRef);

        if (snap.exists()) {
          const data = snap.data() as UserProfileRecord;
          setProfile(data);
        } else if (firebaseUser.emailVerified) {
          const initialRole: UserRole = isBootstrapAdmin ? 'super_admin' : 'gis_analyst';
          const newProfile: UserProfileRecord = {
            uid: firebaseUser.uid,
            displayName: (firebaseUser.displayName || 'Analyste TCHAD COOL').slice(0, 120),
            role: initialRole,
            organization: 'Observatoire National TCHAD COOL',
            provinceScope: 'National',
          };
          await setDoc(userDocRef, {
            ...newProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          await setDoc(doc(db, 'users', firebaseUser.uid, 'private', 'info'), {
            uid: firebaseUser.uid,
            email: firebaseUser.email || 'non-renseigne@tchadcool.td',
            updatedAt: serverTimestamp(),
          });
          setProfile(newProfile);
        }
      } catch (err) {
        try {
          handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`);
        } catch (wrapped) {
          setAuthError(wrapped instanceof Error ? wrapped.message : 'Erreur de profil Firestore');
        }
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, []);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Échec de connexion Google.');
    }
  };

  const signOutUser = async () => {
    await signOut(auth);
    setProfile(null);
  };

  const isAdmin =
    Boolean(user?.emailVerified && user?.email === BOOTSTRAP_ADMIN_EMAIL) ||
    profile?.role === 'super_admin' ||
    profile?.role === 'admin';

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        authReady,
        firestoreConnected,
        isAdmin,
        authError,
        signInWithGoogle,
        signOutUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
