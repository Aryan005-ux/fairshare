import { createContext } from 'react';

/** Holds { user, isLoading, login, register, logout, setUser }. Provided by <AuthProvider>. */
export const AuthContext = createContext(null);
