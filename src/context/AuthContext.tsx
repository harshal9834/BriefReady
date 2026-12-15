import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';

export interface AuthUser {
  uid: string;
  email: string;
  displayName: string | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  signingIn: boolean;
  authError: string | null;
  signInWithCredentials: (
    email: string,
    password: string
  ) => Promise<AuthUser | null>;
  registerWithCredentials: (
    email: string,
    password: string,
    displayName?: string
  ) => Promise<AuthUser | null>;
  clearAuthError: () => void;
  signOutUser: () => Promise<void>;
  getIdToken: () => Promise<string>;
  getShortLivedToken: () => Promise<string>;
}

const TOKEN_STORAGE_KEY = 'briefready_jwt_token';

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredToken(): string | null {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveStoredToken(token: string | null): void {
  try {
    if (token) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage failures
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(() => readStoredToken());
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const initialToken = readStoredToken();
    if (!initialToken) {
      setLoading(false);
      return;
    }

    fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${initialToken}` },
    })
      .then(async (res) => {
        if (!res.ok) {
          throw new Error('Session expired');
        }
        return (await res.json()) as { user: AuthUser };
      })
      .then((data) => {
        if (!active) return;
        setToken(initialToken);
        setUser(data.user);
      })
      .catch(() => {
        if (!active) return;
        saveStoredToken(null);
        setToken(null);
        setUser(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const signInWithCredentials = useCallback(
    async (email: string, password: string): Promise<AuthUser | null> => {
      setSigningIn(true);
      setAuthError(null);
      try {
        const res = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password }),
        });
        const data = (await res.json()) as {
          token?: string;
          user?: AuthUser;
          error?: string;
        };
        if (!res.ok || !data.token || !data.user) {
          setAuthError(data.error || 'Invalid email or password.');
          return null;
        }
        saveStoredToken(data.token);
        setToken(data.token);
        setUser(data.user);
        return data.user;
      } catch {
        setAuthError('Unable to reach the server. Please try again.');
        return null;
      } finally {
        setSigningIn(false);
      }
    },
    []
  );

  const registerWithCredentials = useCallback(
    async (
      email: string,
      password: string,
      displayName?: string
    ): Promise<AuthUser | null> => {
      setSigningIn(true);
      setAuthError(null);
      try {
        const res = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, password, displayName }),
        });
        const data = (await res.json()) as {
          token?: string;
          user?: AuthUser;
          error?: string;
        };
        if (!res.ok || !data.token || !data.user) {
          setAuthError(data.error || 'Unable to create your account.');
          return null;
        }
        saveStoredToken(data.token);
        setToken(data.token);
        setUser(data.user);
        return data.user;
      } catch {
        setAuthError('Unable to reach the server. Please try again.');
        return null;
      } finally {
        setSigningIn(false);
      }
    },
    []
  );

  const clearAuthError = useCallback(() => {
    setAuthError(null);
  }, []);

  const signOutUser = useCallback(async () => {
    saveStoredToken(null);
    setToken(null);
    setUser(null);
  }, []);

  const getIdToken = useCallback(async (): Promise<string> => {
    const activeToken = token ?? readStoredToken();
    if (!activeToken) {
      throw new Error('Please sign in to access your workspace.');
    }
    return activeToken;
  }, [token]);

  const getShortLivedToken = useCallback(async (): Promise<string> => {
    const activeToken = await getIdToken();
    const res = await fetch('/api/auth/token', {
      method: 'POST',
      headers: { Authorization: `Bearer ${activeToken}` },
    });
    if (!res.ok) {
      throw new Error('Unable to generate short-lived session token.');
    }
    const data = (await res.json()) as { token?: string };
    if (!data.token) {
      throw new Error('Server did not return a session token.');
    }
    return data.token;
  }, [getIdToken]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signingIn,
        authError,
        signInWithCredentials,
        registerWithCredentials,
        clearAuthError,
        signOutUser,
        getIdToken,
        getShortLivedToken,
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
