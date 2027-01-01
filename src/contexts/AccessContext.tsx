import React, { createContext, useContext } from 'react';
import {
  AccessGrant,
  AccessRole,
  ALL_SHAREABLE_MENU_IDS,
  Orchard3DPreset,
  ShareableMenuId,
  isViewAllowedForAccess,
} from '../services/accessControl';

export interface AccessContextValue {
  isOwner: boolean;
  isAuthorized: boolean;
  isReadOnly: boolean;
  role: AccessRole;
  userEmail: string;
  targetOwnerUid: string | null;
  allowedMenus: ShareableMenuId[];
  initialViewOverride?: string;
  initialOrchard3DPreset?: Orchard3DPreset;
  grant: AccessGrant | null;
  isMenuAllowed: (viewId: string) => boolean;
}

const AccessContext = createContext<AccessContextValue>({
  isOwner: false,
  isAuthorized: false,
  isReadOnly: true,
  role: 'readonly',
  userEmail: '',
  targetOwnerUid: null,
  allowedMenus: ALL_SHAREABLE_MENU_IDS,
  grant: null,
  isMenuAllowed: () => false,
});

export function AccessProvider({
  value,
  children,
}: {
  value: AccessContextValue;
  children: React.ReactNode;
}) {
  return <AccessContext.Provider value={value}>{children}</AccessContext.Provider>;
}

export function useAccess() {
  return useContext(AccessContext);
}

export function canAccessView(ctx: AccessContextValue, viewId: string): boolean {
  return isViewAllowedForAccess(viewId, {
    isOwner: ctx.isOwner,
    role: ctx.role,
    allowedMenus: ctx.allowedMenus,
  });
}
