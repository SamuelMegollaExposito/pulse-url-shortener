import { useContext } from 'react';
import { AuthContext, type AuthState } from './AuthContext';

/**
 * @returns The authentication state.
 * @throws {Error} When used outside of `<AuthProvider>`.
 */
export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside <AuthProvider>');
  return context;
}
