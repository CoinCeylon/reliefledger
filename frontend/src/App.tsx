import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { CampaignDetailsModal } from './components/CampaignDetailsModal';
import { CreateCampaignModal } from './components/CreateCampaignModal';
import { DeleteCampaignModal } from './components/DeleteCampaignModal';
import { EditCampaignImageModal } from './components/EditCampaignImageModal';
import { BeneficiariesPage } from './pages/BeneficiariesPage';
import { SIDEBAR_NAV_ITEMS, Sidebar } from './components/Sidebar';
import { Topbar } from './components/Topbar';
import { AuthModal } from './components/AuthModal';
import { RecordDonationModal } from './components/RecordDonationModal';
import { RecordExpenseModal } from './components/RecordExpenseModal';
import { RecordDistributionModal } from './components/RecordDistributionModal';
import {
  INITIAL_ACTIVITIES,
  INITIAL_CAMPAIGNS,
  INITIAL_DISTRIBUTIONS,
  INITIAL_DONATIONS,
  INITIAL_EXPENSES,
  ORGANISATION_PROFILE,
} from './data/mockData';
import { Dashboard } from './pages/Dashboard';
import { CampaignsPage } from './pages/CampaignsPage';
import { DonationsPage } from './pages/DonationsPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { DistributionsPage } from './pages/DistributionsPage';
import { ReportsPage } from './pages/ReportsPage';
import { SettingsPage } from './pages/SettingsPage';
import { PortalNavbar } from './components/portal/PortalNavbar';
import { PortalFooter } from './components/portal/PortalFooter';
import { PortalHomePage } from './pages/portal/PortalHomePage';
import { PortalCampaignsPage } from './pages/portal/PortalCampaignsPage';
import { PortalCampaignDetailPage } from './pages/portal/PortalCampaignDetailPage';
import { parseRoute, type AppRoute } from './utils/router';
import type {
  ActivityRecord,
  Campaign,
  CampaignStatus,
  DonationRecord,
  DistributionRecord,
  ExpenseRecord,
  NavSectionId,
  NotificationItem,
  OrganisationProfile,
} from './types/disasterFund';
import {
  calculateDashboardSummary,
  filterCampaigns,
  formatActivityTime,
  formatLKR,
} from './utils/formatters';
import {
  createCampaign,
  deleteCampaign,
  fetchCampaigns,
  seedDemoCampaignsInDb,
  updateCampaign,
} from './services/campaignService';
import {
  fetchDonations,
  recordDonation,
} from './services/donationService';
import {
  fetchExpenses,
  recordExpense,
} from './services/expenseService';
import type { BeneficiaryCommitment } from './services/midnight/midnightClaimCodeService';
import {
  fetchDistributions,
  recordDistribution,
} from './services/distributionService';
import { fetchActivities } from './services/activityService';
import { isSupabaseConfigured } from './lib/supabase';
import { navigateTo } from './utils/router';
import {
  getCurrentSession,
  signOutUser,
  fetchUserOrganizations,
  createOrganization,
  UserSession,
} from './services/authService';

const DEMO_ACTIVE_SESSION_KEY = 'disasterfund_demo_active';
const DEMO_DATA_STORAGE_KEY = 'disasterfund_demo_sandbox_v1';

interface DemoSandboxSnapshot {
  campaigns: Campaign[];
  donations: DonationRecord[];
  expenses: ExpenseRecord[];
  distributions: DistributionRecord[];
  activities: ActivityRecord[];
}

function loadDemoSandboxData(): DemoSandboxSnapshot {
  try {
    const raw = localStorage.getItem(DEMO_DATA_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DemoSandboxSnapshot>;
      if (Array.isArray(parsed.campaigns)) {
        return {
          campaigns: parsed.campaigns,
          donations: Array.isArray(parsed.donations) ? parsed.donations : [],
          expenses: Array.isArray(parsed.expenses) ? parsed.expenses : [],
          distributions: Array.isArray(parsed.distributions) ? parsed.distributions : [],
          activities: Array.isArray(parsed.activities) ? parsed.activities : INITIAL_ACTIVITIES,
        };
      }
    }
  } catch {
    // Ignore malformed local storage
  }
  return {
    campaigns: INITIAL_CAMPAIGNS,
    donations: INITIAL_DONATIONS,
    expenses: INITIAL_EXPENSES,
    distributions: INITIAL_DISTRIBUTIONS,
    activities: INITIAL_ACTIVITIES,
  };
}

