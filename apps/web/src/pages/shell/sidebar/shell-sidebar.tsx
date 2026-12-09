import { Trans, useLingui } from "@lingui/react/macro";
import type { Bot, NavLink } from "@rakazo/contracts";
import { accountDisplay } from "@rakazo/core";
import { formatBillingDate } from "@rakazo/i18n/billing";
import { Button, InputGroup, InputGroupAddon, InputGroupInput, Sidebar } from "@rakazo/ui-web";
import { Search } from "lucide-react";
import type { ReactNode, UIEvent } from "react";
import { useRef, useState } from "react";
import { PasskeyOffer } from "../../../components/account/PasskeyOffer";
import { useUsageHint } from "../../../components/billing/PlanUsage";
import { useBilling } from "../../../components/billing/SubscriptionGate";
import { CreateOrganizationDialog } from "../../../components/spaces/CreateOrganizationDialog";
import { InviteDialog } from "../../../components/spaces/InviteDialog";
import { addAccountPath } from "../../../lib/add-account";
import { useSignOut } from "../../../lib/auth/sign-out";
import { useDragEdgeScroll } from "../../../lib/drag-edge-scroll";
import type { BotsSidebarDensity } from "../../../lib/preferences/bots-sidebar-density-pref";
import { useQueryUserId } from "../../../lib/query/query";
import { switchAccount, useSignedInAccounts } from "../../../lib/signed-in-accounts";
import {
  switchOrganization,
  useLeaveHiddenSpace,
  useOrganizations,
} from "../../../lib/spaces/organizations";
import { SpaceSearchResults } from "../../space/SpaceSearch";
import { useAppRail } from "../app-rail";
import type { ChatMenuState } from "../chat/chat-context-menu";
import type { Panel } from "../right-panel-state";
import type { SettingsSection } from "../shell-overlay-url";
import type { JumpSection } from "./section-jump";
import { SectionJump } from "./section-jump";
import { SidebarFooter } from "./sidebar-footer";
import { SidebarHeader } from "./sidebar-header";
import { TeamBotsSection } from "./team-bots";
import type { SidebarSearch } from "./use-sidebar-search";

/** Focuses the search box once it renders, its text selected so typing replaces it. */
export function focusSidebarSearch() {
  requestAnimationFrame(() => {
    const input = document.querySelector<HTMLInputElement>('input[name="sidebar-search"]');
    input?.focus();
    input?.select();
  });
}

/**
 * Chromium keeps the top fade drawn when collapsing sections shrinks a scrolled list until it no
 * longer scrolls; replaying the fade's scroll-driven animations lets it settle at the top.
 */
function resetFadeWhenUnscrollable(event: UIEvent<HTMLDivElement>) {
  const list = event.currentTarget;
  if (list.scrollHeight > list.clientHeight) return;
  for (const animation of list.getAnimations()) {
    animation.cancel();
    animation.play();
  }
}

type User = { name?: string | null; email?: string; image?: string | null };

