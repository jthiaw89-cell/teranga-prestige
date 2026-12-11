"use client";
import React, { useEffect, useRef, useState } from "react";
import {
  Bell,
  Camera,
  CheckCheck,
  ChevronDown,
  ChevronsRight,
  Globe,
  LogOut,
  Menu,
  Moon,
  Settings,
  Sun,
  X,
} from "lucide-react";
import type { NotificationItem } from "../../types";
import { resolveMediaUrl } from "../../lib/mediaAssets";
import { applyRuntimeBrandingAndPrefs } from "../../lib/brandingTheme";
import { CompanyLogo, CompactImageUploader, ProfileAvatar } from "./MediaAvatar";
import { OfflineIndicator, PWAInstallButton } from "./PwaControls";

export interface SidebarNavItem {
  id: string;
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  notifs?: number;
  group?: string;
}

export interface OrganizationBrandOption {
  id: string;
  name: string;
  subtitle?: string;
  logoUrl?: string;
}

interface PlatformShellProps {
  brandTitle: string;
  brandSubtitle: string;
  brandLogoUrl?: string;
  organizations: OrganizationBrandOption[];
  selectedOrganizationId: string;
  onSelectOrganization: (orgId: string) => void;
  navItems: SidebarNavItem[];
  activeId: string;
  onSelectNav: (id: string) => void;
  pageTitle: string;
  pageSubtitle?: string;
  userName: string;
  userRole: string;
  userAvatarUrl?: string;
  onUpdateUserAvatar?: (dataUrl: string | null) => Promise<void>;
  onSignOut: () => void;
  unreadNotificationsCount?: number;
  recentNotifications?: NotificationItem[];
  onOpenNotifications?: () => void;
  onMarkAllNotificationsRead?: () => void;
  onOpenVitrine?: () => void;
  onOpenSettings?: () => void;
  accentColor?: string;
  defaultSidebarCollapsed?: boolean;
  hidePlatformWatermark?: boolean;
  legalEntityName?: string;
  supportEmail?: string;
  supportPhone?: string;
  children: React.ReactNode;
}