export default function App() {
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window !== 'undefined' ? parseRoute(window.location.pathname) : { view: 'portal-home' },
  );
  const [activeSection, setActiveSection] = useState<NavSectionId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Core domain state
  const [campaigns, setCampaigns] = useState<Campaign[]>(INITIAL_CAMPAIGNS);
  const [donations, setDonations] = useState<DonationRecord[]>(INITIAL_DONATIONS);
  const [expenses, setExpenses] = useState<ExpenseRecord[]>(INITIAL_EXPENSES);
  const [distributions, setDistributions] = useState<DistributionRecord[]>(INITIAL_DISTRIBUTIONS);
  const [activities, setActivities] = useState<ActivityRecord[]>(INITIAL_ACTIVITIES);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // Auth & Multi-tenant org state
  const [currentUser, setCurrentUser] = useState<UserSession | null>(null);
  const [currentOrgId, setCurrentOrgId] = useState<string | null>(null);
  const [orgProfile, setOrgProfile] = useState<OrganisationProfile>(ORGANISATION_PROFILE);
  const [isLiveDb, setIsLiveDb] = useState(false);
  const [isDemoMode, setIsDemoMode] = useState(!isSupabaseConfigured);
  const [authLoading, setAuthLoading] = useState(isSupabaseConfigured);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);

  // Search & Modals state
  const [searchQuery, setSearchQuery] = useState('');
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isRecordDonationOpen, setIsRecordDonationOpen] = useState(false);
  const [isRecordExpenseOpen, setIsRecordExpenseOpen] = useState(false);
  const [isRecordDistributionOpen, setIsRecordDistributionOpen] = useState(false);
  const [quickCampaignId, setQuickCampaignId] = useState<string | undefined>(undefined);
  const [fulfillCommitment, setFulfillCommitment] = useState<BeneficiaryCommitment | null>(null);
  const [commitmentsVersion, setCommitmentsVersion] = useState(0);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [campaignToDelete, setCampaignToDelete] = useState<Campaign | null>(null);
  const [campaignToEditImage, setCampaignToEditImage] = useState<Campaign | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const prevRouteViewRef = useRef<AppRoute['view']>(route.view);

  const campaignsWithUnits = useMemo(() => {
    const unitTotals = new Map<string, number>();
    for (const dist of distributions) {
      unitTotals.set(
        dist.campaignId,
        (unitTotals.get(dist.campaignId) ?? 0) + dist.quantity,
      );
    }
    return campaigns.map((c) => ({
      ...c,
      reportedUnitsDistributed: unitTotals.get(c.id) ?? c.reportedUnitsDistributed ?? 0,
    }));
  }, [campaigns, distributions]);

  const selectedCampaign = useMemo(
    () =>
      selectedCampaignId
        ? campaignsWithUnits.find((c) => c.id === selectedCampaignId) ?? null
        : null,
    [campaignsWithUnits, selectedCampaignId],
  );

  const refreshLiveWorkspace = async (orgId: string) => {
    const campRes = await fetchCampaigns(orgId);
    const campaignIds = campRes.data.map((c) => c.id);
    const [donRes, expRes, distRes, actRes] = await Promise.all([
      fetchDonations(campaignIds),
      fetchExpenses(campaignIds),
      fetchDistributions(campaignIds),
      fetchActivities(campaignIds),
    ]);
    setCampaigns(campRes.data);
    setDonations(donRes.data);
    setExpenses(expRes.data);
    setDistributions(distRes.data);
    setActivities(actRes.data);
    setIsLiveDb(!campRes.isDemoData);
  };

  // Load initial session and data
  useEffect(() => {
    let isMounted = true;

    async function initData() {
      if (!isSupabaseConfigured) {
        setCampaigns(INITIAL_CAMPAIGNS);
        setActivities(INITIAL_ACTIVITIES);
        setIsLiveDb(false);
        setAuthLoading(false);
        return;
      }

      // Check Supabase session
      const { user } = await getCurrentSession();
      if (!isMounted) return;

      if (!user) {
        // Only restore Demo Sandbox if the user explicitly opted into it in this browser session
        const demoActive =
          typeof window !== 'undefined' &&
          sessionStorage.getItem(DEMO_ACTIVE_SESSION_KEY) === '1';

        if (demoActive) {
          const snapshot = loadDemoSandboxData();
          setIsDemoMode(true);
          setCampaigns(snapshot.campaigns);
          setDonations(snapshot.donations);
          setExpenses(snapshot.expenses);
          setDistributions(snapshot.distributions);
          setActivities(snapshot.activities);
          setOrgProfile(ORGANISATION_PROFILE);
          setIsLiveDb(false);
          setAuthLoading(false);
          return;
        }

        // Logged-out visitors cannot access organisation records
        setCampaigns([]);
        setDonations([]);
        setExpenses([]);
        setDistributions([]);
        setActivities([]);
        setIsLiveDb(false);
        setAuthLoading(false);
        return;
      }

      setCurrentUser(user);
      const { organizations } = await fetchUserOrganizations();
      if (!isMounted) return;

      let activeOrg = organizations[0] || null;
      if (!activeOrg) {
        const { organization } = await createOrganization(
          user.initialOrgName || 'Hope Relief Foundation',
        );
        if (!isMounted) return;
        if (organization) {
          activeOrg = organization;
          await seedDemoCampaignsInDb(organization.id);
        }
      }

      if (activeOrg && isMounted) {
        setCurrentOrgId(activeOrg.id);
        setOrgProfile((prev) => ({
          ...prev,
          name: activeOrg!.name,
          administratorName: user.fullName || user.email.split('@')[0],
        }));
        await refreshLiveWorkspace(activeOrg.id);
      }

      if (isMounted) {
        setAuthLoading(false);
      }
    }

    initData();

    return () => {
      isMounted = false;
    };
  }, []);

  // Persist Demo Sandbox mutations across page refreshes while Demo Mode is active
  useEffect(() => {
    if (!isDemoMode || currentUser || authLoading) {
      return;
    }
    try {
      const snapshot: DemoSandboxSnapshot = {
        campaigns,
        donations,
        expenses,
        distributions,
        activities,
      };
      localStorage.setItem(DEMO_DATA_STORAGE_KEY, JSON.stringify(snapshot));
    } catch {
      // Ignore storage quota errors
    }
  }, [isDemoMode, currentUser, authLoading, campaigns, donations, expenses, distributions, activities]);

  // Listen to browser navigation changes (/portal, /portal/campaigns, /dashboard)
  // and refresh NGO live workspace whenever user returns to or focuses /dashboard
  useEffect(() => {
    const handlePopState = () => {
      const nextRoute = parseRoute(window.location.pathname);
      if (prevRouteViewRef.current !== 'dashboard' && nextRoute.view === 'dashboard') {
        setActiveSection('overview');
      }
      prevRouteViewRef.current = nextRoute.view;
      setRoute(nextRoute);
      if (nextRoute.view === 'dashboard' && currentUser && currentOrgId) {
        refreshLiveWorkspace(currentOrgId);
      }
    };
    const handleFocusRefresh = () => {
      if (
        (typeof document === 'undefined' || document.visibilityState === 'visible') &&
        route.view === 'dashboard' &&
        currentUser &&
        currentOrgId
      ) {
        refreshLiveWorkspace(currentOrgId);
      }
    };
    window.addEventListener('popstate', handlePopState);
    window.addEventListener('focus', handleFocusRefresh);
    document.addEventListener('visibilitychange', handleFocusRefresh);
    const intervalId = window.setInterval(handleFocusRefresh, 30000);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('focus', handleFocusRefresh);
      document.removeEventListener('visibilitychange', handleFocusRefresh);
      window.clearInterval(intervalId);
    };
  }, [route.view, currentUser, currentOrgId]);

  // Recalculate summary strictly from current campaigns state
  const summary = useMemo(
    () => calculateDashboardSummary(campaignsWithUnits),
    [campaignsWithUnits],
  );

  const filteredCampaigns = useMemo(
    () => filterCampaigns(campaignsWithUnits, searchQuery),
    [campaignsWithUnits, searchQuery],
  );

  const currentNavMeta =
    SIDEBAR_NAV_ITEMS.find((item) => item.id === activeSection) ??
    SIDEBAR_NAV_ITEMS[0];

  const handleSearchChange = (value: string) => {
    setSearchQuery(value);
    if (value.trim() && activeSection !== 'overview') {
      setActiveSection('overview');
    }
  };

  // Create Campaign Action
  const handleCreateCampaign = async (payload: {
    name: string;
    location: string;
    fundingTarget: number;
    description: string;
    isPublished?: boolean;
    imageUrl?: string | null;
  }) => {
    let targetOrgId = currentOrgId;

    // If user is authenticated in Supabase, ensure we have a real PostgreSQL organisation UUID
    if (currentUser) {
      if (!targetOrgId) {
        const { organizations } = await fetchUserOrganizations();
        if (organizations.length > 0) {
          targetOrgId = organizations[0].id;
          setCurrentOrgId(targetOrgId);
        } else {
          const { organization, error: orgError } = await createOrganization(
            currentUser.initialOrgName || 'Hope Relief Foundation',
          );
          if (orgError || !organization) {
            throw new Error(orgError || 'Could not resolve your Supabase organisation.');
          }
          targetOrgId = organization.id;
          setCurrentOrgId(targetOrgId);
        }
      }

      const { data: newCampaign, error } = await createCampaign(targetOrgId, payload);
      if (error || !newCampaign) {
        throw new Error(error || 'Failed to save campaign.');
      }

      await refreshLiveWorkspace(targetOrgId);
      setIsCreateModalOpen(false);
      setActiveSection('overview');
      setSearchQuery('');
      setStatusMessage(
        `Campaign "${payload.name}" saved ${
          payload.isPublished ? 'and published to the Public Portal' : 'as a Private Draft'
        }.`,
      );
      return;
    }

    // Demo Sandbox (local-only preview)
    const { data: newCampaign } = await createCampaign('org-demo-default', payload);
    const campaignToSave: Campaign = newCampaign || {
      id: `cmp-${Date.now()}`,
      name: payload.name,
      location: payload.location,
      description: payload.description,
      fundingTarget: payload.fundingTarget,
      fundsReceived: 0,
      amountSpent: 0,
      distributionProgress: 0,
      status: 'Active',
      isPublished: Boolean(payload.isPublished),
      imageUrl: payload.imageUrl ?? null,
      createdAt: 'Today',
      cardanoReferenceId: null,
      midnightPolicyId: null,
    };

    const newActivity: ActivityRecord = {
      id: `act-${Date.now()}`,
      type: 'campaign',
      title: 'Campaign created',
      description: `Relief campaign opened with a funding target of ${formatLKR(payload.fundingTarget)}.`,
      amountLkr: payload.fundingTarget,
      campaignName: payload.name,
      timestamp: formatActivityTime(),
      recordLabel: 'Demo record',
    };

    setCampaigns((prev) => [campaignToSave, ...prev]);
    setActivities((prev) => [newActivity, ...prev]);
    setIsCreateModalOpen(false);
    setActiveSection('overview');
    setSearchQuery('');
    setStatusMessage(
      `Campaign "${payload.name}" added to Demo Sandbox (temporary local preview — sign in to persist across refresh).`,
    );
  };

  // Update Campaign Action
  const handleUpdateCampaign = async (
    campaignId: string,
    updates: Partial<{
      name: string;
      location: string;
      description: string;
      fundingTarget: number;
      status: CampaignStatus;
      isPublished: boolean;
      imageUrl: string | null;
      midnightPolicyId: string | null;
    }>,
  ) => {
    setActionError(null);
    const { error } = await updateCampaign(campaignId, updates);
    if (error) {
      if (currentUser) {
        throw new Error(error);
      }
      console.warn('Database updateCampaign notice:', error);
    }

    setCampaigns((prev) =>
      prev.map((c) => (c.id === campaignId ? { ...c, ...updates } : c)),
    );

    if (isLiveDb && currentOrgId) {
      await refreshLiveWorkspace(currentOrgId);
    }

    setStatusMessage('Campaign details updated successfully.');
  };

  // Delete Campaign Action
  const handleConfirmDeleteCampaign = async (campaign: Campaign) => {
    const { error } = await deleteCampaign(campaign.id);
    if (error) {
      if (currentUser) {
        throw new Error(error);
      }
      console.warn('Database deleteCampaign notice:', error);
    }

    setCampaigns((prev) => prev.filter((c) => c.id !== campaign.id));
    setDonations((prev) => prev.filter((d) => d.campaignId !== campaign.id));
    setExpenses((prev) => prev.filter((e) => e.campaignId !== campaign.id));
    setDistributions((prev) => prev.filter((d) => d.campaignId !== campaign.id));
    if (selectedCampaignId === campaign.id) {
      setSelectedCampaignId(null);
    }

    if (isLiveDb && currentOrgId) {
      await refreshLiveWorkspace(currentOrgId);
    }

    setStatusMessage(`Campaign "${campaign.name}" was deleted.`);
  };

  const handleSeedDemoCampaigns = async () => {
    if (!currentOrgId) return;
    await seedDemoCampaignsInDb(currentOrgId);
    await refreshLiveWorkspace(currentOrgId);
    setStatusMessage('Sample relief campaigns added to workspace.');
  };

  // Record Donation Action
  const handleRecordDonation = async (payload: {
    campaignId: string;
    amount: number;
    currency: string;
    donationReference: string;
    donationType: string;
  }) => {
    const { data: donation, error } = await recordDonation(payload);
    if (error) {
      if (currentUser) {
        throw new Error(error);
      }
      console.warn('Database recordDonation notice:', error);
    }

    const targetCampaign = campaigns.find((c) => c.id === payload.campaignId);
    const campaignName = targetCampaign?.name || 'Relief Campaign';

    const donationRecord: DonationRecord = donation
      ? {
          ...donation,
          campaignName:
            donation.campaignName && donation.campaignName !== 'Relief Campaign'
              ? donation.campaignName
              : campaignName,
        }
      : {
          id: `don-${Date.now()}`,
          campaignId: payload.campaignId,
          campaignName,
          amount: payload.amount,
          currency: payload.currency,
          donationReference: payload.donationReference,
          donationType: payload.donationType,
          createdAt: 'Just now',
        };

    // Update campaign fundsReceived atomically in state
    setCampaigns((prev) =>
      prev.map((c) =>
        c.id === payload.campaignId
          ? { ...c, fundsReceived: c.fundsReceived + payload.amount }
          : c
      )
    );

    setDonations((prev) => [donationRecord, ...prev]);

    const newActivity: ActivityRecord = {
      id: `act-${Date.now()}`,
      type: 'donation',
      title: 'Donation recorded',
      description: `Donation of ${formatLKR(payload.amount)} received (${payload.donationType}).`,
      amountLkr: payload.amount,
      campaignName,
      timestamp: formatActivityTime(),
      recordLabel: isLiveDb ? 'Verified record' : 'Demo record',
    };

    setActivities((prev) => [newActivity, ...prev]);

    if (isLiveDb && currentOrgId) {
      await refreshLiveWorkspace(currentOrgId);
    }

    setStatusMessage(
      `Recorded donation of ${formatLKR(payload.amount)} for "${campaignName}". Funds received updated.`,
    );
  };

  // Record Expense Action
  const handleRecordExpense = async (payload: {
    campaignId: string;
    description: string;
    amount: number;
    category: string;
    evidenceReference?: string;
    isPublicEvidence?: boolean;
  }) => {
    const { data: expense, error } = await recordExpense(payload);
    if (error) {
      if (currentUser) {
        throw new Error(error);
      }
      console.warn('Database recordExpense notice:', error);
    }

    const targetCampaign = campaigns.find((c) => c.id === payload.campaignId);
    const campaignName = targetCampaign?.name || 'Relief Campaign';

    const expenseRecord: ExpenseRecord = expense
      ? {
          ...expense,
          campaignName:
            expense.campaignName && expense.campaignName !== 'Relief Campaign'
              ? expense.campaignName
              : campaignName,
        }
      : {
          id: `exp-${Date.now()}`,
          campaignId: payload.campaignId,
          campaignName,
          description: payload.description,
          amount: payload.amount,
          category: payload.category,
          evidenceReference: payload.evidenceReference || null,
          createdAt: 'Just now',
        };

    // Update campaign amountSpent in state
    setCampaigns((prev) =>
      prev.map((c) =>
        c.id === payload.campaignId
          ? { ...c, amountSpent: c.amountSpent + payload.amount }
          : c
      )
    );

    setExpenses((prev) => [expenseRecord, ...prev]);

    const newActivity: ActivityRecord = {
      id: `act-${Date.now()}`,
      type: 'expense',
      title: 'Expense recorded',
      description: `${payload.description} (${formatLKR(payload.amount)}).`,
      amountLkr: payload.amount,
      campaignName,
      timestamp: formatActivityTime(),
      recordLabel: isLiveDb ? 'Verified record' : 'Demo record',
    };

    setActivities((prev) => [newActivity, ...prev]);

    if (isLiveDb && currentOrgId) {
      await refreshLiveWorkspace(currentOrgId);
    }

    setStatusMessage(
      `Recorded expense of ${formatLKR(payload.amount)} for "${campaignName}". Total expenses updated.`,
    );
  };

  // Record Distribution Action
  const handleRecordDistribution = async (payload: {
    campaignId: string;
    description: string;
    quantity: number;
    distributionDate?: string;
    evidenceReference?: string;
    newDistributionProgress?: number;
    isPublicEvidence?: boolean;
    midnightProofRef?: string | null;
  }) => {
    const { data: dist, error } = await recordDistribution(payload);
    if (error) {
      if (currentUser) {
        throw new Error(error);
      }
      console.warn('Database recordDistribution notice:', error);
    }

    const targetCampaign = campaigns.find((c) => c.id === payload.campaignId);
    const campaignName = targetCampaign?.name || 'Relief Campaign';

    const distRecord: DistributionRecord = dist
      ? {
          ...dist,
          campaignName:
            dist.campaignName && dist.campaignName !== 'Relief Campaign'
              ? dist.campaignName
              : campaignName,
        }
      : {
          id: `dist-${Date.now()}`,
          campaignId: payload.campaignId,
          campaignName,
          description: payload.description,
          quantity: payload.quantity,
          distributionDate: payload.distributionDate || 'Today',
          evidenceReference: payload.evidenceReference || null,
          midnightProofRef: payload.midnightProofRef || null,
          createdAt: 'Just now',
        };

    // Update distributionProgress if provided
    if (payload.newDistributionProgress !== undefined) {
      setCampaigns((prev) =>
        prev.map((c) =>
          c.id === payload.campaignId
            ? { ...c, distributionProgress: payload.newDistributionProgress! }
            : c
        )
      );
    }

    setDistributions((prev) => [distRecord, ...prev]);

    const newActivity: ActivityRecord = {
      id: `act-${Date.now()}`,
      type: 'distribution',
      title: 'Aid distribution recorded',
      description: `${payload.quantity} packages: ${payload.description}`,
      quantityLabel: `${payload.quantity} packages`,
      campaignName,
      timestamp: formatActivityTime(),
      recordLabel: isLiveDb ? 'Verified record' : 'Demo record',
    };

    setActivities((prev) => [newActivity, ...prev]);

    if (isLiveDb && currentOrgId) {
      await refreshLiveWorkspace(currentOrgId);
    }

    setStatusMessage(
      `Logged dispatch of ${payload.quantity} relief units for "${campaignName}". Distribution progress updated.`,
    );
  };

  // Auth Handlers
  const handleAuthSuccess = async (user: UserSession, newOrgName?: string) => {
    setCurrentUser(user);
    let orgIdToLoad: string | null = null;
    let orgNameToShow = newOrgName || user.initialOrgName || 'Hope Relief Foundation';

    if (newOrgName) {
      const { organization, error: orgError } = await createOrganization(newOrgName);
      if (orgError || !organization) {
        throw new Error(orgError || 'Could not create organisation in Supabase.');
      }
      orgIdToLoad = organization.id;
      orgNameToShow = organization.name;
      await seedDemoCampaignsInDb(organization.id);
    } else {
      const { organizations, error: fetchOrgErr } = await fetchUserOrganizations();
      if (fetchOrgErr) {
        throw new Error(fetchOrgErr);
      }
      if (organizations.length > 0) {
        orgIdToLoad = organizations[0].id;
        orgNameToShow = organizations[0].name;
      } else {
        const { organization, error: orgError } = await createOrganization(orgNameToShow);
        if (orgError || !organization) {
          throw new Error(orgError || 'Could not initialize organisation in Supabase.');
        }
        orgIdToLoad = organization.id;
        orgNameToShow = organization.name;
        await seedDemoCampaignsInDb(organization.id);
      }
    }

    if (orgIdToLoad) {
      setCurrentOrgId(orgIdToLoad);
      setOrgProfile((prev) => ({
        ...prev,
        name: orgNameToShow,
        administratorName: user.fullName || user.email.split('@')[0],
      }));
      await refreshLiveWorkspace(orgIdToLoad);
    }

    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(DEMO_ACTIVE_SESSION_KEY);
    }
    setStatusMessage(`Signed in as ${user.email}.`);
    setIsDemoMode(false);
  };

  const handleEnterDemoMode = () => {
    const snapshot = loadDemoSandboxData();
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(DEMO_ACTIVE_SESSION_KEY, '1');
    }
    setIsDemoMode(true);
    setCampaigns(snapshot.campaigns);
    setDonations(snapshot.donations);
    setExpenses(snapshot.expenses);
    setDistributions(snapshot.distributions);
    setActivities(snapshot.activities);
    setOrgProfile(ORGANISATION_PROFILE);
    setIsLiveDb(false);
    setStatusMessage('Demo Sandbox active (fictional local sample data saved in your browser for this session).');
  };

  const handleSignOut = async () => {
    await signOutUser();
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem(DEMO_ACTIVE_SESSION_KEY);
    }
    setCurrentUser(null);
    setCurrentOrgId(null);
    setIsDemoMode(false);
    setOrgProfile(ORGANISATION_PROFILE);
    setCampaigns([]);
    setDonations([]);
    setExpenses([]);
    setDistributions([]);
    setActivities([]);
    setIsLiveDb(false);
    setStatusMessage(null);
  };

  const handleMarkAllNotificationsRead = () => {
    setNotifications((prev) =>
      prev.map((item) => ({ ...item, unread: false })),
    );
  };

  const pageTitle = currentNavMeta.label;
  const breadcrumbLabel =
    activeSection === 'overview'
      ? 'Organisation Dashboard'
      : `Organisation Dashboard / ${currentNavMeta.label}`;

  // Public Transparency Portal Routes (/portal, /portal/campaigns, /portal/campaigns/:id)
  if (route.view !== 'dashboard') {
    return (
      <div className="min-h-screen flex flex-col bg-[#F6F7F9] text-[#0F172A]">
        <PortalNavbar
          currentView={route.view}
          isNgoAuthenticated={Boolean(currentUser)}
        />
        <main className="flex-1">
          {route.view === 'portal-home' ? (
            <PortalHomePage />
          ) : route.view === 'portal-campaigns' ? (
            <PortalCampaignsPage />
          ) : (
            <PortalCampaignDetailPage campaignId={route.campaignId} />
          )}
        </main>
        <PortalFooter />
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-6">
        <div className="text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[#0B3B2E] border-t-transparent" />
          <p className="mt-3 text-xs font-medium text-slate-500">
            Verifying session...
          </p>
        </div>
      </div>
    );
  }

  if (isSupabaseConfigured && !currentUser && !isDemoMode) {
    return (
      <AuthModal
        variant="gate"
        isOpen={true}
        onClose={() => {}}
        onAuthSuccess={handleAuthSuccess}
        onEnterDemoMode={handleEnterDemoMode}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        organisation={orgProfile}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="lg:pl-[260px] flex min-h-screen flex-col">
        <Topbar
          pageTitle={pageTitle}
          breadcrumbLabel={breadcrumbLabel}
          searchQuery={searchQuery}
          onSearchChange={handleSearchChange}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          organisation={orgProfile}
          notifications={notifications}
          onMarkAllRead={handleMarkAllNotificationsRead}
          onNavigate={setActiveSection}
          currentUser={currentUser}
          onOpenAuthModal={() => setIsAuthModalOpen(true)}
          onSignOut={handleSignOut}
          isLiveDb={isLiveDb}
        />

        <main className="flex-1 px-4 py-7 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-[1240px]">
            {/* Accessible inline status & error notification banners */}
            {actionError && (
              <div
                role="alert"
                className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 shadow-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <AlertCircle className="h-4 w-4 shrink-0 text-red-700" aria-hidden={true} />
                  <p className="font-medium">{actionError}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setActionError(null)}
                  aria-label="Dismiss error"
                  className="rounded-lg p-1 text-red-800 hover:bg-red-100"
                >
                  <X className="h-4 w-4" aria-hidden={true} />
                </button>
              </div>
            )}

            {statusMessage && (
              <div
                role="status"
                aria-live="polite"
                className="mb-6 flex items-center justify-between gap-3 rounded-xl border border-emerald-200/90 bg-emerald-50/90 px-4 py-3 text-sm text-emerald-950 shadow-xs"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <CheckCircle2
                    className="h-4 w-4 shrink-0 text-emerald-700"
                    aria-hidden={true}
                  />
                  <p className="font-medium">{statusMessage}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setStatusMessage(null)}
                  aria-label="Dismiss notification"
                  className="rounded-lg p-1 text-emerald-800 hover:bg-emerald-100 focus-visible:outline-2 focus-visible:outline-emerald-700"
                >
                  <X className="h-4 w-4" aria-hidden={true} />
                </button>
              </div>
            )}

            {activeSection === 'overview' ? (
              <Dashboard
                campaigns={campaignsWithUnits}
                filteredCampaigns={filteredCampaigns}
                activities={activities}
                summary={summary}
                searchQuery={searchQuery}
                isLiveDb={isLiveDb}
                onSearchChange={handleSearchChange}
                onOpenCreateCampaign={() => setIsCreateModalOpen(true)}
                onSelectCampaign={(campaign) => setSelectedCampaignId(campaign.id)}
                onDeleteCampaign={setCampaignToDelete}
                onTogglePublishCampaign={(campaign) => {
                  handleUpdateCampaign(campaign.id, {
                    isPublished: !campaign.isPublished,
                  }).catch((err: unknown) => {
                    setActionError((err as Error).message || 'Could not update publish visibility.');
                  });
                }}
                onEditCampaignImage={setCampaignToEditImage}
              />
            ) : activeSection === 'campaigns' ? (
              <CampaignsPage
                campaigns={campaignsWithUnits}
                isLiveDb={isLiveDb}
                onOpenCreateCampaign={() => setIsCreateModalOpen(true)}
                onSelectCampaign={(campaign) => setSelectedCampaignId(campaign.id)}
                onUpdateCampaign={async (id, updates) => {
                  try {
                    await handleUpdateCampaign(id, updates);
                  } catch (err) {
                    setActionError((err as Error).message || 'Failed to update campaign.');
                    throw err;
                  }
                }}
                onSeedDemoCampaigns={handleSeedDemoCampaigns}
                onQuickDonation={(campaignId) => {
                  setQuickCampaignId(campaignId);
                  setIsRecordDonationOpen(true);
                }}
                onQuickExpense={(campaignId) => {
                  setQuickCampaignId(campaignId);
                  setIsRecordExpenseOpen(true);
                }}
                onQuickDistribution={(campaignId) => {
                  setQuickCampaignId(campaignId);
                  setIsRecordDistributionOpen(true);
                }}
                onDeleteCampaign={setCampaignToDelete}
                onReturnToOverview={() => setActiveSection('overview')}
              />
            ) : activeSection === 'donations' ? (
              <DonationsPage
                donations={donations}
                campaigns={campaigns}
                onOpenRecordModal={() => {
                  setQuickCampaignId(undefined);
                  setIsRecordDonationOpen(true);
                }}
                onReturnToOverview={() => setActiveSection('overview')}
              />
            ) : activeSection === 'expenses' ? (
              <ExpensesPage
                expenses={expenses}
                campaigns={campaigns}
                organizationId={currentOrgId}
                onOpenRecordModal={() => {
                  setQuickCampaignId(undefined);
                  setIsRecordExpenseOpen(true);
                }}
                onReturnToOverview={() => setActiveSection('overview')}
              />
            ) : activeSection === 'distributions' ? (
              <DistributionsPage
                distributions={distributions}
                campaigns={campaigns}
                onOpenRecordModal={() => {
                  setQuickCampaignId(undefined);
                  setIsRecordDistributionOpen(true);
                }}
                onReturnToOverview={() => setActiveSection('overview')}
              />
            ) : activeSection === 'reports' ? (
              <ReportsPage
                campaigns={campaignsWithUnits}
                isAuthenticated={Boolean(currentUser)}
                isLiveDb={isLiveDb}
                onReturnToOverview={() => setActiveSection('overview')}
                onOpenAuthModal={() => setIsAuthModalOpen(true)}
                onNavigateToSettings={() => setActiveSection('settings')}
                onAnchorVerified={() => {
                  if (currentOrgId) {
                    refreshLiveWorkspace(currentOrgId);
                  }
                }}
              />
            ) : activeSection === 'settings' ? (
              <SettingsPage
                organisation={orgProfile}
                isAuthenticated={Boolean(currentUser)}
                isLiveDb={isLiveDb}
                userEmail={currentUser?.email}
                onReturnToOverview={() => setActiveSection('overview')}
                onOpenAuthModal={() => setIsAuthModalOpen(true)}
              />
            ) : activeSection === 'beneficiaries' ? (
              <BeneficiariesPage
                campaigns={campaignsWithUnits}
                distributions={distributions}
                refreshKey={commitmentsVersion}
                onOpenRecordDistribution={(campaignId, commitment) => {
                  setQuickCampaignId(campaignId);
                  setFulfillCommitment(commitment ?? null);
                  setIsRecordDistributionOpen(true);
                }}
                onNavigateToCampaigns={() => setActiveSection('campaigns')}
                onNavigateToSettings={() => setActiveSection('settings')}
                onReturnToOverview={() => setActiveSection('overview')}
              />
            ) : (
              <BeneficiariesPage
                campaigns={campaignsWithUnits}
                distributions={distributions}
                refreshKey={commitmentsVersion}
                onOpenRecordDistribution={(campaignId, commitment) => {
                  setQuickCampaignId(campaignId);
                  setFulfillCommitment(commitment ?? null);
                  setIsRecordDistributionOpen(true);
                }}
                onNavigateToCampaigns={() => setActiveSection('campaigns')}
                onNavigateToSettings={() => setActiveSection('settings')}
                onReturnToOverview={() => setActiveSection('overview')}
              />
            )}
          </div>
        </main>

        <footer className="border-t border-slate-200/75 bg-white/80 px-4 py-3.5 text-xs text-slate-400 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1240px] flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <span>
              DisasterFund · {orgProfile.name}
            </span>
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => navigateTo('/portal')}
                className="hover:text-slate-700 transition-colors"
              >
                Public Transparency Portal
              </button>
              <span>Cardano Preprod &amp; Midnight Preview</span>
            </div>
          </div>
        </footer>
      </div>

      {/* Modals */}
      <CreateCampaignModal
        isOpen={isCreateModalOpen}
        isLiveDb={isLiveDb}
        onClose={() => setIsCreateModalOpen(false)}
        onCreateCampaign={handleCreateCampaign}
      />

      <RecordDonationModal
        isOpen={isRecordDonationOpen}
        onClose={() => {
          setIsRecordDonationOpen(false);
          setQuickCampaignId(undefined);
        }}
        campaigns={campaigns}
        defaultCampaignId={quickCampaignId}
        onRecordDonation={handleRecordDonation}
      />

      <RecordExpenseModal
        isOpen={isRecordExpenseOpen}
        onClose={() => {
          setIsRecordExpenseOpen(false);
          setQuickCampaignId(undefined);
        }}
        campaigns={campaigns}
        defaultCampaignId={quickCampaignId}
        organizationId={currentOrgId}
        onProcurementRecorded={async () => {
          if (currentOrgId) {
            await refreshLiveWorkspace(currentOrgId);
          }
        }}
        onRecordExpense={handleRecordExpense}
      />

      <RecordDistributionModal
        isOpen={isRecordDistributionOpen}
        onClose={() => {
          setIsRecordDistributionOpen(false);
          setQuickCampaignId(undefined);
          setFulfillCommitment(null);
        }}
        campaigns={campaigns}
        defaultCampaignId={quickCampaignId}
        fulfillCommitment={fulfillCommitment}
        onFulfillSuccess={async () => {
          if (currentOrgId) {
            await refreshLiveWorkspace(currentOrgId);
          }
          setCommitmentsVersion((v) => v + 1);
          setStatusMessage('Aid handoff recorded and linked to the confirmed beneficiary claim.');
        }}
        onRecordDistribution={handleRecordDistribution}
      />

      <CampaignDetailsModal
        campaign={selectedCampaign}
        onClose={() => setSelectedCampaignId(null)}
      />

      <DeleteCampaignModal
        campaign={campaignToDelete}
        onClose={() => setCampaignToDelete(null)}
        onConfirmDelete={handleConfirmDeleteCampaign}
      />

      <EditCampaignImageModal
        campaign={campaignToEditImage}
        onClose={() => setCampaignToEditImage(null)}
        onSaveImage={async (campaignId, imageUrl) => {
          await handleUpdateCampaign(campaignId, { imageUrl });
        }}
      />

      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onAuthSuccess={handleAuthSuccess}
      />
    </div>
  );
}
