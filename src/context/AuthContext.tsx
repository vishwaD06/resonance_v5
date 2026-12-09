import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  onIdTokenChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  User,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleAuthProvider } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import { UserAccount, UserSession } from '../types';

const BOOTSTRAP_ADMIN_EMAIL = 'vishwajeetdaspute@gmail.com';
const SESSION_TAB_KEY = 'resonance_tab_session_id';

function withTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(timeoutMessage));
    }, ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function getOrCreateTabSessionId(): string {
  const existing = window.sessionStorage.getItem(SESSION_TAB_KEY);
  if (existing && /^[a-zA-Z0-9_-]{8,64}$/.test(existing)) {
    return existing;
  }
  const generated = `sess_${crypto.randomUUID().replace(/-/g, '')}`;
  window.sessionStorage.setItem(SESSION_TAB_KEY, generated);
  return generated;
}

function getDeviceLabel(): string {
  const ua = navigator.userAgent;
  const platform = /Mac/i.test(ua)
    ? 'macOS'
    : /Windows/i.test(ua)
      ? 'Windows'
      : /iPhone|iPad/i.test(ua)
        ? 'iOS'
        : /Android/i.test(ua)
          ? 'Android'
          : 'Linux';
  const browser = /Edg/i.test(ua)
    ? 'Edge'
    : /Chrome/i.test(ua)
      ? 'Chrome'
      : /Firefox/i.test(ua)
        ? 'Firefox'
        : /Safari/i.test(ua)
          ? 'Safari'
          : 'Browser';
  return `${browser} on ${platform}`;
}

export interface AuthContextValue {
  firebaseUser: User | null;
  userAccount: UserAccount | null;
  idToken: string | null;
  emailVerified: boolean;
  isAdmin: boolean;
  loading: boolean;
  persistenceMode: 'local' | 'session';
  currentSessionId: string;
  sessions: UserSession[];
  sessionNotice: string | null;
  clearSessionNotice: () => void;
  registerWithEmail: (
    email: string,
    password: string,
    displayName: string,
    persistence: 'local' | 'session',
  ) => Promise<void>;
  loginWithEmail: (
    email: string,
    password: string,
    persistence: 'local' | 'session',
  ) => Promise<void>;
  loginWithGoogle: (persistence: 'local' | 'session') => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshVerificationStatus: () => Promise<boolean>;
  revokeSession: (sessionId: string) => Promise<void>;
  signOutAllDevices: () => Promise<void>;
  logout: () => Promise<void>;
  getFreshToken: (forceRefresh?: boolean) => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [emailVerified, setEmailVerified] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [persistenceMode, setPersistenceMode] = useState<'local' | 'session'>('local');
  const [sessions, setSessions] = useState<UserSession[]>([]);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const currentSessionId = useMemo(() => getOrCreateTabSessionId(), []);
  const currentAuthTimeRef = useRef<number>(0);
  const revokingSelfRef = useRef<boolean>(false);
  const persistenceModeRef = useRef<'local' | 'session'>('local');
  const syncInFlightRef = useRef<Promise<void> | null>(null);