export const PlatformShell: React.FC<PlatformShellProps> = ({
  brandTitle,
  brandSubtitle,
  brandLogoUrl,
  organizations,
  selectedOrganizationId,
  onSelectOrganization,
  navItems,
  activeId,
  onSelectNav,
  pageTitle,
  userName,
  userRole,
  userAvatarUrl,
  onUpdateUserAvatar,
  onSignOut,
  unreadNotificationsCount = 0,
  recentNotifications = [],
  onOpenNotifications,
  onMarkAllNotificationsRead,
  onOpenVitrine,
  onOpenSettings,
  accentColor,
  defaultSidebarCollapsed = false,
  hidePlatformWatermark = false,
  legalEntityName,
  supportEmail,
  supportPhone,
  children,
}) => {
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem("tpd_theme") === "dark";
    } catch {
      return false;
    }
  });
  const [open, setOpen] = useState(!defaultSidebarCollapsed);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [orgMenuOpen, setOrgMenuOpen] = useState(false);
  const [mobileOrgMenuOpen, setMobileOrgMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    "Projets & Bailleurs": true,
    "Quotidien & Équipes": true,
    "Activités & Portails": true,
    "RH & Documents": false,
    "Administration": false,
  });
  const [avatarModalOpen, setAvatarModalOpen] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarError, setAvatarError] = useState("");

  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  useEffect(() => {
    setOpen(!defaultSidebarCollapsed);
  }, [defaultSidebarCollapsed]);

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add("dark");
      try {
        localStorage.setItem("tpd_theme", "dark");
      } catch {
        // ignore
      }
    } else {
      document.documentElement.classList.remove("dark");
      try {
        localStorage.setItem("tpd_theme", "light");
      } catch {
        // ignore
      }
    }
    applyRuntimeBrandingAndPrefs({});
  }, [isDark]);

  useEffect(() => {
    const onThemeSync = (e: Event) => {
      const detail = (e as CustomEvent<{ isDark?: boolean }>).detail;
      if (typeof detail?.isDark === "boolean") {
        setIsDark(detail.isDark);
      }
    };
    window.addEventListener("tpd-theme-sync", onThemeSync);
    return () => window.removeEventListener("tpd-theme-sync", onThemeSync);
  }, []);

  // Close mobile drawer on Escape & prevent background scroll while open
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileMenuOpen]);

  const currentOrg = organizations.find((o) => o.id === selectedOrganizationId) || organizations[0];
  const canSwitchOrganizations = organizations.length > 1;
  const activeNavItem = navItems.find((item) => item.id === activeId);
  const useGroupedNav = navItems.length > 8;

  useEffect(() => {
    const grp = navItems.find((item) => item.id === activeId)?.group;
    if (grp) {
      setOpenGroups((prev) => (prev[grp] ? prev : { ...prev, [grp]: true }));
    }
    window.scrollTo({ top: 0, behavior: "auto" });
  }, [activeId, navItems]);

  function handleSelectNavAndClose(id: string) {
    onSelectNav(id);
    setMobileMenuOpen(false);
  }

  function handleDrawerTouchStart(e: React.TouchEvent) {
    if (e.touches.length !== 1) return;
    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
  }

  function handleDrawerTouchEnd(e: React.TouchEvent) {
    if (touchStartXRef.current === null || touchStartYRef.current === null) return;
    const touch = e.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - touchStartXRef.current;
    const dy = Math.abs(touch.clientY - touchStartYRef.current);
    // Swipe left to dismiss off-canvas menu
    if (dx < -55 && dy < 80) {
      setMobileMenuOpen(false);
    }
    touchStartXRef.current = null;
    touchStartYRef.current = null;
  }

  return (
    <div className={`tp-platform-shell flex min-h-screen w-full ${isDark ? "dark" : ""}`}>
      <div className="flex flex-col lg:flex-row w-full min-w-0 bg-[var(--bjork-bg)] text-[color:var(--bjork-text)] overflow-x-clip antialiased selection:bg-[var(--bjork-accent-soft)]">
        {/* Mobile Off-Canvas Backdrop */}
        <div
          aria-hidden="true"
          onClick={() => setMobileMenuOpen(false)}
          className={`fixed inset-0 z-40 bg-black/50 backdrop-blur-xs transition-opacity duration-200 lg:hidden no-print ${
            mobileMenuOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
          }`}
        />

        {/* Mobile Off-Canvas Drawer */}
        <aside
          role="dialog"
          aria-modal={mobileMenuOpen}
          aria-label="Menu de navigation"
          onTouchStart={handleDrawerTouchStart}
          onTouchEnd={handleDrawerTouchEnd}
          className={`fixed inset-y-0 left-0 z-50 w-[85vw] max-w-[300px] border-r border-[color:var(--bjork-border)] bg-[var(--bjork-panel)] shadow-2xl flex flex-col transform transition-transform duration-300 ease-out will-change-transform lg:hidden no-print ${
            mobileMenuOpen ? "translate-x-0" : "-translate-x-full pointer-events-none"
          }`}
        >
          {/* Drawer Brand Header & Close Button */}
          <div className="flex items-center justify-between gap-2 p-3 border-b border-[color:var(--bjork-border)]">
            <button
              type="button"
              onClick={() => canSwitchOrganizations && setMobileOrgMenuOpen((v) => !v)}
              className={`flex-1 min-w-0 min-h-[44px] flex items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left transition-colors ${
                canSwitchOrganizations
                  ? "hover:bg-[var(--bjork-surface-hover)] active:scale-[0.99] touch-manipulation"
                  : "cursor-default"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Logo accentColor={accentColor} logoUrl={currentOrg?.logoUrl || brandLogoUrl} brandName={currentOrg?.name || brandTitle} />
                <div className="min-w-0">
                  <span className="font-display block text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">
                    {currentOrg?.name || brandTitle}
                  </span>
                  <span className="block text-xs text-gray-500 dark:text-gray-400 truncate">
                    {currentOrg?.subtitle || brandSubtitle}
                  </span>
                </div>
              </div>
              {canSwitchOrganizations && (
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${
                    mobileOrgMenuOpen ? "rotate-180" : ""
                  }`}
                />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Fermer le menu"
              className="min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded-xl text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-800 active:scale-95 transition-all touch-manipulation"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Inline Organization Switcher inside Off-Canvas Drawer */}
          {canSwitchOrganizations && mobileOrgMenuOpen && (
            <div className="px-3 py-2 border-b border-gray-200 dark:border-gray-800 bg-gray-50/70 dark:bg-gray-950/60 space-y-1">
              <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
                Changer d&apos;organisation
              </div>
              {organizations.map((org) => (
                <button
                  key={org.id}
                  type="button"
                  onClick={() => {
                    onSelectOrganization(org.id);
                    setMobileOrgMenuOpen(false);
                  }}
                  className={`w-full min-h-[44px] text-left px-3 py-2 rounded-xl text-xs transition-colors touch-manipulation flex items-center gap-2.5 ${
                    org.id === selectedOrganizationId
                      ? "bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 font-semibold"
                      : "text-gray-700 dark:text-gray-300 hover:bg-white dark:hover:bg-gray-800"
                  }`}
                >
                  <CompanyLogo src={org.logoUrl} name={org.name} size="xs" />
                  <div className="min-w-0">
                    <div className="truncate">{org.name}</div>
                    {org.subtitle && (
                      <div className="text-[11px] text-gray-500 dark:text-gray-400 truncate">
                        {org.subtitle}
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}

          {/* Drawer Navigation Items */}
          <div className="sidebar-thin-scrollbar flex-1 overflow-y-auto overscroll-contain px-3 py-3 space-y-1.5">
            {(() => {
              const renderMobileBtn = (item: SidebarNavItem) => {
                const Icon = item.icon;
                const isSelected = activeId === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNavAndClose(item.id)}
                    className={`group relative w-full min-h-[44px] flex items-center justify-between gap-3 px-3 py-2 rounded-[11px] text-sm border transition-all duration-200 active:scale-[0.98] touch-manipulation ${
                      isSelected
                        ? "bg-gradient-to-r from-[var(--bjork-surface)] via-[var(--bjork-surface)] to-[var(--bjork-accent-soft)] border-[color:var(--bjork-accent-muted)] font-semibold text-[color:var(--bjork-text)] shadow-[var(--bjork-shadow-soft)]"
                        : "bg-[var(--bjork-surface)]/60 border-[color:var(--bjork-border-muted)]/80 text-[color:var(--bjork-text-medium)] hover:bg-gradient-to-r hover:from-[var(--bjork-surface)] hover:to-[var(--bjork-accent-soft)]/70 hover:border-[color:var(--bjork-accent-muted)] hover:text-[color:var(--bjork-text)] hover:translate-x-0.5 hover:shadow-[var(--bjork-shadow-soft)]"
                    }`}
                  >
                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[var(--bjork-accent)]"
                      />
                    )}
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] transition-colors duration-200 ${
                          isSelected
                            ? "bg-[var(--bjork-accent-soft)] text-[color:var(--blk-accent-ink)]"
                            : "bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text-muted)] group-hover:bg-[var(--bjork-accent-soft)] group-hover:text-[color:var(--blk-accent-ink)]"
                        }`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="truncate">{item.title}</span>
                    </span>
                    {item.notifs ? (
                      <span className="px-2 py-0.5 rounded-[6px] bg-[var(--bjork-accent-soft)] text-[color:var(--blk-accent-ink)] text-xs font-mono tabular-nums shrink-0">
                        {item.notifs}
                      </span>
                    ) : null}
                  </button>
                );
              };
              if (!useGroupedNav) {
                return <>{navItems.map(renderMobileBtn)}</>;
              }
              const ungrouped = navItems.filter((i) => !i.group);
              const groupNames = Array.from(new Set(navItems.map((i) => i.group).filter(Boolean))) as string[];
              return (
                <>
                  {ungrouped.map(renderMobileBtn)}
                  {groupNames.map((gName) => {
                    const gOpen = openGroups[gName] ?? true;
                    const gItems = navItems.filter((i) => i.group === gName);
                    return (
                      <div key={gName} className="pt-2 space-y-1">
                        <button
                          type="button"
                          onClick={() => setOpenGroups((p) => ({ ...p, [gName]: !gOpen }))}
                          className="w-full flex items-center justify-between px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200"
                        >
                          <span>{gName}</span>
                          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${gOpen ? "rotate-180" : ""}`} />
                        </button>
                        {gOpen && gItems.map(renderMobileBtn)}
                      </div>
                    );
                  })}
                </>
              );
            })()}

            <div className="border-t border-gray-200 dark:border-gray-800 pt-3 mt-3 space-y-1.5">
              <div className="px-3 py-1 text-xs font-medium text-gray-500 dark:text-gray-400">
                Compte &amp; Session
              </div>
              <div className="px-3.5 py-2.5 rounded-xl bg-gray-50 dark:bg-gray-800/70 flex items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <ProfileAvatar src={userAvatarUrl} name={userName} size="sm" />
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">
                      {userName}
                    </div>
                    <div className="text-xs font-medium text-blue-600 dark:text-blue-400 truncate mt-0.5">
                      {userRole}
                    </div>
                  </div>
                </div>
                {onUpdateUserAvatar && (
                  <button
                    type="button"
                    onClick={() => {
                      setAvatarError("");
                      setAvatarModalOpen(true);
                    }}
                    title="Changer ma photo de profil"
                    className="p-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-300 hover:text-blue-600 shrink-0"
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                )}
              </div>

              {onOpenVitrine && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenVitrine();
                  }}
                  className="w-full min-h-[46px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 active:scale-[0.98] transition-all touch-manipulation"
                >
                  <Globe className="h-5 w-5 shrink-0" />
                  <span>{hidePlatformWatermark ? "Portail public" : "Site vitrine Teranex"}</span>
                </button>
              )}

              {onOpenSettings && (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    onOpenSettings();
                  }}
                  className={`w-full min-h-[46px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium active:scale-[0.98] transition-all touch-manipulation ${
                    activeId === "settings"
                      ? "bg-[var(--bjork-accent-soft)] text-[color:var(--blk-accent-ink)] font-semibold"
                      : "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800"
                  }`}
                >
                  <Settings className="h-5 w-5 shrink-0" />
                  <span>Paramètres &amp; Accès</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsDark(!isDark)}
                className="w-full min-h-[46px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 active:scale-[0.98] transition-all touch-manipulation"
              >
                {isDark ? <Sun className="h-5 w-5 shrink-0" /> : <Moon className="h-5 w-5 shrink-0" />}
                <span>{isDark ? "Mode Clair" : "Mode Sombre"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onSignOut();
                }}
                className="w-full min-h-[46px] flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 active:scale-[0.98] transition-all touch-manipulation"
              >
                <LogOut className="h-5 w-5 shrink-0" />
                <span>Changer de compte</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Desktop Collapsible Sidebar */}
        <nav
          aria-label="Navigation principale"
          className={`hidden lg:flex sticky top-0 z-20 h-screen shrink-0 border-r transition-[width] duration-[260ms] ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none no-print flex-col ${
            open ? "w-[252px]" : "w-[64px]"
          } border-[color:var(--bjork-border)] bg-[var(--bjork-panel)] p-2 shadow-[var(--bjork-shadow-panel)]`}
        >
          <TitleSection
            open={open}
            brandTitle={currentOrg?.name || brandTitle}
            brandSubtitle={currentOrg?.subtitle || brandSubtitle}
            brandLogoUrl={currentOrg?.logoUrl || brandLogoUrl}
            organizations={organizations}
            selectedOrganizationId={selectedOrganizationId}
            canSwitchOrganizations={canSwitchOrganizations}
            onSelectOrganization={(id) => {
              onSelectOrganization(id);
              setOrgMenuOpen(false);
            }}
            orgMenuOpen={orgMenuOpen}
            setOrgMenuOpen={setOrgMenuOpen}
            accentColor={accentColor}
          />

          <div className="sidebar-thin-scrollbar flex-1 overflow-y-auto min-h-0 pr-1.5 pb-3">
            <div className="space-y-1.5 mb-4">
              {(() => {
                if (!useGroupedNav) {
                  return navItems.map((item) => (
                    <Option
                      key={item.id}
                      Icon={item.icon}
                      title={item.title}
                      isSelected={activeId === item.id}
                      onClick={() => onSelectNav(item.id)}
                      open={open}
                      notifs={item.notifs}
                    />
                  ));
                }
                const ungrouped = navItems.filter((i) => !i.group);
                const groupNames = Array.from(new Set(navItems.map((i) => i.group).filter(Boolean))) as string[];
                return (
                  <>
                    {ungrouped.map((item) => (
                      <Option
                        key={item.id}
                        Icon={item.icon}
                        title={item.title}
                        isSelected={activeId === item.id}
                        onClick={() => onSelectNav(item.id)}
                        open={open}
                        notifs={item.notifs}
                      />
                    ))}
                    {groupNames.map((gName) => {
                      const gOpen = openGroups[gName] ?? true;
                      const gItems = navItems.filter((i) => i.group === gName);
                      return (
                        <div key={gName} className="pt-2 space-y-1">
                          {open && (
                            <button
                              type="button"
                              onClick={() => setOpenGroups((p) => ({ ...p, [gName]: !gOpen }))}
                              className="w-full flex items-center justify-between px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-gray-500 dark:text-gray-400 hover:text-gray-800 dark:hover:text-gray-200"
                            >
                              <span className="truncate">{gName}</span>
                              <ChevronDown className={`h-3.5 w-3.5 shrink-0 transition-transform ${gOpen ? "rotate-180" : ""}`} />
                            </button>
                          )}
                          {(gOpen || !open) &&
                            gItems.map((item) => (
                              <Option
                                key={item.id}
                                Icon={item.icon}
                                title={item.title}
                                isSelected={activeId === item.id}
                                onClick={() => onSelectNav(item.id)}
                                open={open}
                                notifs={item.notifs}
                              />
                            ))}
                        </div>
                      );
                    })}
                  </>
                );
              })()}
            </div>

            {open && (
              <div className="border-t border-[color:var(--bjork-border)] pt-3 space-y-1">
                <div className="px-2.5 py-1 font-mono text-[10.5px] uppercase tracking-[0.1em] text-[color:var(--bjork-text-soft)]">
                  Compte &amp; Session
                </div>
                <div className="px-2.5 py-2 rounded-[10px] border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] shadow-[var(--bjork-shadow-soft)] mx-1 mb-1 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <ProfileAvatar src={userAvatarUrl} name={userName} size="sm" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[color:var(--bjork-text)] truncate">
                        {userName}
                      </div>
                      <div className="text-[11px] font-medium text-[color:var(--blk-accent-ink)] truncate">
                        {userRole}
                      </div>
                    </div>
                  </div>
                  {onUpdateUserAvatar && (
                    <button
                      type="button"
                      onClick={() => {
                        setAvatarError("");
                        setAvatarModalOpen(true);
                      }}
                      title="Modifier ma photo de profil"
                      className="p-1.5 rounded-md border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-500 hover:text-blue-600 dark:text-gray-400 shrink-0"
                    >
                      <Camera className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {onOpenVitrine && (
                  <Option
                    Icon={Globe}
                    title={hidePlatformWatermark ? "Portail public" : "Site vitrine Teranex"}
                    isSelected={false}
                    onClick={onOpenVitrine}
                    open={open}
                  />
                )}
                {onOpenSettings && (
                  <Option
                    Icon={Settings}
                    title="Paramètres & Accès"
                    isSelected={activeId === "settings"}
                    onClick={onOpenSettings}
                    open={open}
                  />
                )}
                <Option
                  Icon={isDark ? Sun : Moon}
                  title={isDark ? "Mode Clair" : "Mode Sombre"}
                  isSelected={false}
                  onClick={() => setIsDark(!isDark)}
                  open={open}
                />
                <Option
                  Icon={LogOut}
                  title="Changer de compte"
                  isSelected={false}
                  onClick={onSignOut}
                  open={open}
                />
              </div>
            )}
          </div>

          <ToggleClose open={open} setOpen={setOpen} />
        </nav>

        {/* Mobile / Tablet Sticky Top App Bar (<= lg, touch targets >= 44x44px) */}
        <div className="lg:hidden sticky top-0 z-30 h-14 px-2.5 sm:px-4 bg-[var(--bjork-panel)]/95 backdrop-blur-md border-b border-[color:var(--bjork-border)] flex items-center justify-between gap-2 no-print">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Ouvrir le menu de navigation"
              aria-expanded={mobileMenuOpen}
              className="min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center rounded-xl text-[color:var(--bjork-text)] hover:bg-[var(--bjork-surface-hover)] active:scale-95 transition-all touch-manipulation"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <div className="font-bjork-display italic text-sm font-bold text-[color:var(--bjork-text)] truncate">
                {activeNavItem?.title || pageTitle}
              </div>
              <div className="text-[11px] text-[color:var(--bjork-text-muted)] truncate">
                {currentOrg?.name || brandTitle}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0 ml-auto">
            <button
              type="button"
              onClick={() => {
                if (onUpdateUserAvatar) {
                  setAvatarError("");
                  setAvatarModalOpen(true);
                }
              }}
              className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-[9px] border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] text-xs whitespace-nowrap hover:bg-[var(--bjork-surface-hover)] transition-colors"
            >
              <ProfileAvatar src={userAvatarUrl} name={userName} size="xs" />
              <span className="font-semibold text-[color:var(--bjork-text)] max-w-[140px] truncate">
                {userName}
              </span>
              <span className="text-[color:var(--bjork-text-faint)]" aria-hidden="true">·</span>
              <span className="text-[11px] font-medium text-[color:var(--blk-accent-ink)]">
                {userRole}
              </span>
            </button>

            {onOpenNotifications && (
              <button
                type="button"
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Notifications"
                className="relative min-h-[40px] min-w-[40px] flex items-center justify-center rounded-[9px] border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] text-[color:var(--bjork-text-medium)] hover:bg-[var(--bjork-surface-hover)] active:scale-95 transition-all touch-manipulation"
              >
                <Bell className="h-4 w-4 sm:h-5 sm:w-5" />
                {unreadNotificationsCount > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--bjork-accent)] text-white text-[10px] tabular-nums font-bold flex items-center justify-center">
                    {unreadNotificationsCount > 99 ? "99+" : unreadNotificationsCount}
                  </span>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsDark(!isDark)}
              aria-label="Changer le thème"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-[9px] border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] text-[color:var(--bjork-text-medium)] hover:bg-[var(--bjork-surface-hover)] active:scale-95 transition-all touch-manipulation"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Déconnexion"
              title="Se déconnecter ou changer d'utilisateur"
              className="min-h-[40px] px-2.5 sm:px-3 py-1.5 flex items-center justify-center gap-1.5 rounded-[9px] border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] text-[color:var(--bjork-text-medium)] hover:bg-[var(--blk-error-soft)] hover:text-[color:var(--blk-error)] active:scale-95 transition-all touch-manipulation text-xs font-semibold whitespace-nowrap"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Déconnexion</span>
            </button>
          </div>
        </div>

        {/* Main Content Area */}
        <main className="flex-1 min-w-0 bg-[var(--bjork-bg)] overflow-x-clip flex flex-col">
          {/* Sticky Desktop Header */}
          <header className="hidden lg:flex sticky top-0 z-30 items-center justify-between gap-4 px-6 py-3.5 bg-[var(--bjork-panel)]/95 backdrop-blur-md border-b border-[color:var(--bjork-border)] no-print">
            <div className="min-w-0 flex-1">
              <nav aria-label="Breadcrumb" className="mb-1">
                <ol className="flex items-center gap-1.5 text-[12px] text-[color:var(--bjork-text-muted)]">
                  <li className="truncate">{currentOrg?.name || brandTitle}</li>
                  <li aria-hidden="true" className="text-[color:var(--bjork-text-faint)]">/</li>
                  <li className="truncate text-[color:var(--bjork-text-strong)] font-medium">
                    {activeNavItem?.title || pageTitle}
                  </li>
                </ol>
              </nav>
              <h1 className="font-bjork-display italic text-[24px] font-bold leading-tight tracking-[-0.02em] text-[color:var(--bjork-text)] truncate">
                {pageTitle}
              </h1>
            </div>

            <div className="flex items-center gap-2 shrink-0 ml-auto pt-0.5 relative whitespace-nowrap">
              <PWAInstallButton />
              {onOpenVitrine && (
                <button
                  type="button"
                  onClick={onOpenVitrine}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-[9px] border border-[color:var(--bjork-border)] bg-[var(--bjork-accent-soft)] text-[color:var(--blk-accent-ink)] hover:opacity-90 text-xs font-semibold transition-colors"
                >
                  <Globe className="h-3.5 w-3.5" />
                  <span>Site vitrine</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  if (onUpdateUserAvatar) {
                    setAvatarError("");
                    setAvatarModalOpen(true);
                  }
                }}
                title={onUpdateUserAvatar ? "Cliquez pour modifier votre photo de profil" : undefined}
                className="flex items-center gap-2 px-2.5 py-1 rounded-[9px] border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] shadow-[var(--bjork-shadow-soft)] text-xs hover:bg-[var(--bjork-surface-hover)] transition-colors"
              >
                <ProfileAvatar src={userAvatarUrl} name={userName} size="xs" />
                <span className="font-semibold text-[color:var(--bjork-text)]">{userName}</span>
                <span className="text-[color:var(--bjork-text-faint)]" aria-hidden="true">·</span>
                <span className="text-[11px] font-medium text-[color:var(--blk-accent-ink)]">
                  {userRole}
                </span>
              </button>

              {onOpenNotifications && (
                <button
                  type="button"
                  onClick={() => setNotifOpen((v) => !v)}
                  aria-label="Notifications"
                  className="relative p-2 rounded-[9px] bg-[var(--bjork-surface)] border border-[color:var(--bjork-border)] shadow-[var(--bjork-shadow-soft)] text-[color:var(--bjork-text-medium)] hover:text-[color:var(--bjork-text)] hover:bg-[var(--bjork-surface-hover)] transition-colors"
                >
                  <Bell className="h-4 w-4" />
                  {unreadNotificationsCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--bjork-accent)] text-white text-[10px] tabular-nums font-bold flex items-center justify-center">
                      {unreadNotificationsCount > 99 ? "99+" : unreadNotificationsCount}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsDark(!isDark)}
                aria-label="Changer le thème"
                className="flex h-8 w-8 items-center justify-center rounded-[9px] border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] shadow-[var(--bjork-shadow-soft)] text-[color:var(--bjork-text-medium)] hover:bg-[var(--bjork-surface-hover)] hover:text-[color:var(--bjork-text)] transition-colors"
              >
                {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={onSignOut}
                title="Se déconnecter ou changer d'utilisateur"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-[9px] bg-[var(--bjork-surface)] border border-[color:var(--bjork-border)] shadow-[var(--bjork-shadow-soft)] text-[color:var(--bjork-text-medium)] hover:bg-[var(--blk-error-soft)] hover:text-[color:var(--blk-error)] transition-colors text-xs font-semibold"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Déconnexion</span>
              </button>
            </div>
          </header>

          <div className="flex-1 min-w-0 px-3.5 py-4 sm:px-6 sm:py-5">
            {/* Mobile Vertical Page Title Block (<= lg) */}
            <div className="lg:hidden mb-4 no-print space-y-2">
              <div className="sm:hidden flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (onUpdateUserAvatar) {
                      setAvatarError("");
                      setAvatarModalOpen(true);
                    }
                  }}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-[9px] border border-[color:var(--bjork-border)] bg-[var(--bjork-surface)] text-[11px] max-w-full"
                >
                  <ProfileAvatar src={userAvatarUrl} name={userName} size="xs" />
                  <span className="font-semibold text-[color:var(--bjork-text)] truncate">
                    {userName}
                  </span>
                  <span className="text-[color:var(--bjork-text-faint)]" aria-hidden="true">·</span>
                  <span className="text-[color:var(--blk-accent-ink)] font-medium shrink-0">
                    {userRole}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="flex items-center gap-1 px-2.5 py-1 rounded-[9px] bg-[var(--bjork-surface)] border border-[color:var(--bjork-border)] text-[color:var(--bjork-text)] text-[11px] font-semibold shrink-0"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Déconnexion</span>
                </button>
              </div>
              <div>
                <h1 className="font-bjork-display italic text-[22px] font-bold tracking-[-0.02em] text-[color:var(--bjork-text)] text-balance">
                  {pageTitle}
                </h1>
              </div>
            </div>

          {/* Responsive Session & Notifications Popover */}
          {notifOpen && onOpenNotifications && (
            <div className="fixed left-3 right-3 top-16 lg:left-auto lg:right-6 lg:top-20 lg:w-96 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-xl z-40 space-y-3 no-print">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-gray-900 dark:text-gray-100">
                    Notifications
                  </span>
                  {unreadNotificationsCount > 0 && (
                    <span className="tabular-nums text-[11px] font-bold text-rose-600 dark:text-rose-400">
                      {unreadNotificationsCount} non lue(s)
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  {onMarkAllNotificationsRead && unreadNotificationsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => onMarkAllNotificationsRead()}
                      className="px-2 py-1 rounded-lg text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 inline-flex items-center gap-1"
                    >
                      <CheckCheck className="w-3.5 h-3.5" />
                      Tout lu
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setNotifOpen(false)}
                    aria-label="Fermer"
                    className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="text-xs p-2.5 rounded-lg bg-blue-50 dark:bg-blue-900/20 text-blue-800 dark:text-blue-200 flex items-center gap-2">
                <ProfileAvatar src={userAvatarUrl} name={userName} size="xs" />
                <span className="truncate">
                  Session : <span className="font-semibold">{userName}</span> ({userRole})
                </span>
              </div>

              {recentNotifications.length === 0 ? (
                <div className="text-xs p-3 rounded-lg bg-gray-50 dark:bg-gray-800 text-gray-600 dark:text-gray-300">
                  Aucune alerte récente.
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                  {recentNotifications.slice(0, 4).map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        setNotifOpen(false);
                        if (n.targetSection) {
                          onSelectNav(n.targetSection);
                        } else if (onOpenNotifications) {
                          onOpenNotifications();
                        }
                      }}
                      className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
                        n.read
                          ? "border-gray-100 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-950/40"
                          : "border-blue-200 dark:border-blue-900/60 bg-blue-50/40 dark:bg-blue-950/20"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-gray-900 dark:text-gray-100 truncate">
                          {n.title}
                        </span>
                        {!n.read && (
                          <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />
                        )}
                      </div>
                      <p className="text-[11px] text-gray-600 dark:text-gray-400 line-clamp-2 mt-0.5">
                        {n.message}
                      </p>
                    </button>
                  ))}
                </div>
              )}

              {onOpenNotifications && (
                <button
                  type="button"
                  onClick={() => {
                    setNotifOpen(false);
                    onOpenNotifications();
                  }}
                  className="w-full min-h-[38px] rounded-lg bg-gray-900 dark:bg-gray-100 text-white dark:text-gray-900 text-xs font-semibold hover:opacity-90 transition"
                >
                  Ouvrir le Centre de notifications
                </button>
              )}
            </div>
          )}

          <div className="mb-4 no-print">
            <OfflineIndicator />
          </div>

          {children}

          {(supportEmail || supportPhone || legalEntityName || !hidePlatformWatermark) && (
            <footer className="mt-8 pt-4 border-t border-[color:var(--bjork-border)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[color:var(--bjork-text-muted)] no-print">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="font-semibold text-[color:var(--bjork-text-medium)] truncate">
                  {legalEntityName?.trim() || currentOrg?.name || brandTitle}
                </span>
                {supportEmail && (
                  <>
                    <span aria-hidden="true">·</span>
                    <a
                      href={`mailto:${supportEmail}`}
                      className="hover:underline text-[color:var(--blk-accent-ink)]"
                    >
                      {supportEmail}
                    </a>
                  </>
                )}
                {supportPhone && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{supportPhone}</span>
                  </>
                )}
              </div>
              {!hidePlatformWatermark && (
                <span className="text-[11px] text-[color:var(--bjork-text-soft)]">
                  Propulsé par Teranex
                </span>
              )}
            </footer>
          )}

          {avatarModalOpen && onUpdateUserAvatar && (
            <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 no-print">
              <div className="bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-bold text-gray-900 dark:text-gray-100">
                      Ma photo de profil
                    </h3>
                    <p className="text-xs text-gray-500 dark:text-gray-400">
                      {userName} · {userRole}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAvatarModalOpen(false)}
                    className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 dark:hover:text-gray-200"
                    aria-label="Fermer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {avatarError && (
                  <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-xs text-rose-700 dark:text-rose-300">
                    {avatarError}
                  </div>
                )}

                <div className="space-y-2">
                  <CompactImageUploader
                    variant="avatar"
                    label="Photo affichée sur toute la plateforme"
                    currentUrl={userAvatarUrl}
                    name={userName}
                    uploading={avatarBusy}
                    onUpload={async (dataUrl) => {
                      setAvatarError("");
                      setAvatarBusy(true);
                      try {
                        await onUpdateUserAvatar(dataUrl);
                      } catch (err) {
                        setAvatarError(
                          err instanceof Error ? err.message : "Impossible de mettre à jour la photo.",
                        );
                      } finally {
                        setAvatarBusy(false);
                      }
                    }}
                    onRemove={async () => {
                      setAvatarError("");
                      setAvatarBusy(true);
                      try {
                        await onUpdateUserAvatar(null);
                      } catch (err) {
                        setAvatarError(
                          err instanceof Error ? err.message : "Impossible de retirer la photo.",
                        );
                      } finally {
                        setAvatarBusy(false);
                      }
                    }}
                    onError={(msg) => setAvatarError(msg)}
                  />
                  <p className="text-[11px] text-gray-500 dark:text-gray-400">
                    PNG, JPG ou WebP ≤ 5 Mo · Synchronisée immédiatement sur votre compte et vos modules
                  </p>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => setAvatarModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-gray-900 dark:bg-blue-600 text-white text-xs font-semibold hover:opacity-90"
                  >
                    Fermer
                  </button>
                </div>
              </div>
            </div>
          )}
          </div>
        </main>
      </div>
    </div>
  );
};