/** The bots sidebar: a drawer on phones, collapsible to icons elsewhere. */
export function ShellSidebar({
  isMobile,
  mobileOpen,
  setMobileOpen,
  density,
  collapsed,
  mini,
  setCollapsedPref,
  createMenuOpen,
  setCreateMenuOpen,
  search,
  bots,
  setPanel,
  navigate,
  setNewSpaceOpen,
  openAgentImport,
  setCreateBotOpen,
  chatMenu,
  roster,
  sections,
  archived,
  footerLogos,
  user,
  boardEnabled,
  navLinks,
  openSettings,
  openIntegrations,
  openSkills,
  openApprovals,
  openSpaceChat,
}: {
  isMobile: boolean;
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
  density: BotsSidebarDensity;
  collapsed: boolean;
  mini: boolean;
  setCollapsedPref: (collapsed: boolean) => void;
  createMenuOpen: boolean;
  setCreateMenuOpen: (open: boolean) => void;
  search: SidebarSearch;
  bots: Bot[];
  setPanel: (panel: Panel) => void;
  navigate: (path: string) => void;
  setNewSpaceOpen: (open: boolean) => void;
  openAgentImport: () => void;
  setCreateBotOpen: (open: boolean) => void;
  chatMenu: ChatMenuState;
  roster: ReactNode;
  /** The roster's titled sections, in order, for jumping between them. */
  sections: readonly JumpSection[];
  archived: ReactNode;
  footerLogos: Array<{ name: string; logo?: string | null }>;
  user: User | undefined;
  boardEnabled: boolean;
  navLinks: NavLink[];
  openSettings: (section: SettingsSection) => void;
  openIntegrations: () => void;
  openApprovals: () => void;
  openSkills: () => void;
  openSpaceChat: (spaceId: string, path: string) => void;
}) {
  const { t } = useLingui();
  const listRef = useRef<HTMLDivElement>(null);
  useDragEdgeScroll(listRef);
  const rail = useAppRail();
  const {
    query,
    setQuery,
    searchOpen,
    setSearchOpen,
    searchHits,
    searchLoading,
    searchError,
    retrySearch,
    showSpaceSearch,
    jumpToSearchHit,
  } = search;
  return (
    <>
      <button
        type="button"
        aria-label={t`Close navigation`}
        aria-hidden={mobileOpen ? undefined : true}
        inert={mobileOpen ? undefined : true}
        tabIndex={mobileOpen ? undefined : -1}
        onClick={() => setMobileOpen(false)}
        className={`absolute inset-y-0 end-0 start-[min(calc(100%-48px),316px)] z-30 bg-overlay transition-opacity duration-150 ease-out motion-reduce:transition-none md:hidden ${
          mobileOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />
      <Sidebar
        collapsible={isMobile ? "none" : "icon"}
        side={document.documentElement.dir === "rtl" ? "right" : "left"}
        data-testid="bots-sidebar"
        data-space-switch="sidebar"
        inert={isMobile && !mobileOpen ? true : undefined}
        aria-hidden={isMobile && !mobileOpen ? true : undefined}
        data-bots-sidebar-density={density}
        data-collapsed={collapsed ? "true" : "false"}
        className={
          isMobile
            ? `absolute inset-y-0 start-0 z-40 flex w-[calc(100%-48px)] max-w-[316px] shrink-0 flex-col border-e border-sidebar-border bg-sidebar transition-transform duration-200 ease-out motion-reduce:transition-none ${mobileOpen ? "translate-x-0" : "-translate-x-full rtl:translate-x-full"}`
            : // The sidebar is fixed to the window edge, so it steps aside for the rail there.
              `h-full overflow-hidden border-sidebar-border ${rail ? "data-[side=left]:left-18 data-[side=right]:right-18" : ""}`
        }
      >
        <SidebarHeader
          mini={mini}
          createMenuOpen={createMenuOpen}
          setCreateMenuOpen={setCreateMenuOpen}
          openApprovals={openApprovals}
          searchOpen={searchOpen}
          onSearch={() => {
            if (searchOpen) {
              setQuery("");
              setSearchOpen(false);
              return;
            }
            setSearchOpen(true);
            focusSidebarSearch();
          }}
          setBotsSidebarCollapsedPref={setCollapsedPref}
          bots={bots}
          setMobileSidebarOpen={setMobileOpen}
          setPanel={setPanel}
          navigate={navigate}
          setNewSpaceOpen={setNewSpaceOpen}
          openAgentImport={openAgentImport}
          setCreateBotOpen={setCreateBotOpen}
          openSpaceChat={openSpaceChat}
        />
        {mini || !(searchOpen || query) ? null : (
          <InputGroup
            data-testid="sidebar-search"
            className="mx-2.5 mb-3 w-auto rounded-xl bg-card dark:bg-input border border-border text-muted-foreground focus-within:border-ring"
          >
            <InputGroupAddon>
              <Search size={16} strokeWidth={1.8} aria-hidden="true" />
            </InputGroupAddon>
            <InputGroupInput
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key !== "Escape" ||
                  event.nativeEvent.isComposing ||
                  event.keyCode === 229
                )
                  return;
                // Handled here, so an open phone drawer stays open for this keypress.
                event.preventDefault();
                setQuery("");
                setSearchOpen(false);
              }}
              placeholder={t`Search`}
              aria-label={t`Search`}
              autoComplete="off"
              name="sidebar-search"
            />
          </InputGroup>
        )}
        <div className="relative flex min-h-0 flex-1 flex-col">
          {mini || showSpaceSearch ? null : <SectionJump listRef={listRef} sections={sections} />}
          <div
            ref={listRef}
            onScroll={resetFadeWhenUnscrollable}
            className="rk-scroll scroll-fade-y scroll-fade-12 flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-2.5 pb-2.5"
          >
            {showSpaceSearch && !mini ? (
              <SpaceSearchResults
                hits={searchHits}
                loading={searchLoading}
                error={searchError}
                onRetry={retrySearch}
                onSelect={(hit) => jumpToSearchHit(hit)}
                chatMenu={chatMenu}
              />
            ) : (
              <>
                {roster}
                {mini ? null : <TeamBotsSection />}
              </>
            )}
          </div>
        </div>
        {/* One height limit for every shelf, so open shelves never squeeze out the chat list. */}
        <div
          className={
            mini
              ? "hidden"
              : "rk-scroll flex max-h-[40vh] shrink-0 flex-col overflow-y-auto px-2.5 pb-1"
          }
        >
          {archived}
        </div>
        <div className={mini ? "hidden" : "contents"}>
          <PasskeyOffer />
        </div>
        <ShellSidebarFooter
          mini={mini}
          logos={footerLogos}
          user={user}
          boardEnabled={boardEnabled}
          navLinks={navLinks}
          closeMobileSidebar={() => setMobileOpen(false)}
          navigate={navigate}
          openSettings={openSettings}
          openIntegrations={openIntegrations}
          openSkills={openSkills}
          openSpaceChat={openSpaceChat}
        />
      </Sidebar>
    </>
  );
}

function ShellSidebarFooter({
  mini,
  logos,
  user,
  boardEnabled,
  navLinks,
  closeMobileSidebar,
  navigate,
  openSettings,
  openIntegrations,
  openSkills,
  openSpaceChat,
}: {
  mini: boolean;
  logos: Array<{ name: string; logo?: string | null }>;
  user: User | undefined;
  boardEnabled: boolean;
  navLinks: NavLink[];
  closeMobileSidebar: () => void;
  navigate: (path: string) => void;
  openSettings: (section: SettingsSection) => void;
  openIntegrations: () => void;
  openSkills: () => void;
  openSpaceChat: (spaceId: string, path: string) => void;
}) {
  const { t, i18n } = useLingui();
  const userId = useQueryUserId();
  const { organizations, activeOrganizationId } = useOrganizations();
  useLeaveHiddenSpace(openSpaceChat);
  const signedIn = useSignedInAccounts();
  const { status: billing, showPlans } = useBilling();
  const freeUntil =
    billing?.funding === "byok" &&
    billing.byokFreeUntil &&
    new Date(billing.byokFreeUntil) > new Date()
      ? billing.byokFreeUntil
      : null;
  const usage = useUsageHint();
  const [menuOpen, setMenuOpen] = useState(false);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [creatingOrganization, setCreatingOrganization] = useState(false);
  const referral = billing?.referral;
  const [logOutError, setLogOutError] = useState<string | null>(null);
  const { signingOut, logOut } = useSignOut("/sign-in", (message) => {
    // A failed sign-out reloads the page: reopen the menu so its error shows.
    setMenuOpen(true);
    setLogOutError(message);
  });
  const { label: userName, initial: initials } = accountDisplay(user ?? {}, t`You`);
  const day = freeUntil ? formatBillingDate(freeUntil, i18n.locale || "en") : "";
  return (
    <>
      {freeUntil && !mini ? (
        <div className="mx-2.5 flex items-center justify-between gap-2 ps-2.5 text-body text-muted-foreground">
          <span className="min-w-0 truncate">
            <Trans>Free plan ends {day}</Trans>
          </span>
          {billing?.canManage ? (
            <Button variant="outline" size="sm" onClick={showPlans}>
              <Trans>Upgrade</Trans>
            </Button>
          ) : null}
        </div>
      ) : null}
      <SidebarFooter
        mini={mini}
        logos={logos}
        name={userName}
        initials={initials}
        image={user?.image}
        email={user?.email}
        open={menuOpen}
        onOpenChange={(open) => {
          setMenuOpen(open);
          if (!open) setLogOutError(null);
        }}
        onIntegrations={() => {
          setMenuOpen(false);
          openIntegrations();
        }}
        onSkills={() => {
          setMenuOpen(false);
          openSkills();
        }}
        onBoard={
          boardEnabled
            ? () => {
                setMenuOpen(false);
                closeMobileSidebar();
                navigate("/app/board");
              }
            : undefined
        }
        links={navLinks}
        onLink={(link) => {
          setMenuOpen(false);
          closeMobileSidebar();
          navigate(`/app/x/${link.id}`);
        }}
        onSharedPages={() => {
          setMenuOpen(false);
          closeMobileSidebar();
          navigate("/review");
        }}
        onArtifacts={() => {
          setMenuOpen(false);
          closeMobileSidebar();
          navigate("/app/artifacts");
        }}
        onSettings={() => {
          setMenuOpen(false);
          openSettings("general");
        }}
        usage={usage}
        onUsage={() => {
          setMenuOpen(false);
          openSettings("usage");
        }}
        onInvite={
          referral
            ? () => {
                setMenuOpen(false);
                setInviteOpen(true);
              }
            : undefined
        }
        onLogOut={() => {
          setLogOutError(null);
          void logOut();
        }}
        signingOut={signingOut}
        logOutError={logOutError}
        organizations={organizations}
        activeOrganizationId={activeOrganizationId}
        onSwitchOrganization={(organization) => {
          setMenuOpen(false);
          if (organization.id !== activeOrganizationId)
            void switchOrganization(userId, organization, openSpaceChat);
        }}
        accounts={signedIn.others}
        onSwitchAccount={(account) => {
          setMenuOpen(false);
          void switchAccount(account.userId);
        }}
        onAddAccount={
          signedIn.canAdd && userId
            ? () => {
                setMenuOpen(false);
                closeMobileSidebar();
                navigate(addAccountPath(userId));
              }
            : undefined
        }
        onCreateOrganization={() => {
          setMenuOpen(false);
          setCreatingOrganization(true);
        }}
      />
      <CreateOrganizationDialog
        open={creatingOrganization}
        onOpenChange={setCreatingOrganization}
        openSpaceChat={openSpaceChat}
      />
      {referral ? (
        <InviteDialog referral={referral} open={inviteOpen} onOpenChange={setInviteOpen} />
      ) : null}
    </>
  );
}
