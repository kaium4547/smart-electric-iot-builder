import React, { createContext, useCallback, useContext, useState } from 'react';
import {
  LocalDbHealth,
  connectLocalSqliteAgent,
  disconnectLocalSqliteAgent,
  getLocalAgentSession,
  getLocalDbHealth,
} from '../lib/localStore';
import { UserProfile } from '../types/iot';

export interface LocalWorkspaceUser {
  uid: string;
  email: string;
  displayName: string;
  emailVerified: boolean;
}

interface AuthContextValue {
  user: LocalWorkspaceUser;
  profile: UserProfile;
  profileSyncError: string | null;
  authReady: boolean;
  isAdmin: boolean;
  backendMode: 'browser_offline' | 'sqlite_agent';
  dbHealth: LocalDbHealth | null;
  agentUrl: string;
  agentTokenConfigured: boolean;
  connectSqliteAgent: (url: string, token: string) => Promise<LocalDbHealth>;
  disconnectSqliteAgent: () => void;
  refreshDbHealth: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  resendVerification: () => Promise<void>;
  reloadAuthUser: () => Promise<void>;
  logout: () => Promise<void>;
}

const LOCAL_OWNER_USER: LocalWorkspaceUser = {
  uid: 'local-owner',
  email: 'local@device.offline',
  displayName: 'Local Engineer',
  emailVerified: true,
};

const LOCAL_OWNER_PROFILE: UserProfile = {
  uid: 'local-owner',
  email: 'local@device.offline',
  displayName: 'Local Engineer',
  role: 'admin',
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [backendMode, setBackendMode] = useState<'browser_offline' | 'sqlite_agent'>('browser_offline');
  const [dbHealth, setDbHealth] = useState<LocalDbHealth | null>(null);
  const [profileSyncError, setProfileSyncError] = useState<string | null>(null);

  const connectSqliteAgent = useCallback(async (url: string, token: string) => {
    setProfileSyncError(null);
    const health = await connectLocalSqliteAgent(url, token);
    setDbHealth(health);
    setBackendMode('sqlite_agent');
    return health;
  }, []);

  const disconnectSqliteAgent = useCallback(() => {
    disconnectLocalSqliteAgent();
    setDbHealth(null);
    setBackendMode('browser_offline');
  }, []);

  const refreshDbHealth = useCallback(async () => {
    const health = await getLocalDbHealth();
    setDbHealth(health);
    setBackendMode(health ? 'sqlite_agent' : 'browser_offline');
  }, []);

  const session = getLocalAgentSession();

  return (
    <AuthContext.Provider
      value={{
        user: LOCAL_OWNER_USER,
        profile: LOCAL_OWNER_PROFILE,
        profileSyncError,
        authReady: true,
        isAdmin: true,
        backendMode,
        dbHealth,
        agentUrl: session.url,
        agentTokenConfigured: session.tokenConfigured,
        connectSqliteAgent,
        disconnectSqliteAgent,
        refreshDbHealth,
        refreshProfile: refreshDbHealth,
        resendVerification: async () => undefined,
        reloadAuthUser: refreshDbHealth,
        logout: async () => {
          disconnectSqliteAgent();
        },
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
