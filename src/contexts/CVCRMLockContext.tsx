import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';

interface CVCRMLockContextType {
  isLocked: (field: string) => boolean;
  lockFields: (fields: string[]) => void;
  unlockField: (field: string) => void;
  clearLocks: () => void;
  hasLocks: boolean;
}

const CVCRMLockContext = createContext<CVCRMLockContextType | null>(null);

export function CVCRMLockProvider({ children }: { children: ReactNode }) {
  const [lockedFields, setLockedFields] = useState<Set<string>>(new Set());

  const isLocked = useCallback(
    (field: string) => lockedFields.has(field),
    [lockedFields],
  );

  const lockFields = useCallback((fields: string[]) => {
    setLockedFields((prev) => {
      const next = new Set(prev);
      fields.forEach((f) => next.add(f));
      return next;
    });
    console.info(`[CVCRMLock ${new Date().toISOString()}] Locked ${fields.length} fields:`, fields);
  }, []);

  const unlockField = useCallback((field: string) => {
    setLockedFields((prev) => {
      const next = new Set(prev);
      next.delete(field);
      return next;
    });
    console.warn(`[CVCRMLock ${new Date().toISOString()}] Unlocked field: ${field}`);
  }, []);

  const clearLocks = useCallback(() => {
    setLockedFields(new Set());
    console.warn(`[CVCRMLock ${new Date().toISOString()}] All locks cleared`);
  }, []);

  return (
    <CVCRMLockContext.Provider
      value={{ isLocked, lockFields, unlockField, clearLocks, hasLocks: lockedFields.size > 0 }}
    >
      {children}
    </CVCRMLockContext.Provider>
  );
}

export function useCVCRMLock(): CVCRMLockContextType {
  const ctx = useContext(CVCRMLockContext);
  if (!ctx) throw new Error('useCVCRMLock must be used within a CVCRMLockProvider');
  return ctx;
}