  const syncUserAndSession = useCallback(
    async (user: User, authTimeSec: number, mode: 'local' | 'session') => {
      if (syncInFlightRef.current) {
        await syncInFlightRef.current;
        return;
      }

      const safeAuthTime = Number.isFinite(authTimeSec) && authTimeSec >= 0 ? Math.floor(authTimeSec) : 0;

      const run = async () => {
        const userRef = doc(db, 'users', user.uid);
        try {
          const snap = await getDoc(userRef);
          const safeName =
            (user.displayName && user.displayName.trim().slice(0, 80)) ||
            (user.email ? user.email.split('@')[0].slice(0, 80) : 'Member');

          if (!snap.exists()) {
            const isBootAdmin = user.email === BOOTSTRAP_ADMIN_EMAIL && user.emailVerified;
            await setDoc(userRef, {
              uid: user.uid,
              email: user.email || 'member@resonance.local',
              displayName: safeName,
              role: isBootAdmin ? 'admin' : 'member',
              status: 'active',
              sessionMinAuthTime: 0,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            const existingData = snap.data() as UserAccount;
            if (existingData.sessionMinAuthTime > safeAuthTime) {
              revokingSelfRef.current = true;
              setSessionNotice('Your session was signed out from another device.');
              await signOut(auth);
              return;
            }
          }

          const sessionRef = doc(db, 'users', user.uid, 'sessions', currentSessionId);
          const sessionSnap = await getDoc(sessionRef);
          if (!sessionSnap.exists()) {
            await setDoc(sessionRef, {
              sessionId: currentSessionId,
              userId: user.uid,
              deviceLabel: getDeviceLabel(),
              persistenceMode: mode,
              issuedAuthTime: safeAuthTime,
              revoked: false,
              createdAt: serverTimestamp(),
              lastActiveAt: serverTimestamp(),
            });
          } else {
            const sData = sessionSnap.data() as UserSession;
            if (sData.revoked) {
              revokingSelfRef.current = true;
              setSessionNotice('This browser session was revoked.');
              await signOut(auth);
              return;
            }
            await updateDoc(sessionRef, {
              revoked: false,
              lastActiveAt: serverTimestamp(),
            });
          }
        } catch (err) {
          handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
        }
      };

      const promise = run().finally(() => {
        if (syncInFlightRef.current === promise) {
          syncInFlightRef.current = null;
        }
      });
      syncInFlightRef.current = promise;
      await promise;
    },
    [currentSessionId],
  );

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (user) => {
      if (!user) {
        setFirebaseUser(null);
        setUserAccount(null);
        setIdToken(null);
        setEmailVerified(false);
        setSessions([]);
        currentAuthTimeRef.current = 0;
        setLoading(false);
        return;
      }

      try {
        const tokenResult = await withTimeout(
          user.getIdTokenResult(),
          10000,
          'Session token check timed out.',
        );
        const rawAuthTime = Number(tokenResult.claims.auth_time);
        const authTimeSec = Number.isFinite(rawAuthTime)
          ? Math.floor(rawAuthTime)
          : Math.floor(Date.now() / 1000);
        currentAuthTimeRef.current = authTimeSec;
        setFirebaseUser(user);
        setEmailVerified(Boolean(user.emailVerified || tokenResult.claims.email_verified));
        setIdToken(tokenResult.token);
        await syncUserAndSession(user, authTimeSec, persistenceModeRef.current);
      } catch (err) {
        console.error('Auth state synchronization error:', err);
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [syncUserAndSession]);

  // Listen to user account (for global sessionMinAuthTime revocation) and active sessions list
  useEffect(() => {
    if (!firebaseUser) return;

    const userRef = doc(db, 'users', firebaseUser.uid);
    const unsubUser = onSnapshot(
      userRef,
      async (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as UserAccount;
        setUserAccount(data);
        if (
          !revokingSelfRef.current &&
          currentAuthTimeRef.current > 0 &&
          data.sessionMinAuthTime > currentAuthTimeRef.current
        ) {
          revokingSelfRef.current = true;
          setSessionNotice('All sessions were signed out from your Security settings.');
          await signOut(auth);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${firebaseUser.uid}`),
    );

    const sessionsQuery = query(
      collection(db, 'users', firebaseUser.uid, 'sessions'),
      where('userId', '==', firebaseUser.uid),
    );
    const unsubSessions = onSnapshot(
      sessionsQuery,
      async (snapshot) => {
        const list = snapshot.docs
          .map((d) => d.data() as UserSession)
          .sort((a, b) => {
            const toMs = (t: unknown) =>
              t && typeof t === 'object' && typeof (t as { toMillis?: () => number }).toMillis === 'function'
                ? (t as { toMillis: () => number }).toMillis()
                : 0;
            return toMs(b.lastActiveAt) - toMs(a.lastActiveAt);
          });
        setSessions(list);
        const mine = list.find((s) => s.sessionId === currentSessionId);
        if (mine && mine.revoked && !revokingSelfRef.current) {
          revokingSelfRef.current = true;
          setSessionNotice('This session was revoked remotely.');
          await signOut(auth);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${firebaseUser.uid}/sessions`),
    );

    return () => {
      unsubUser();
      unsubSessions();
    };
  }, [firebaseUser, currentSessionId]);

  const applyPersistence = useCallback(async (mode: 'local' | 'session') => {
    persistenceModeRef.current = mode;
    setPersistenceMode(mode);
    try {
      await withTimeout(
        setPersistence(auth, mode === 'local' ? browserLocalPersistence : browserSessionPersistence),
        5000,
        'Persistence update timed out.',
      );
    } catch (err) {
      console.warn('Continuing with default auth persistence:', err);
    }
  }, []);

  const registerWithEmail = useCallback(
    async (
      email: string,
      password: string,
      displayName: string,
      persistence: 'local' | 'session',
    ) => {
      revokingSelfRef.current = false;
      setSessionNotice(null);
      await applyPersistence(persistence);
      const cred = await withTimeout(
        createUserWithEmailAndPassword(auth, email.trim(), password),
        15000,
        'Creating your account timed out. Please check your connection and try again.',
      );
      try {
        await withTimeout(
          updateProfile(cred.user, { displayName: displayName.trim().slice(0, 80) }),
          6000,
          'Profile display name update timed out.',
        );
      } catch (err) {
        console.warn('Display name update deferred:', err);
      }
      try {
        await withTimeout(
          sendEmailVerification(cred.user),
          8000,
          'Verification email send timed out.',
        );
      } catch (err) {
        console.warn('Initial verification email deferred (user can resend on gate):', err);
      }
      const token = await withTimeout(
        cred.user.getIdToken(true),
        8000,
        'Token refresh timed out.',
      ).catch(() => null);
      setFirebaseUser(cred.user);
      if (token) setIdToken(token);
      setEmailVerified(cred.user.emailVerified);
    },
    [applyPersistence],
  );

  const loginWithEmail = useCallback(
    async (email: string, password: string, persistence: 'local' | 'session') => {
      revokingSelfRef.current = false;
      setSessionNotice(null);
      await applyPersistence(persistence);
      const cred = await withTimeout(
        signInWithEmailAndPassword(auth, email.trim(), password),
        15000,
        'Sign-in timed out. Please check your connection and try again.',
      );
      const token = await withTimeout(
        cred.user.getIdToken(true),
        8000,
        'Token refresh timed out.',
      ).catch(() => null);
      setFirebaseUser(cred.user);
      if (token) setIdToken(token);
      setEmailVerified(cred.user.emailVerified);
    },
    [applyPersistence],
  );

  const loginWithGoogle = useCallback(
    async (persistence: 'local' | 'session') => {
      revokingSelfRef.current = false;
      setSessionNotice(null);
      await applyPersistence(persistence);
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const token = await withTimeout(
        cred.user.getIdToken(true),
        8000,
        'Token refresh timed out.',
      ).catch(() => null);
      setFirebaseUser(cred.user);
      if (token) setIdToken(token);
      setEmailVerified(cred.user.emailVerified);
    },
    [applyPersistence],
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) throw new Error('No signed-in user.');
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshVerificationStatus = useCallback(async () => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    const tokenResult = await auth.currentUser.getIdTokenResult(true);
    const verified = Boolean(auth.currentUser.emailVerified || tokenResult.claims.email_verified);
    if (verified) {
      // Allow Firestore SDK's internal AuthCredentialsProvider listener to ingest the refreshed claim
      await new Promise((resolve) => window.setTimeout(resolve, 250));
    }
    setIdToken(tokenResult.token);
    setEmailVerified(verified);
    setFirebaseUser(auth.currentUser);
    return verified;
  }, []);

  const revokeSession = useCallback(
    async (sessionId: string) => {
      if (!firebaseUser) return;
      const ref = doc(db, 'users', firebaseUser.uid, 'sessions', sessionId);
      try {
        await updateDoc(ref, {
          revoked: true,
          lastActiveAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}/sessions/${sessionId}`);
      }
    },
    [firebaseUser],
  );

  const signOutAllDevices = useCallback(async () => {
    if (!firebaseUser) return;
    revokingSelfRef.current = true;
    const minAuthFloor = Math.floor(Date.now() / 1000) + 1;
    try {
      const batch = writeBatch(db);
      const userRef = doc(db, 'users', firebaseUser.uid);
      batch.update(userRef, {
        sessionMinAuthTime: minAuthFloor,
        updatedAt: serverTimestamp(),
      });
      const snap = await getDocs(
        query(
          collection(db, 'users', firebaseUser.uid, 'sessions'),
          where('userId', '==', firebaseUser.uid),
        ),
      );
      snap.docs.forEach((d) => {
        batch.update(d.ref, {
          revoked: true,
          lastActiveAt: serverTimestamp(),
        });
      });
      await batch.commit();
      await signOut(auth);
      setSessionNotice('Signed out of all active devices.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}/sessions`);
    }
  }, [firebaseUser]);

  const logout = useCallback(async () => {
    if (firebaseUser) {
      try {
        const sessionRef = doc(db, 'users', firebaseUser.uid, 'sessions', currentSessionId);
        await updateDoc(sessionRef, {
          revoked: true,
          lastActiveAt: serverTimestamp(),
        });
      } catch {
        // Ignore session log error on explicit logout
      }
    }
    revokingSelfRef.current = true;
    await signOut(auth);
  }, [firebaseUser, currentSessionId]);

  const getFreshToken = useCallback(async (forceRefresh = false) => {
    if (!auth.currentUser) return null;
    const token = await auth.currentUser.getIdToken(forceRefresh);
    setIdToken(token);
    if (auth.currentUser.emailVerified) {
      setEmailVerified(true);
    }
    return token;
  }, []);

  const isAdmin = Boolean(
    emailVerified &&
      (firebaseUser?.email === BOOTSTRAP_ADMIN_EMAIL || userAccount?.role === 'admin'),
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseUser,
      userAccount,
      idToken,
      emailVerified,
      isAdmin,
      loading,
      persistenceMode,
      currentSessionId,
      sessions,
      sessionNotice,
      clearSessionNotice: () => setSessionNotice(null),
      registerWithEmail,
      loginWithEmail,
      loginWithGoogle,
      sendPasswordReset,
      resendVerificationEmail,
      refreshVerificationStatus,
      revokeSession,
      signOutAllDevices,
      logout,
      getFreshToken,
    }),
    [
      firebaseUser,
      userAccount,
      idToken,
      emailVerified,
      isAdmin,
      loading,
      persistenceMode,
      currentSessionId,
      sessions,
      sessionNotice,
      registerWithEmail,
      loginWithEmail,
      loginWithGoogle,
      sendPasswordReset,
      resendVerificationEmail,
      refreshVerificationStatus,
      revokeSession,
      signOutAllDevices,
      logout,
      getFreshToken,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
