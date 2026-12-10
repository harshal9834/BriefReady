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
  connectingWorkspace: boolean;
  authError: string | null;
  workspaceAccessToken: string | null;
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
  connectGoogleWorkspace: () => Promise<string | null>;
  clearWorkspaceToken: () => void;
  signOutUser: () => Promise<void>;
  getIdToken: () => Promise<string>;
  getShortLivedToken: () => Promise<string>;
}

const TOKEN_STORAGE_KEY = 'briefready_jwt_token';
const GOOGLE_WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/meetings.space.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
].join(' ');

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

async function loadGoogleIdentityScript(): Promise<void> {
  if (
    typeof window !== 'undefined' &&
    (window as unknown as { google?: { accounts?: { oauth2?: unknown } } }).google
      ?.accounts?.oauth2
  ) {
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-gis-client="true"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Failed to load Google Identity Services.')),
        { once: true }
      );
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.gisClient = 'true';
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error('Failed to load Google Identity Services.'));
    document.head.appendChild(script);
  });
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(() => readStoredToken());
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [connectingWorkspace, setConnectingWorkspace] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  // Strictly in-memory Google Workspace OAuth token (never written to localStorage/sessionStorage)
  const [workspaceAccessToken, setWorkspaceAccessToken] = useState<string | null>(
    null
  );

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
        setWorkspaceAccessToken(null);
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

  const connectGoogleWorkspace = useCallback(async (): Promise<string | null> => {
    const clientId = (
      import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined
    )?.trim();
    if (!clientId) {
      setAuthError(
        'Google Meet & Drive OAuth requires VITE_GOOGLE_CLIENT_ID in .env.local.'
      );
      return null;
    }

    setConnectingWorkspace(true);
    setAuthError(null);
    try {
      await loadGoogleIdentityScript();
      const accessToken = await new Promise<string | null>((resolve, reject) => {
        const googleObj = (
          window as unknown as {
            google?: {
              accounts?: {
                oauth2?: {
                  initTokenClient: (config: {
                    client_id: string;
                    scope: string;
                    callback: (resp: {
                      access_token?: string;
                      error?: string;
                    }) => void;
                    error_callback?: (err: { type?: string }) => void;
                  }) => { requestAccessToken: (opts?: { prompt?: string }) => void };
                };
              };
            };
          }
        ).google;

        const initTokenClient = googleObj?.accounts?.oauth2?.initTokenClient;
        if (!initTokenClient) {
          reject(new Error('Google OAuth client unavailable.'));
          return;
        }

        const tokenClient = initTokenClient({
          client_id: clientId,
          scope: GOOGLE_WORKSPACE_SCOPES,
          callback: (resp) => {
            if (resp.error || !resp.access_token) {
              reject(new Error(resp.error || 'Authorization cancelled.'));
              return;
            }
            resolve(resp.access_token);
          },
          error_callback: (err) => {
            reject(new Error(err.type || 'Google OAuth popup blocked or closed.'));
          },
        });
        tokenClient.requestAccessToken({ prompt: 'consent select_account' });
      });

      setWorkspaceAccessToken(accessToken);
      return accessToken;
    } catch {
      setAuthError('Unable to authorize Google Meet & Drive access right now.');
      return null;
    } finally {
      setConnectingWorkspace(false);
    }
  }, []);

  const clearWorkspaceToken = useCallback(() => {
    setWorkspaceAccessToken(null);
  }, []);

  const signOutUser = useCallback(async () => {
    saveStoredToken(null);
    setToken(null);
    setWorkspaceAccessToken(null);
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
        connectingWorkspace,
        authError,
        workspaceAccessToken,
        signInWithCredentials,
        registerWithCredentials,
        clearAuthError,
        connectGoogleWorkspace,
        clearWorkspaceToken,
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
