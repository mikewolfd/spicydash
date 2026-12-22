import { createContext, ReactNode, useContext } from 'react';
import type {
  CivicDestination,
  EntityArchetypeId,
} from '../types/navigation';

export interface CivicNavigationActions {
  navigateToDestination: (destination: CivicDestination) => void;
  openArchetype: (archetype: EntityArchetypeId, key: string, displayName?: string) => void;
  openDashboard: (insightId: string) => void;
  openTopicId: (topicId: string) => void;
  openSearch: (query: string) => void;
  /** Scrolls to a section; `filterRole` also filters the connections list on a record page. */
  jumpToSection: (sectionId: string, filterRole?: string) => void;
}

const CivicNavigationContext = createContext<CivicNavigationActions | null>(
  null
);

export function CivicNavigationProvider({
  actions,
  children,
}: {
  actions: CivicNavigationActions;
  children: ReactNode;
}) {
  return (
    <CivicNavigationContext.Provider value={actions}>
      {children}
    </CivicNavigationContext.Provider>
  );
}

export function useCivicNavigation(): CivicNavigationActions | null {
  return useContext(CivicNavigationContext);
}
