import { createContext, useContext, useEffect, useState } from 'react';
import { 
  signInWithEmailAndPassword, 
  createUserWithEmailAndPassword, 
  signOut as firebaseSignOut, 
  signInWithPopup, 
  sendPasswordResetEmail as firebaseSendPasswordResetEmail,
  onAuthStateChanged,
  updateProfile
} from 'firebase/auth';
import { 
  doc, 
  getDoc, 
  setDoc, 
  collection, 
  query, 
  where, 
  getDocs,
  onSnapshot,
  serverTimestamp
} from 'firebase/firestore';
import { db, auth, googleProvider, isFirebaseConfigured } from '../firebase/firebase';
import { 
  ROLE_DEFAULT_MODULES, 
  ERP_MODULES, 
  ERP_SUBMODULES,
  getDefaultRouteForRole, 
  ROLE_DEFAULT_PERMISSIONS, 
  checkPermission,
  deriveAssignedModules 
} from '../api/rbac.api';
import { logAuditEvent } from '../api/audit.api';

const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Verifies if an email address belongs to the master system administrator
  const isMasterAdminEmail = (emailStr = '') => {
    const e = (emailStr || '').toLowerCase().trim();
    return (
      e === 'admin@kamaniplast.com' ||
      e === 'kamaniplasterp@kamaniplast.com' ||
      e.startsWith('admin@')
    );
  };

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setLoading(false);
      return;
    }

    let unsubUserDoc = null;
    let authTimeout = null;

    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (unsubUserDoc) {
        unsubUserDoc();
        unsubUserDoc = null;
      }
      if (authTimeout) {
        clearTimeout(authTimeout);
        authTimeout = null;
      }

      if (currentUser && !currentUser.isAnonymous) {
        setUser(currentUser);

        // Fallback timer so UI never hangs indefinitely if Firestore is slow or offline
        authTimeout = setTimeout(() => {
          setLoading(false);
        }, 3000);

        // Real-time listener for user's assigned role and modules in Firestore
        if (db) {
          const userDocRef = doc(db, 'users', currentUser.uid);
          unsubUserDoc = onSnapshot(userDocRef, (snap) => {
            if (authTimeout) {
              clearTimeout(authTimeout);
              authTimeout = null;
            }
            const data = snap.exists() ? snap.data() : {};
            const userEmail = (currentUser.email || '').toLowerCase().trim();
            const isMaster = isMasterAdminEmail(userEmail);

            // ── Clean Database-Driven RBAC Role Evaluation ──
            const validRoles = ['admin', 'accountant', 'employee'];
            const role = validRoles.includes(data.role) ? data.role : (isMaster ? 'admin' : 'employee');

            const defaultRolePerms = ROLE_DEFAULT_PERMISSIONS[role] || ROLE_DEFAULT_PERMISSIONS.employee;
            const permissions = role === 'admin'
              ? ROLE_DEFAULT_PERMISSIONS.admin
              : (data.permissions && typeof data.permissions === 'object' ? data.permissions : defaultRolePerms);

            const rawAssigned = Array.isArray(data.assignedModules) && data.assignedModules.length > 0
              ? data.assignedModules
              : (ROLE_DEFAULT_MODULES[role] || ROLE_DEFAULT_MODULES.employee);

            const assignedModules = role === 'admin'
              ? ERP_MODULES.map(m => m.id)
              : deriveAssignedModules(permissions, rawAssigned);

            const profile = {
              uid: currentUser.uid,
              email: data.email || currentUser.email || '',
              username: data.username || (currentUser.email ? currentUser.email.split('@')[0] : ''),
              displayName: data.displayName || currentUser.displayName || data.username || 'Staff User',
              role: role,
              assignedModules: assignedModules,
              permissions: permissions,
              status: data.status || 'ACTIVE'
            };

            // If account has been disabled by Admin, force sign-out
            if (profile.status === 'DISABLED') {
              firebaseSignOut(auth).then(() => {
                setUser(null);
                setUserProfile(null);
                setError('Your account has been deactivated. Please contact your system administrator.');
                setLoading(false);
              });
              return;
            }

            setUserProfile(profile);
            setLoading(false);

            // If first time sign-in and document did not exist in Firestore, initialize baseline record
            if (!snap.exists()) {
              setDoc(userDocRef, {
                uid: currentUser.uid,
                email: userEmail,
                username: profile.username.toLowerCase(),
                displayName: profile.displayName,
                role: profile.role,
                assignedModules: profile.assignedModules,
                status: 'ACTIVE',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp()
              }, { merge: true }).catch(console.warn);
            }
          }, (err) => {
            console.error('Error listening to user profile doc:', err);
            if (authTimeout) {
              clearTimeout(authTimeout);
              authTimeout = null;
            }
            const userEmail = (currentUser.email || '').toLowerCase().trim();
            const isMaster = isMasterAdminEmail(userEmail);
            const role = isMaster ? 'admin' : 'employee';
            setUserProfile({
              uid: currentUser.uid,
              email: userEmail,
              username: userEmail.split('@')[0],
              displayName: currentUser.displayName || 'Staff User',
              role: role,
              assignedModules: role === 'admin' ? ERP_MODULES.map(m => m.id) : (ROLE_DEFAULT_MODULES[role] || []),
              permissions: role === 'admin' ? ROLE_DEFAULT_PERMISSIONS.admin : ROLE_DEFAULT_PERMISSIONS.employee,
              status: 'ACTIVE'
            });
            setLoading(false);
          });
        } else {
          setLoading(false);
        }
      } else {
        setUser(null);
        setUserProfile(null);
        setLoading(false);
      }
    }, (err) => {
      console.error("Auth state change error:", err);
      setError(err.message);
      setLoading(false);
    });

    return () => {
      unsubscribe();
      if (unsubUserDoc) unsubUserDoc();
      if (authTimeout) clearTimeout(authTimeout);
    };
  }, []);

  /**
   * Resolves a login input (username or email address) live from the Firestore database.
   */
  const resolveEmail = async (input) => {
    const trimmed = (input || '').trim();
    if (!trimmed) return '';

    // Direct email address
    if (trimmed.includes('@') && trimmed.includes('.')) {
      return trimmed.toLowerCase();
    }

    const cleanUsername = trimmed.replace(/^@+/, '').toLowerCase();

    // 1. Fetch live from Firestore DB `usernames/{cleanUsername}`
    if (db) {
      try {
        const uDocRef = doc(db, 'usernames', cleanUsername);
        const uSnap = await getDoc(uDocRef);
        if (uSnap.exists() && uSnap.data()?.email) {
          return uSnap.data().email.toLowerCase().trim();
        }
      } catch (err) {
        if (err.code === 'permission-denied') {
          console.error('Firestore Security Rule blocks unauthenticated read of usernames collection:', err);
          throw new Error('FIRESTORE_RULES_PERMISSION_DENIED');
        }
        console.warn('Error fetching username from Firestore usernames collection:', err);
      }

      // 2. Query live from Firestore DB `users` collection as fallback
      try {
        const q = query(collection(db, 'users'), where('username', '==', cleanUsername));
        const qSnap = await getDocs(q);
        if (!qSnap.empty) {
          const userDoc = qSnap.docs[0].data();
          if (userDoc?.email) {
            return userDoc.email.toLowerCase().trim();
          }
        }
      } catch (err) {
        console.warn('Error querying users collection in Firestore:', err);
      }
    }

    // Default company domain fallback
    return `${cleanUsername}@kamaniplast.com`;
  };

  /**
   * Unified Login Handler - supports both username and email authentication
   */
  const login = async (usernameOrEmail, password) => {
    setError(null);
    const targetEmail = await resolveEmail(usernameOrEmail);

    try {
      const res = await signInWithEmailAndPassword(auth, targetEmail, password);

      // Verify account status
      if (db && res.user?.uid) {
        try {
          const snap = await getDoc(doc(db, 'users', res.user.uid));
          if (snap.exists() && snap.data()?.status === 'DISABLED') {
            await firebaseSignOut(auth);
            throw new Error('This account has been deactivated. Please contact your system administrator.');
          }
        } catch (statusErr) {
          if (statusErr.message.includes('deactivated')) throw statusErr;
        }
      }

      // Compute authoritative user profile for landing route and security audit log
      let userRoleForAudit = isMasterAdminEmail(targetEmail) ? 'admin' : (targetEmail.includes('accountant') ? 'accountant' : 'employee');
      let userDisplayName = usernameOrEmail;
      let defaultRoute = '/dashboard';

      if (db && res.user?.uid) {
        try {
          const snap = await getDoc(doc(db, 'users', res.user.uid));
          if (snap.exists()) {
            const data = snap.data();
            const validRoles = ['admin', 'accountant', 'employee'];
            userRoleForAudit = validRoles.includes(data.role) ? data.role : userRoleForAudit;
            userDisplayName = data.displayName || data.username || userDisplayName;
            defaultRoute = getDefaultRouteForRole(userRoleForAudit, data.assignedModules || []);
          }
        } catch (_) {}
      }

      logAuditEvent({
        category: 'SECURITY',
        action: 'USER_LOGIN',
        summary: `User "${userDisplayName}" signed into system`,
        targetId: usernameOrEmail,
        user: {
          uid: res.user.uid,
          name: userDisplayName,
          email: res.user.email || targetEmail,
          role: userRoleForAudit
        }
      });

      return { user: res.user, defaultRoute };
    } catch (err) {
      setError(err.message);
      throw err;
    }
  };

  const signup = async (usernameOrEmail, password, displayName = 'Staff User') => {
    setError(null);
    const cleanInput = (usernameOrEmail || '').trim();
    const targetEmail = cleanInput.includes('@') 
      ? cleanInput.toLowerCase() 
      : `${cleanInput.toLowerCase()}@kamaniplast.com`;
    const rawUsername = cleanInput.includes('@') ? cleanInput.split('@')[0] : cleanInput;
    const resolvedName = displayName || rawUsername;

    try {
      const res = await createUserWithEmailAndPassword(auth, targetEmail, password);
      if (res.user && resolvedName) {
        await updateProfile(res.user, { displayName: resolvedName });
      }

      if (db && res.user?.uid) {
        const usernameLower = rawUsername.toLowerCase();
        // Save initial user doc
        await setDoc(doc(db, 'users', res.user.uid), {
          uid: res.user.uid,
          email: targetEmail,
          username: usernameLower,
          displayName: resolvedName,
          role: 'employee',
          assignedModules: ROLE_DEFAULT_MODULES.employee,
          status: 'ACTIVE',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        }, { merge: true });

        // Save username mapping
        await setDoc(doc(db, 'usernames', usernameLower), {
          email: targetEmail,
          uid: res.user.uid,
          updatedAt: serverTimestamp()
        }, { merge: true });
      }

      return res.user;
    } catch (err) {
      setError(err.message);
      throw err;
    }
  };

  const loginWithGoogle = async () => {
    setError(null);
    try {
      const res = await signInWithPopup(auth, googleProvider);
      return res.user;
    } catch (err) {
      setError(err.message);
      throw err;
    }
  };

  const logout = async () => {
    setError(null);
    if (auth) {
      try {
        const activeRole = userProfile?.role || (isMasterAdminEmail(user?.email) ? 'admin' : (user?.email?.includes('accountant') ? 'accountant' : 'employee'));
        const activeName = userProfile?.displayName || user?.displayName || (user?.email ? user.email.split('@')[0] : 'User');
        logAuditEvent({
          category: 'SECURITY',
          action: 'USER_LOGOUT',
          summary: `User "${activeName}" signed out of system`,
          targetId: user?.email || 'System',
          user: {
            uid: user?.uid,
            name: activeName,
            email: user?.email || userProfile?.email || '',
            role: activeRole
          }
        });
        await firebaseSignOut(auth);
        setUser(null);
        setUserProfile(null);
      } catch (err) {
        setError(err.message);
      }
    }
  };

  const resetPassword = async (email) => {
    setError(null);
    try {
      await firebaseSendPasswordResetEmail(auth, email.trim().toLowerCase());
      return true;
    } catch (err) {
      setError(err.message);
      throw err;
    }
  };

  // Authoritative RBAC Properties
  const isMaster = isMasterAdminEmail(user?.email);
  const userRole = userProfile?.role || (isMaster ? 'admin' : 'employee');
  const isAdmin = userRole === 'admin' || isMaster;
  const assignedModules = Array.isArray(userProfile?.assignedModules)
    ? userProfile.assignedModules
    : (isAdmin ? ERP_MODULES.map(m => m.id) : (ROLE_DEFAULT_MODULES[userRole] || ROLE_DEFAULT_MODULES.employee));

  // Granular Sub-Module Permissions check
  const can = (subModuleId, action = 'read') => {
    if (isAdmin) return true;
    return checkPermission(userProfile, subModuleId, action);
  };

  // Checks whether current user is permitted to access a given module route
  const hasAccess = (moduleKey) => {
    if (!moduleKey) return true;
    if (isAdmin) return true;

    // For modules with granular sub-modules, access is granted if user has read permission on at least one sub-module
    const moduleSubs = ERP_SUBMODULES.filter(s => s.moduleId === moduleKey);
    if (moduleSubs.length > 0) {
      return moduleSubs.some(s => can(s.id, 'read'));
    }

    // Top-level module without submodules (like dashboard)
    return assignedModules.includes(moduleKey);
  };

  const allowedModules = isAdmin 
    ? ERP_MODULES.map(m => m.id)
    : ERP_MODULES.filter(m => hasAccess(m.id)).map(m => m.id);

  const defaultRoute = getDefaultRouteForRole(userRole, allowedModules);

  const value = {
    user,
    currentUser: user,
    userProfile,
    userRole,
    isAdmin,
    permissions: userProfile?.permissions || (isAdmin ? ROLE_DEFAULT_PERMISSIONS.admin : (ROLE_DEFAULT_PERMISSIONS[userRole] || ROLE_DEFAULT_PERMISSIONS.employee)),
    assignedModules,
    allowedModules,
    defaultRoute,
    hasAccess,
    can,
    loading,
    error,
    isFirebaseConfigured,
    login,
    signup,
    loginWithGoogle,
    logout,
    resetPassword
  };

  return (
    <AuthContext.Provider value={value}>
      {!loading && children}
    </AuthContext.Provider>
  );
};
