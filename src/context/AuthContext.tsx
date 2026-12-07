import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  auth,
  createWorkspaceAuthProvider,
  googleAuthProvider,
} from '../lib/firebase.ts';

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  signingIn: boolean;
  connectingWorkspace: boolean;
  authError: string | null;
  workspaceAccessToken: string | null;
  signInWithGoogle: () => Promise<User | null>;
  connectGoogleWorkspace: () => Promise<string | null>;
  clearWorkspaceToken: () => void;
  signOutUser: () => Promise<void>;
  getIdToken: () => Promise<string>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [connectingWorkspace, setConnectingWorkspace] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  // Strictly in-memory Google Workspace OAuth token (never written to localStorage/sessionStorage)
  const [workspaceAccessToken, setWorkspaceAccessToken] = useState<string | null>(
    null
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setWorkspaceAccessToken(null);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const signInWithGoogle = useCallback(async (): Promise<User | null> => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      setUser(result.user);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        setWorkspaceAccessToken(credential.accessToken);
      }
      return result.user;
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: string }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(null);
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Sign-in popup was blocked by your browser. Please allow popups and try again.');
      } else {
        setAuthError('Unable to sign in with Google right now. Please try again.');
      }
      return null;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const connectGoogleWorkspace = useCallback(async (): Promise<string | null> => {
    setConnectingWorkspace(true);
    setAuthError(null);
    try {
      const provider = createWorkspaceAuthProvider();
      const result = await signInWithPopup(auth, provider);
      setUser(result.user);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const accessToken = credential?.accessToken ?? null;
      setWorkspaceAccessToken(accessToken);
      return accessToken;
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: string }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError(null);
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Google Workspace popup was blocked by your browser. Allow popups and try again.');
      } else {
        setAuthError('Unable to authorize Google Meet & Drive access. Please try again.');
      }
      return null;
    } finally {
      setConnectingWorkspace(false);
    }
  }, []);

  const clearWorkspaceToken = useCallback(() => {
    setWorkspaceAccessToken(null);
  }, []);

  const signOutUser = useCallback(async () => {
    setWorkspaceAccessToken(null);
    await signOut(auth);
    setUser(null);
  }, []);

  const getIdToken = useCallback(async (): Promise<string> => {
    const current = auth.currentUser;
    if (!current) {
      throw new Error('Please sign in with Google to access your workspace.');
    }
    return current.getIdToken();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signingIn,
        connectingWorkspace,
        authError,
        workspaceAccessToken,
        signInWithGoogle,
        connectGoogleWorkspace,
        clearWorkspaceToken,
        signOutUser,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