interface OptionProps {
  Icon: React.ComponentType<{ className?: string }>;
  title: string;
  isSelected: boolean;
  onClick: () => void;
  open: boolean;
  notifs?: number;
}

const Option: React.FC<OptionProps> = ({ Icon, title, isSelected, onClick, open, notifs }) => {
  return (
    <button
      type="button"
      onClick={onClick}
      title={!open ? title : undefined}
      className={`group relative flex h-9.5 w-full items-center rounded-[10px] border text-[13px] transition-all duration-200 ${
        open ? "px-2 gap-2.5" : "justify-center px-0"
      } ${
        isSelected
          ? "bg-gradient-to-r from-[var(--bjork-surface)] via-[var(--bjork-surface)] to-[var(--bjork-accent-soft)] border-[color:var(--bjork-accent-muted)] font-semibold text-[color:var(--bjork-text)] shadow-[var(--bjork-shadow-soft)]"
          : "bg-[var(--bjork-surface)]/55 border-[color:var(--bjork-border-muted)]/80 text-[color:var(--bjork-text-medium)] hover:bg-gradient-to-r hover:from-[var(--bjork-surface)] hover:to-[var(--bjork-accent-soft)]/70 hover:border-[color:var(--bjork-accent-muted)] hover:text-[color:var(--bjork-text)] hover:translate-x-0.5 hover:shadow-[var(--bjork-shadow-soft)]"
      }`}
    >
      {isSelected && (
        <span
          aria-hidden="true"
          className="absolute -left-2 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[var(--bjork-accent)]"
        />
      )}
      <span
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-[7px] transition-colors duration-200 ${
          isSelected
            ? "bg-[var(--bjork-accent-soft)] text-[color:var(--blk-accent-ink)]"
            : "bg-[var(--bjork-field-inset)] text-[color:var(--bjork-text-muted)] group-hover:bg-[var(--bjork-accent-soft)] group-hover:text-[color:var(--blk-accent-ink)]"
        }`}
      >
        <Icon className="h-[15px] w-[15px]" />
      </span>

      {open && (
        <span className="min-w-0 flex-1 text-left truncate">
          {title}
        </span>
      )}

      {notifs && open ? (
        <span className="rounded-[6px] px-1.5 py-px font-mono text-[11px] tabular-nums bg-[var(--bjork-accent-soft)] text-[color:var(--blk-accent-ink)] shrink-0">
          {notifs}
        </span>
      ) : null}

      {notifs && !open ? (
        <span
          aria-hidden="true"
          className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-[var(--bjork-accent)]"
        />
      ) : null}
    </button>
  );
};

interface TitleSectionProps {
  open: boolean;
  brandTitle: string;
  brandSubtitle: string;
  brandLogoUrl?: string;
  organizations: OrganizationBrandOption[];
  selectedOrganizationId: string;
  canSwitchOrganizations: boolean;
  onSelectOrganization: (orgId: string) => void;
  orgMenuOpen: boolean;
  setOrgMenuOpen: React.Dispatch<React.SetStateAction<boolean>>;
  accentColor?: string;
}

const TitleSection: React.FC<TitleSectionProps> = ({
  open,
  brandTitle,
  brandSubtitle,
  brandLogoUrl,
  organizations,
  selectedOrganizationId,
  canSwitchOrganizations,
  onSelectOrganization,
  orgMenuOpen,
  setOrgMenuOpen,
  accentColor,
}) => {
  return (
    <div className="relative shrink-0 z-20 mb-3 border-b border-[color:var(--bjork-border)] pb-3">
      <button
        type="button"
        onClick={() => open && canSwitchOrganizations && setOrgMenuOpen((v) => !v)}
        className={`w-full flex items-center justify-between rounded-[10px] p-1.5 text-left transition-colors ${
          canSwitchOrganizations ? "cursor-pointer hover:bg-[var(--bjork-surface-hover)]" : "cursor-default"
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <Logo accentColor={accentColor} logoUrl={brandLogoUrl} brandName={brandTitle} />
          {open && (
            <div className="min-w-0">
              <span className="block text-[13.5px] font-semibold leading-tight text-[color:var(--bjork-text)] truncate">
                {brandTitle}
              </span>
              <span className="block text-[11.5px] leading-tight text-[color:var(--bjork-text-muted)] truncate">
                {brandSubtitle}
              </span>
            </div>
          )}
        </div>
        {open && canSwitchOrganizations && (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[color:var(--bjork-text-soft)]" />
        )}
      </button>

      {open && canSwitchOrganizations && orgMenuOpen && (
        <div className="absolute left-0 right-0 top-16 z-50 rounded-[12px] border border-[color:var(--bjork-border)] bg-[var(--bjork-menu)] p-1.5 shadow-[var(--bjork-shadow-menu)] space-y-1">
          {organizations.map((org) => (
            <button
              key={org.id}
              type="button"
              onClick={() => onSelectOrganization(org.id)}
              className={`w-full text-left px-2.5 py-2 rounded-md text-xs transition-colors flex items-center gap-2 ${
                org.id === selectedOrganizationId
                  ? "bg-blue-50 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300 font-semibold"
                  : "text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
              }`}
            >
              <CompanyLogo src={org.logoUrl} name={org.name} size="xs" />
              <div className="min-w-0">
                <div className="truncate">{org.name}</div>
                {org.subtitle && (
                  <div className="text-[10px] text-gray-400 dark:text-gray-500 truncate">{org.subtitle}</div>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const Logo: React.FC<{ accentColor?: string; logoUrl?: string; brandName?: string }> = ({
  accentColor,
  logoUrl,
  brandName,
}) => {
  const resolved = resolveMediaUrl(logoUrl);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolved]);

  if (resolved && !imgFailed) {
    return (
      <div className="size-10 shrink-0 rounded-lg bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-700 p-1 flex items-center justify-center shadow-sm overflow-hidden">
        <img
          src={resolved}
          alt={brandName || "Logo"}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-contain rounded"
        />
      </div>
    );
  }

  return (
    <div
      className="grid size-10 shrink-0 place-content-center rounded-lg shadow-sm"
      style={{ backgroundColor: accentColor || "#2563eb" }}
    >
      <svg
        width="20"
        height="auto"
        viewBox="0 0 50 39"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="fill-white"
      >
        <path d="M16.4992 2H37.5808L22.0816 24.9729H1L16.4992 2Z" />
        <path d="M17.4224 27.102L11.4192 36H33.5008L49 13.0271H32.7024L23.2064 27.102H17.4224Z" />
      </svg>
    </div>
  );
};

interface ToggleCloseProps {
  open: boolean;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

const ToggleClose: React.FC<ToggleCloseProps> = ({ open, setOpen }) => {
  return (
    <button
      type="button"
      onClick={() => setOpen(!open)}
      className="w-full border-t border-[color:var(--bjork-border)] transition-colors hover:bg-[var(--bjork-surface-hover)] rounded-b-md"
    >
      <div className="flex items-center p-2">
        <div className="grid size-9 place-content-center">
          <ChevronsRight
            className={`h-4 w-4 transition-transform duration-300 text-[color:var(--bjork-text-muted)] ${
              open ? "rotate-180" : ""
            }`}
          />
        </div>
        {open && (
          <span className="text-[13px] font-medium text-[color:var(--bjork-text-medium)] transition-opacity duration-200">
            Réduire
          </span>
        )}
      </div>
    </button>
  );
};

export default PlatformShell;
