import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import type { AdminRole, StudentAccountStatusRecord } from '../types';
import { auth, db, firebaseConfig, isFirebaseConfigured } from './config';
import {
  logoutUser,
  refreshCurrentUser,
  resendVerificationEmail,
} from './authService';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  firebaseConfigured: boolean;
  emailVerified: boolean;
  adminRole: AdminRole;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  adminCheckLoading: boolean;
  accountStatusRecord: StudentAccountStatusRecord | null;
  logout: () => Promise<void>;
  refreshUserStatus: () => Promise<boolean>;
  sendVerification: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const BOOTSTRAP_ADMIN_EMAIL = 'yogishdanammanavar@gmail.com';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(!auth);
  const [adminRole, setAdminRole] = useState<AdminRole>('student');
  const [adminCheckLoading, setAdminCheckLoading] = useState<boolean>(false);
  const [accountStatusRecord, setAccountStatusRecord] =
    useState<StudentAccountStatusRecord | null>(null);

  const resolveRoleAndAccountStatus = useCallback(async (nextUser: User | null) => {
    if (!nextUser) {
      setAdminRole('student');
      setAccountStatusRecord(null);
      return;
    }

    setAdminCheckLoading(true);
    try {
      const tokenResult = await nextUser.getIdTokenResult();
      const claimRole = tokenResult.claims?.role;
      const hasLegacyAdminClaim = tokenResult.claims?.admin === true;
      const isBootstrappedEmail =
        nextUser.emailVerified &&
        nextUser.email?.toLowerCase() === BOOTSTRAP_ADMIN_EMAIL;

      let resolvedRole: AdminRole = 'student';
      if (isBootstrappedEmail || (nextUser.emailVerified && claimRole === 'super_admin')) {
        resolvedRole = 'super_admin';
      } else if (
        nextUser.emailVerified &&
        (claimRole === 'content_admin' || hasLegacyAdminClaim)
      ) {
        resolvedRole = 'content_admin';
      } else if (db && nextUser.emailVerified) {
        const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
        if (adminSnap.exists()) {
          const data = adminSnap.data() as { role?: AdminRole; status?: string };
          if (data.status !== 'suspended') {
            resolvedRole = data.role === 'super_admin' ? 'super_admin' : 'content_admin';
          }
        }
      }

      setAdminRole(resolvedRole);

      if (db && resolvedRole === 'student') {
        const statusSnap = await getDoc(
          doc(db, 'studentAccountStatuses', nextUser.uid)
        ).catch(() => null);
        if (statusSnap?.exists()) {
          setAccountStatusRecord(statusSnap.data() as StudentAccountStatusRecord);
        } else {
          setAccountStatusRecord(null);
        }
      } else {
        setAccountStatusRecord(null);
      }
    } catch {
      setAdminRole('student');
      setAccountStatusRecord(null);
    } finally {
      setAdminCheckLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!auth) {
      setAuthReady(true);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      await resolveRoleAndAccountStatus(nextUser);
    });

    return unsubscribe;
  }, [resolveRoleAndAccountStatus]);

  const logout = async () => {
    await logoutUser();
    setUser(null);
    setAdminRole('student');
    setAccountStatusRecord(null);
  };

  const refreshUserStatus = async (): Promise<boolean> => {
    if (!user) return false;
    const updated = await refreshCurrentUser(user);
    setUser(updated);
    await resolveRoleAndAccountStatus(updated);
    return updated.emailVerified;
  };

  const sendVerification = async () => {
    if (!user) throw new Error('Sign in first to request verification email.');
    await resendVerificationEmail(user);
  };

  const isAdmin = adminRole === 'content_admin' || adminRole === 'super_admin';
  const isSuperAdmin = adminRole === 'super_admin';

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        firebaseConfigured: isFirebaseConfigured() && Boolean(firebaseConfig.projectId),
        emailVerified: Boolean(user?.emailVerified),
        adminRole,
        isAdmin,
        isSuperAdmin,
        adminCheckLoading,
        accountStatusRecord,
        logout,
        refreshUserStatus,
        sendVerification,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
