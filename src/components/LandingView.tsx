import { FormEvent, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Check,
  Lock,
  Mail,
  MapPin,
  MessageSquare,
  Plane,
  ShieldCheck,
  Star,
  TrainFront,
  X,
} from 'lucide-react';
import { GENERATED_ASSETS } from '../types/models';
import { Avatar } from './Avatar';

interface LandingViewProps {
  onSignIn: () => Promise<void>;
  onEmailSignIn: (
    email: string,
    password: string,
    mode: 'signin' | 'signup',
    fullName?: string,
  ) => Promise<boolean>;
  onResetPassword: (email: string) => Promise<boolean>;
  onClearAuthError?: () => void;
  signingIn: boolean;
  authError: string | null;
  authNotice?: string | null;
  isSignedIn?: boolean;
  onEnterWorkspace?: () => void;
}

interface CorridorDeparture {
  id: string;
  corridorKey: 'nyc-yyz' | 'lon-par' | 'chi-yul';
  corridorLabel: string;
  mode: 'flight' | 'train';
  avatar: string;
  verified: boolean;
  rating: string;
  deliveries: string;
  schedule: string;
  spaceKg: number;
  ratePerKg: number;
  pickupArea: string;
}

const DEPARTURES: CorridorDeparture[] = [
  {
    id: 'corridor-1',
    corridorKey: 'nyc-yyz',
    corridorLabel: 'New York → Toronto',
    mode: 'flight',
    avatar: GENERATED_ASSETS.avatarJohn,
    verified: true,
    rating: '4.95',
    deliveries: '31 deliveries',
    schedule: 'Dec 3, 09:30 AM, Flight JFK → YYZ',
    spaceKg: 12,
    ratePerKg: 11,
    pickupArea: 'Midtown Manhattan / JFK Terminal 4',
  },
  {
    id: 'corridor-2',
    corridorKey: 'nyc-yyz',
    corridorLabel: 'New York → Toronto',
    mode: 'flight',
    avatar: GENERATED_ASSETS.avatarPriya,
    verified: true,
    rating: '4.88',
    deliveries: '20 deliveries',
    schedule: 'Dec 5, 02:15 PM, Flight EWR → YYZ',
    spaceKg: 8,
    ratePerKg: 13,
    pickupArea: 'Brooklyn Heights / Newark Terminal C',
  },
  {
    id: 'corridor-3',
    corridorKey: 'nyc-yyz',
    corridorLabel: 'New York → Toronto',
    mode: 'train',
    avatar: GENERATED_ASSETS.avatarMarcus,
    verified: false,
    rating: '4.80',
    deliveries: '10 deliveries',
    schedule: 'Dec 7, 07:15 AM, Amtrak Maple Leaf',
    spaceKg: 18,
    ratePerKg: 9,
    pickupArea: 'Moynihan Train Hall, Penn Station',
  },
  {
    id: 'corridor-4',
    corridorKey: 'lon-par',
    corridorLabel: 'London → Paris',
    mode: 'train',
    avatar: GENERATED_ASSETS.avatarSarah,
    verified: true,
    rating: '4.97',
    deliveries: '42 deliveries',
    schedule: 'Dec 4, 10:24 AM, Eurostar St Pancras → Gare du Nord',
    spaceKg: 10,
    ratePerKg: 10,
    pickupArea: 'King’s Cross / St Pancras Concourse',
  },
  {
    id: 'corridor-5',
    corridorKey: 'chi-yul',
    corridorLabel: 'Chicago → Montreal',
    mode: 'flight',
    avatar: GENERATED_ASSETS.avatarJohn,
    verified: true,
    rating: '4.92',
    deliveries: '19 deliveries',
    schedule: 'Dec 6, 01:40 PM, Flight ORD → YUL',
    spaceKg: 14,
    ratePerKg: 12,
    pickupArea: 'West Loop / O’Hare Terminal 1',
  },
];

interface CorridorPreset {
  id: string;
  label: string;
  originCode: string;
  destCode: string;
  originCity: string;
  destCity: string;
  flightRate: number;
  railRate: number;
  flightHours: string;
  railHours: string;
  courierBaselinePerKg: number;
}

const CORRIDOR_PRESETS: CorridorPreset[] = [
  {
    id: 'nyc-yyz',
    label: 'New York to Toronto',
    originCode: 'JFK',
    destCode: 'YYZ',
    originCity: 'New York',
    destCity: 'Toronto',
    flightRate: 11,
    railRate: 9,
    flightHours: '4.5 hrs door-to-door',
    railHours: '11.5 hrs station-to-station',
    courierBaselinePerKg: 26,
  },
  {
    id: 'lon-par',
    label: 'London to Paris',
    originCode: 'LHR',
    destCode: 'CDG',
    originCity: 'London',
    destCity: 'Paris',
    flightRate: 12,
    railRate: 10,
    flightHours: '4.0 hrs door-to-door',
    railHours: '3.5 hrs station-to-station',
    courierBaselinePerKg: 29,
  },
  {
    id: 'chi-yul',
    label: 'Chicago to Montreal',
    originCode: 'ORD',
    destCode: 'YUL',
    originCity: 'Chicago',
    destCity: 'Montreal',
    flightRate: 12,
    railRate: 9,
    flightHours: '5.0 hrs door-to-door',
    railHours: '14.0 hrs station-to-station',
    courierBaselinePerKg: 28,
  },
  {
    id: 'sfo-yvr',
    label: 'San Francisco to Vancouver',
    originCode: 'SFO',
    destCode: 'YVR',
    originCity: 'San Francisco',
    destCity: 'Vancouver',
    flightRate: 13,
    railRate: 10,
    flightHours: '5.5 hrs door-to-door',
    railHours: '16.0 hrs station-to-station',
    courierBaselinePerKg: 31,
  },
];

interface JourneyStage {
  id: 'escrow' | 'transit' | 'release';
  title: string;
  description: string;
  statusLabel: string;
  escrowState: string;
  checkpointTime: string;
  checkpointLocation: string;
  chatAuthor: string;
  chatText: string;
  completedCount: number;
}

const JOURNEY_STAGES: JourneyStage[] = [
  {
    id: 'escrow',
    title: 'Lock funds in escrow before handoff',
    description:
      'Senders fund the delivery total into CarryWay Escrow upfront. Your money stays protected in reserve and never moves to the traveler until receipt is confirmed.',
    statusLabel: 'Escrow funded',
    escrowState: '$66.00 held securely in escrow',
    checkpointTime: 'Dec 3, 08:10 AM',
    checkpointLocation: 'Midtown Manhattan curbside handoff',
    chatAuthor: 'John M. (Verified traveler)',
    chatText: 'Parcel sealed and weighed at 6 kg. Heading to JFK Terminal 4 now.',
    completedCount: 1,
  },
  {
    id: 'transit',
    title: 'Follow every terminal checkpoint live',
    description:
      'Track each milestone from pickup and terminal check-in to landing and arrival in the destination city, paired with clear arrival estimates.',
    statusLabel: 'In transit',
    escrowState: '$66.00 locked during transit',
    checkpointTime: 'Dec 3, 11:45 AM',
    checkpointLocation: 'Cleared arrival at Toronto Pearson YYZ',
    chatAuthor: 'John M. (Verified traveler)',
    chatText: 'Landed on schedule at YYZ. Taking the UP Express toward Union Station.',
    completedCount: 2,
  },
  {
    id: 'release',
    title: 'Release payout when the parcel arrives',
    description:
      'Once the recipient confirms safe drop-off, CarryWay releases 92% of the fee directly to the traveler and closes the delivery ledger.',
    statusLabel: 'Receipt confirmed',
    escrowState: '$60.72 released to traveler payout',
    checkpointTime: 'Dec 3, 12:40 PM',
    checkpointLocation: 'Union Station Toronto drop-off complete',
    chatAuthor: 'Sarah J. (Sender)',
    chatText: 'My sister just confirmed she has the box intact. Thank you for the fast handoff.',
    completedCount: 3,
  },
];

const CHECKPOINT_LABELS = [
  'Escrow funded and parcel collected',
  'Terminal check-in and flight arrival',
  'Recipient confirmed safe drop-off',
];

export function LandingView({
  onSignIn,
  onEmailSignIn,
  onResetPassword,
  onClearAuthError,
  signingIn,
  authError,
  authNotice = null,
  isSignedIn = false,
  onEnterWorkspace,
}: LandingViewProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [headerScrolled, setHeaderScrolled] = useState(false);

  // Corridor explorer filters (non-button controls)
  const [modeFilter, setModeFilter] = useState<'all' | 'flight' | 'train'>('all');
  const [corridorFilter, setCorridorFilter] = useState<string>('all');

  // Interactive Escrow & Payout calculator
  const [calcCorridorId, setCalcCorridorId] = useState<string>('nyc-yyz');
  const [calcMode, setCalcMode] = useState<'flight' | 'train'>('flight');
  const [calcWeightKg, setCalcWeightKg] = useState<number>(6);

  // Interactive journey walkthrough stage
  const [activeStageId, setActiveStageId] = useState<'escrow' | 'transit' | 'release'>('escrow');

  // Auth modal state
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authMode, setAuthMode] = useState<'signin' | 'signup' | 'reset'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    const onScroll = () => {
      setHeaderScrolled(window.scrollY > 36);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const filteredDepartures = useMemo(() => {
    return DEPARTURES.filter((item) => {
      if (modeFilter !== 'all' && item.mode !== modeFilter) return false;
      if (corridorFilter !== 'all' && item.corridorKey !== corridorFilter) return false;
      return true;
    });
  }, [modeFilter, corridorFilter]);

  const activePreset = useMemo(() => {
    return CORRIDOR_PRESETS.find((c) => c.id === calcCorridorId) ?? CORRIDOR_PRESETS[0];
  }, [calcCorridorId]);

  const calcBreakdown = useMemo(() => {
    const rate = calcMode === 'flight' ? activePreset.flightRate : activePreset.railRate;
    const total = calcWeightKg * rate;
    const travelerPayout = total * 0.92;
    const platformFee = total - travelerPayout;
    const traditionalEstimate = calcWeightKg * activePreset.courierBaselinePerKg;
    const savings = Math.max(0, traditionalEstimate - total);
    const transitWindow = calcMode === 'flight' ? activePreset.flightHours : activePreset.railHours;
    return {
      rate,
      total,
      travelerPayout,
      platformFee,
      savings,
      transitWindow,
    };
  }, [activePreset, calcMode, calcWeightKg]);

  const activeStage = useMemo(() => {
    return JOURNEY_STAGES.find((s) => s.id === activeStageId) ?? JOURNEY_STAGES[0];
  }, [activeStageId]);

  const openAuthModal = (mode: 'signin' | 'signup' | 'reset') => {
    onClearAuthError?.();
    setAuthMode(mode);
    setShowAuthModal(true);
  };

  const handlePrimaryAction = () => {
    if (isSignedIn && onEnterWorkspace) {
      onEnterWorkspace();
      return;
    }
    openAuthModal('signin');
  };

  const handleCloseAuthModal = () => {
    if (signingIn) return;
    onClearAuthError?.();
    setShowAuthModal(false);
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    if (authMode === 'reset') {
      const ok = await onResetPassword(email);
      if (ok) {
        setAuthMode('signin');
      }
      return;
    }
    if (!password) return;
    const ok = await onEmailSignIn(
      email,
      password,
      authMode,
      authMode === 'signup' ? fullName : undefined,
    );
    if (ok && authMode === 'signup') {
      setPassword('');
      setAuthMode('signin');
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F5F7] text-[#0B192C]">
      {/* Fixed Header: Borderless over full-bleed hero, clean surface separation on scroll */}
      <header
        className={`fixed top-0 inset-x-0 z-40 transition-[background-color,border-color,color,box-shadow] duration-200 ${
          headerScrolled
            ? 'bg-white/95 backdrop-blur-md border-b border-[#DDE2EA] text-[#0B192C] shadow-[0_1px_12px_rgba(11,25,44,0.06)]'
            : 'bg-transparent border-b border-transparent text-white'
        }`}
      >
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-[1.375rem] font-extrabold tracking-[-0.03em] whitespace-nowrap shrink-0"
          >
            CarryWay
          </a>

          <nav
            aria-label="Primary"
            className={`hidden md:flex items-center gap-8 text-[14px] font-medium ${
              headerScrolled ? 'text-[#4A5A70]' : 'text-white/85'
            }`}
          >
            <a
              href="#corridors"
              className={`transition-colors duration-150 whitespace-nowrap shrink-0 ${
                headerScrolled ? 'hover:text-[#0B192C]' : 'hover:text-white'
              }`}
            >
              Corridors
            </a>
            <a
              href="#calculator"
              className={`transition-colors duration-150 whitespace-nowrap shrink-0 ${
                headerScrolled ? 'hover:text-[#0B192C]' : 'hover:text-white'
              }`}
            >
              Calculator
            </a>
            <a
              href="#how-it-works"
              className={`transition-colors duration-150 whitespace-nowrap shrink-0 ${
                headerScrolled ? 'hover:text-[#0B192C]' : 'hover:text-white'
              }`}
            >
              How it works
            </a>
            <a
              href="#escrow"
              className={`transition-colors duration-150 whitespace-nowrap shrink-0 ${
                headerScrolled ? 'hover:text-[#0B192C]' : 'hover:text-white'
              }`}
            >
              Security
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handlePrimaryAction}
              disabled={!isSignedIn && signingIn}
              className={`px-4 py-2 text-[14px] font-semibold rounded-lg transition-[background-color,color,border-color] duration-150 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
                headerScrolled
                  ? 'bg-[#154EC1] hover:bg-[#0F3D9B] text-white'
                  : 'bg-white text-[#0B192C] hover:bg-[#F4F5F7]'
              }`}
            >
              {isSignedIn
                ? 'Open workspace'
                : signingIn
                  ? 'Connecting...'
                  : 'Sign in'}
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Full-Bleed Photographic Takeover Hero bleeding to y = 0 */}
        <section className="relative w-full min-h-[100dvh] flex items-end bg-[#0B192C] overflow-hidden">
          {!heroImgFailed ? (
            <img
              src={GENERATED_ASSETS.heroTransit}
              alt="Carry-on suitcase and wrapped parcel resting on a sunlit international departure concourse bench"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover object-center"
            />
          ) : (
            <div className="absolute inset-0 bg-[#0B192C]" />
          )}

          {/* Calibrated directional marine gradient for effortless WCAG AA/AAA text contrast */}
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(108deg, rgba(11, 25, 44, 0.90) 0%, rgba(11, 25, 44, 0.68) 46%, rgba(11, 25, 44, 0.22) 100%)',
            }}
          />
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-0 h-28"
            style={{
              background:
                'linear-gradient(180deg, rgba(11, 25, 44, 0.65) 0%, rgba(11, 25, 44, 0) 100%)',
            }}
          />

          <div className="relative z-10 max-w-7xl w-full mx-auto px-6 pt-32 pb-16 sm:pb-24">
            <motion.div
              initial={{ opacity: 0.01, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
              className="max-w-3xl"
            >
              <h1 className="font-display text-[clamp(3.15rem,6.6vw,6.15rem)] font-extrabold tracking-[-0.035em] leading-[0.95] text-white [text-wrap:balance] mb-6">
                Send parcels on flights already departing.
              </h1>
              <p className="text-[1rem] sm:text-[1.0625rem] text-white/90 leading-[1.6] max-w-[46ch] mb-9">
                Book spare luggage space with ID-verified travelers between cities. Payment stays
                locked in escrow until safe drop-off is confirmed.
              </p>

              {authError && (
                <div className="mb-6 max-w-lg p-4 bg-red-950/85 border border-red-400/40 rounded-lg text-[14px] text-red-100">
                  {authError}
                </div>
              )}

              <button
                type="button"
                onClick={handlePrimaryAction}
                disabled={!isSignedIn && signingIn}
                className="inline-flex items-center gap-2.5 px-6 py-3.5 bg-[#154EC1] hover:bg-[#0F3D9B] disabled:opacity-60 text-white text-[14px] font-semibold rounded-lg transition-[background-color,transform] duration-150 active:scale-[0.99] whitespace-nowrap cursor-pointer"
              >
                <span>
                  {isSignedIn
                    ? 'Return to workspace'
                    : signingIn
                      ? 'Connecting account...'
                      : 'Sign in to start'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </motion.div>
          </div>
        </section>

        {/* Section 2: Active Departure Corridors with non-button filter controls */}
        <section id="corridors" className="max-w-7xl mx-auto px-6 py-20 sm:py-24">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-10">
            <div className="max-w-2xl">
              <h2 className="font-display text-[length:var(--cw-text-heading)] font-bold tracking-[-0.025em] leading-[1.12] text-[#0B192C] [text-wrap:balance]">
                Active departure corridors
              </h2>
              <p className="text-[length:var(--cw-text-body)] text-[#4A5A70] leading-[1.6] mt-3 max-w-[58ch]">
                Filter upcoming trips by transport mode or city pair. Sign in to message travelers,
                verify pickup windows, and lock your rate in escrow.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
              {/* Connected segmented control for transport mode */}
              <div
                role="tablist"
                aria-label="Filter departures by transport mode"
                className="inline-grid grid-cols-3 p-1 bg-[#E6EAF0] rounded-lg"
              >
                {(
                  [
                    { id: 'all', label: 'All modes' },
                    { id: 'flight', label: 'Flights' },
                    { id: 'train', label: 'Rail' },
                  ] as const
                ).map((tab) => {
                  const active = modeFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setModeFilter(tab.id)}
                      className={`px-3.5 py-1.5 text-[14px] font-medium rounded-md transition-[background-color,color] duration-150 whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-white text-[#0B192C] shadow-[0_1px_2px_rgba(11,25,44,0.08)]'
                          : 'text-[#4A5A70] hover:text-[#0B192C]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Native select for corridor selection */}
              <label className="sr-only" htmlFor="corridor-filter-select">
                Filter by city corridor
              </label>
              <select
                id="corridor-filter-select"
                value={corridorFilter}
                onChange={(e) => setCorridorFilter(e.target.value)}
                className="px-3.5 py-2 text-[14px] font-medium text-[#0B192C] bg-white border border-[#DDE2EA] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#154EC1] cursor-pointer"
              >
                <option value="all">All corridors</option>
                <option value="nyc-yyz">New York → Toronto</option>
                <option value="lon-par">London → Paris</option>
                <option value="chi-yul">Chicago → Montreal</option>
              </select>
            </div>
          </div>

          {/* Clean architectural ledger separated by 1px hairline dividers */}
          <div className="bg-white border border-[#DDE2EA] rounded-2xl divide-y divide-[#DDE2EA] overflow-hidden">
            {filteredDepartures.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-[length:var(--cw-text-body)] text-[#4A5A70]">
                  No sample departures match that filter combination right now. Switch to all modes
                  to view every active route.
                </p>
              </div>
            ) : (
              filteredDepartures.map((item) => (
                <div
                  key={item.id}
                  className="p-5 sm:px-7 sm:py-6 flex flex-col lg:flex-row lg:items-center justify-between gap-5 hover:bg-[#F9FAFB] transition-colors duration-150"
                >
                  <div className="flex items-start gap-4 min-w-0">
                    <Avatar src={item.avatar} name="Verified traveler" size="lg" blur />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <h3 className="font-display text-[length:var(--cw-text-body)] font-semibold text-[#0B192C]">
                          {item.corridorLabel}
                        </h3>
                        {item.verified ? (
                          <span className="inline-flex items-center gap-1 text-[14px] font-medium text-emerald-800">
                            <ShieldCheck className="w-4 h-4 shrink-0" />
                            Verified ID
                          </span>
                        ) : (
                          <span className="text-[14px] font-medium text-amber-800">
                            Verification pending
                          </span>
                        )}
                        <span className="text-[#CBD5E1]" aria-hidden="true">
                          /
                        </span>
                        <span className="inline-flex items-center gap-1 text-[14px] text-[#4A5A70] tabular-nums">
                          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                          {item.rating}
                        </span>
                        <span className="text-[#CBD5E1]" aria-hidden="true">
                          /
                        </span>
                        <span className="text-[14px] text-[#4A5A70] tabular-nums">
                          {item.deliveries}
                        </span>
                      </div>

                      <p className="text-[14px] text-[#4A5A70] mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="inline-flex items-center gap-1.5 text-[#0B192C] font-medium">
                          {item.mode === 'flight' ? (
                            <Plane className="w-3.5 h-3.5 text-[#154EC1] shrink-0" />
                          ) : (
                            <TrainFront className="w-3.5 h-3.5 text-[#154EC1] shrink-0" />
                          )}
                          {item.schedule}
                        </span>
                        <span className="text-[#CBD5E1]" aria-hidden="true">
                          ·
                        </span>
                        <span>Pickup: {item.pickupArea}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-between lg:justify-end gap-8 pt-4 lg:pt-0 border-t lg:border-t-0 border-[#EDF0F5] shrink-0">
                    <div className="text-left lg:text-right">
                      <p className="text-[length:var(--cw-text-body)] font-semibold text-[#0B192C] tabular-nums">
                        {item.spaceKg} kg free
                      </p>
                      <p className="text-[14px] text-[#4A5A70] tabular-nums">
                        ${item.ratePerKg} per kg
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handlePrimaryAction}
                      className="px-4 py-2 text-[14px] font-semibold text-[#0B192C] bg-white border border-[#CBD5E1] hover:border-[#154EC1] hover:text-[#154EC1] rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Book space
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Section 3: Full-Bleed Deep Marine Interactive Escrow & Payout Calculator */}
        <section id="calculator" className="bg-[#0B192C] text-white py-20 sm:py-24">
          <div className="max-w-7xl mx-auto px-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-start">
              {/* Left Editorial + Dynamic SVG Corridor Diagram */}
              <div className="lg:col-span-5 flex flex-col justify-between gap-10">
                <div>
                  <h2 className="font-display text-[length:var(--cw-text-heading)] font-bold tracking-[-0.025em] leading-[1.12] text-white [text-wrap:balance]">
                    Air-freight speed without carrier markups
                  </h2>
                  <p className="text-[length:var(--cw-text-body)] text-slate-300 leading-[1.6] mt-4 max-w-[48ch]">
                    Travelers already hold the ticket. You pay only for unused cabin or checked
                    weight, held in CarryWay Escrow until your recipient confirms safe handoff.
                  </p>
                </div>

                {/* Bespoke Dynamic Route & Escrow Flow SVG */}
                <div className="border-t border-white/15 pt-8">
                  <svg
                    viewBox="0 0 420 140"
                    className="w-full h-auto"
                    role="img"
                    aria-label={`Route diagram from ${activePreset.originCity} to ${activePreset.destCity}`}
                  >
                    <defs>
                      <linearGradient id="cwRouteLine" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#60A5FA" />
                        <stop offset="50%" stopColor="#93C5FD" />
                        <stop offset="100%" stopColor="#34D399" />
                      </linearGradient>
                    </defs>
                    {/* Base baseline */}
                    <line
                      x1="44"
                      y1="88"
                      x2="376"
                      y2="88"
                      stroke="rgba(255,255,255,0.14)"
                      strokeWidth="1"
                      strokeDasharray="4 4"
                    />
                    {/* Curved transit arc */}
                    <path
                      d={
                        calcMode === 'flight'
                          ? 'M 44 88 Q 210 14 376 88'
                          : 'M 44 88 Q 210 66 376 88'
                      }
                      fill="none"
                      stroke="url(#cwRouteLine)"
                      strokeWidth="2.5"
                    />
                    {/* Origin node */}
                    <circle cx="44" cy="88" r="6" fill="#60A5FA" />
                    <circle cx="44" cy="88" r="12" fill="rgba(96,165,250,0.18)" />
                    <text
                      x="44"
                      y="118"
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="15"
                      fontWeight="700"
                      fontFamily="Plus Jakarta Sans, sans-serif"
                    >
                      {activePreset.originCode}
                    </text>

                    {/* Midpoint Escrow Lock marker */}
                    <circle
                      cx="210"
                      cy={calcMode === 'flight' ? 51 : 77}
                      r="5"
                      fill="#FFFFFF"
                    />
                    <text
                      x="210"
                      y={calcMode === 'flight' ? 32 : 56}
                      textAnchor="middle"
                      fill="#CBD5E1"
                      fontSize="13"
                      fontWeight="500"
                      fontFamily="Inter, sans-serif"
                    >
                      Escrow held · {calcWeightKg} kg
                    </text>

                    {/* Destination node */}
                    <circle cx="376" cy="88" r="6" fill="#34D399" />
                    <circle cx="376" cy="88" r="12" fill="rgba(52,211,153,0.18)" />
                    <text
                      x="376"
                      y="118"
                      textAnchor="middle"
                      fill="#FFFFFF"
                      fontSize="15"
                      fontWeight="700"
                      fontFamily="Plus Jakarta Sans, sans-serif"
                    >
                      {activePreset.destCode}
                    </text>
                  </svg>

                  <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[14px] text-slate-300">
                    <div className="flex items-center justify-between sm:contents">
                      <span>{activePreset.originCity} handoff</span>
                      <span className="sm:order-3">{activePreset.destCity} release</span>
                    </div>
                    <span className="tabular-nums text-emerald-300 font-medium sm:order-2">
                      Save ~${calcBreakdown.savings.toFixed(0)} vs express air
                    </span>
                  </div>
                </div>
              </div>

              {/* Right Interactive Estimator Panel */}
              <div className="lg:col-span-7 bg-[#12243D] border border-white/10 rounded-2xl p-6 sm:p-9">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 mb-7">
                  <div>
                    <label
                      htmlFor="calc-corridor"
                      className="block text-[14px] font-medium text-slate-300 mb-2"
                    >
                      Corridor
                    </label>
                    <select
                      id="calc-corridor"
                      value={calcCorridorId}
                      onChange={(e) => setCalcCorridorId(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-[14px] font-medium bg-[#0B192C] text-white border border-white/15 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#60A5FA] cursor-pointer"
                    >
                      {CORRIDOR_PRESETS.map((preset) => (
                        <option key={preset.id} value={preset.id}>
                          {preset.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <span className="block text-[14px] font-medium text-slate-300 mb-2">
                      Transport mode
                    </span>
                    <div
                      role="tablist"
                      aria-label="Calculator transport mode"
                      className="grid grid-cols-2 p-1 bg-[#0B192C] border border-white/15 rounded-lg"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={calcMode === 'flight'}
                        onClick={() => setCalcMode('flight')}
                        className={`py-1.5 text-[14px] font-medium rounded-md transition-[background-color,color] duration-150 cursor-pointer ${
                          calcMode === 'flight'
                            ? 'bg-[#154EC1] text-white'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Flight
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={calcMode === 'train'}
                        onClick={() => setCalcMode('train')}
                        className={`py-1.5 text-[14px] font-medium rounded-md transition-[background-color,color] duration-150 cursor-pointer ${
                          calcMode === 'train'
                            ? 'bg-[#154EC1] text-white'
                            : 'text-slate-300 hover:text-white'
                        }`}
                      >
                        Rail
                      </button>
                    </div>
                  </div>
                </div>

                {/* Weight Slider */}
                <div className="mb-8">
                  <div className="flex items-baseline justify-between mb-3">
                    <label
                      htmlFor="calc-weight"
                      className="text-[14px] font-medium text-slate-300"
                    >
                      Parcel weight
                    </label>
                    <span className="font-display text-[length:var(--cw-text-body)] font-bold text-white tabular-nums">
                      {calcWeightKg} kg (${calcBreakdown.rate}/kg)
                    </span>
                  </div>
                  <input
                    id="calc-weight"
                    type="range"
                    min={1}
                    max={20}
                    step={1}
                    value={calcWeightKg}
                    onChange={(e) => setCalcWeightKg(Number(e.target.value))}
                    className="w-full cw-slider"
                  />
                  <div className="flex justify-between text-[14px] text-slate-400 tabular-nums mt-2">
                    <span>1 kg</span>
                    <span>10 kg</span>
                    <span>20 kg</span>
                  </div>
                </div>

                {/* Hairline-divided Escrow Breakdown */}
                <div className="border-t border-white/15 divide-y divide-white/10">
                  <div className="py-4 flex items-center justify-between gap-4">
                    <span className="text-[length:var(--cw-text-body)] font-medium text-white">
                      Escrow deposit
                    </span>
                    <span className="font-display text-[length:var(--cw-text-heading)] font-bold text-white tabular-nums">
                      ${calcBreakdown.total.toFixed(2)}
                    </span>
                  </div>
                  <div className="py-3.5 flex items-center justify-between gap-4 text-[14px]">
                    <span className="text-slate-300">Traveler payout released on receipt (92%)</span>
                    <span className="font-semibold text-emerald-300 tabular-nums">
                      ${calcBreakdown.travelerPayout.toFixed(2)}
                    </span>
                  </div>
                  <div className="py-3.5 flex items-center justify-between gap-4 text-[14px]">
                    <span className="text-slate-300">Escrow and ID verification fee (8%)</span>
                    <span className="font-medium text-slate-200 tabular-nums">
                      ${calcBreakdown.platformFee.toFixed(2)}
                    </span>
                  </div>
                  <div className="py-3.5 flex items-center justify-between gap-4 text-[14px]">
                    <span className="text-slate-300">Estimated transit window</span>
                    <span className="font-medium text-white tabular-nums">
                      {calcBreakdown.transitWindow}
                    </span>
                  </div>
                </div>

                <div className="mt-7">
                  <button
                    type="button"
                    onClick={handlePrimaryAction}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 bg-white hover:bg-[#F4F5F7] text-[#0B192C] text-[14px] font-semibold rounded-lg transition-colors duration-150 cursor-pointer"
                  >
                    <span>Reserve luggage space</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 4: Interactive Delivery & Escrow Walkthrough */}
        <section id="how-it-works" className="max-w-7xl mx-auto px-6 py-20 sm:py-24">
          <div className="max-w-2xl mb-12">
            <h2 className="font-display text-[length:var(--cw-text-heading)] font-bold tracking-[-0.025em] leading-[1.12] text-[#0B192C] [text-wrap:balance]">
              How CarryWay protects every handoff
            </h2>
            <p className="text-[length:var(--cw-text-body)] text-[#4A5A70] leading-[1.6] mt-3 max-w-[58ch]">
              Select a stage below to inspect how escrow funds, checkpoint updates, and direct chat
              stay synchronized from pickup to receipt.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
            {/* Left Interactive Stage Selector */}
            <div
              role="tablist"
              aria-label="Delivery protection stages"
              className="lg:col-span-6 divide-y divide-[#DDE2EA] border-y border-[#DDE2EA]"
            >
              {JOURNEY_STAGES.map((stage) => {
                const isActive = stage.id === activeStage.id;
                return (
                  <button
                    key={stage.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveStageId(stage.id)}
                    className={`w-full text-left py-6 px-4 -mx-4 sm:px-5 sm:-mx-5 rounded-xl transition-colors duration-150 cursor-pointer ${
                      isActive ? 'bg-white' : 'hover:bg-white/60'
                    }`}
                  >
                    <div className="flex items-start gap-4">
                      <span
                        aria-hidden="true"
                        className={`mt-1 w-2.5 h-2.5 rounded-full shrink-0 transition-colors duration-150 ${
                          isActive ? 'bg-[#154EC1]' : 'bg-[#CBD5E1]'
                        }`}
                      />
                      <div>
                        <h3 className="font-display text-[length:var(--cw-text-body)] font-semibold text-[#0B192C]">
                          {stage.title}
                        </h3>
                        <p className="text-[length:var(--cw-text-body)] text-[#4A5A70] leading-[1.6] mt-2 max-w-[56ch]">
                          {stage.description}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Right Live Checkpoint Ledger Preview */}
            <div className="lg:col-span-6 bg-white border border-[#DDE2EA] rounded-2xl p-6 sm:p-8">
              <div className="flex items-baseline justify-between gap-4 pb-5 border-b border-[#DDE2EA]">
                <div>
                  <h3 className="font-display text-[length:var(--cw-text-body)] font-semibold text-[#0B192C]">
                    New York → Toronto
                  </h3>
                  <p className="text-[14px] text-[#4A5A70] mt-0.5 tabular-nums">
                    Flight JFK → YYZ · 6 kg family care parcel
                  </p>
                </div>
                <span className="text-[14px] font-semibold text-[#154EC1] whitespace-nowrap">
                  {activeStage.statusLabel}
                </span>
              </div>

              {/* Escrow Line */}
              <div className="py-5 border-b border-[#DDE2EA] flex items-center justify-between gap-4">
                <span className="inline-flex items-center gap-2 text-[14px] font-medium text-[#0B192C]">
                  <Lock className="w-4 h-4 text-[#154EC1] shrink-0" />
                  Escrow ledger
                </span>
                <span className="text-[14px] font-semibold text-emerald-800 tabular-nums">
                  {activeStage.escrowState}
                </span>
              </div>

              {/* Checkpoint Progression */}
              <div className="py-6 border-b border-[#DDE2EA] space-y-4">
                {CHECKPOINT_LABELS.map((label, idx) => {
                  const done = idx < activeStage.completedCount;
                  const current = idx === activeStage.completedCount - 1;
                  return (
                    <div key={label} className="flex items-start gap-3">
                      <span
                        className={`mt-0.5 w-5 h-5 rounded-full flex items-center justify-center shrink-0 transition-colors duration-150 ${
                          done
                            ? 'bg-[#154EC1] text-white'
                            : 'border border-[#CBD5E1] text-transparent'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <p
                          className={`text-[14px] ${
                            done ? 'font-semibold text-[#0B192C]' : 'text-[#4A5A70]'
                          }`}
                        >
                          {label}
                        </p>
                        {current && (
                          <p className="text-[14px] text-[#4A5A70] mt-0.5 tabular-nums flex items-center gap-1.5">
                            <MapPin className="w-3.5 h-3.5 text-[#154EC1] shrink-0" />
                            <span>
                              {activeStage.checkpointTime}, {activeStage.checkpointLocation}
                            </span>
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Encrypted Thread Message Sample */}
              <div className="pt-5">
                <p className="text-[14px] font-semibold text-[#0B192C] flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-[#154EC1] shrink-0" />
                  <span>{activeStage.chatAuthor}</span>
                </p>
                <p className="text-[length:var(--cw-text-body)] text-[#4A5A70] leading-[1.6] mt-1.5">
                  &ldquo;{activeStage.chatText}&rdquo;
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Section 5: Security & Verification Editorial Split (No Card Cages) */}
        <section id="escrow" className="border-t border-[#DDE2EA] bg-white py-20 sm:py-24">
          <div className="max-w-7xl mx-auto px-6">
            <h2 className="font-display text-[length:var(--cw-text-heading)] font-bold tracking-[-0.025em] leading-[1.12] text-[#0B192C] max-w-2xl mb-12 [text-wrap:balance]">
              Built for trust before anyone meets at the terminal
            </h2>

            <div className="grid grid-cols-1 md:grid-cols-2 md:divide-x divide-[#DDE2EA]">
              <div className="pb-10 md:pb-0 md:pr-12">
                <ShieldCheck className="w-5 h-5 text-[#154EC1] mb-4" />
                <h3 className="font-display text-[length:var(--cw-text-body)] font-semibold text-[#0B192C] mb-2.5">
                  Government ID and selfie screening
                </h3>
                <p className="text-[length:var(--cw-text-body)] text-[#4A5A70] leading-[1.6] max-w-[54ch]">
                  Every traveler who carries parcels submits a valid passport, driver license, or
                  national ID alongside selfie confirmation. Admin reviewers verify expiry dates and
                  suspend lapsed documents automatically.
                </p>
              </div>

              <div className="pt-10 md:pt-0 md:pl-12 border-t md:border-t-0 border-[#DDE2EA]">
                <Lock className="w-5 h-5 text-[#154EC1] mb-4" />
                <h3 className="font-display text-[length:var(--cw-text-body)] font-semibold text-[#0B192C] mb-2.5">
                  Direct encrypted chat and dispute mediation
                </h3>
                <p className="text-[length:var(--cw-text-body)] text-[#4A5A70] leading-[1.6] max-w-[54ch]">
                  Coordinate exact curbside pickup times inside per-delivery threads without
                  exposing personal phone numbers. If a delay or discrepancy occurs, escrow stays
                  frozen while CarryWay reviewers mediate.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Closing Band */}
        <section className="bg-[#0B192C] text-white py-20">
          <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row md:items-center justify-between gap-8">
            <div className="max-w-xl">
              <h2 className="font-display text-[length:var(--cw-text-heading)] font-bold tracking-[-0.025em] leading-[1.12] text-white [text-wrap:balance]">
                Send a parcel or earn on your next flight
              </h2>
              <p className="text-[length:var(--cw-text-body)] text-slate-300 leading-[1.6] mt-3">
                Switch between sender and traveler workspaces anytime from a single verified
                account.
              </p>
            </div>
            <button
              type="button"
              onClick={handlePrimaryAction}
              disabled={!isSignedIn && signingIn}
              className="inline-flex items-center justify-center gap-2 px-6 py-3.5 bg-[#154EC1] hover:bg-[#0F3D9B] disabled:opacity-60 text-white text-[14px] font-semibold rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{isSignedIn ? 'Open workspace' : 'Sign in to CarryWay'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>
      </main>

      <footer className="bg-[#0B192C] border-t border-white/10 text-slate-400">
        <div className="max-w-7xl mx-auto px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-[14px]">
          <span className="font-display font-bold text-white">CarryWay</span>
          <span>Peer-to-peer travel logistics with automated escrow protection</span>
        </div>
      </footer>

      {/* Sign-In / Sign-Up / Reset Password Modal */}
      {showAuthModal && !isSignedIn && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B192C]/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="auth-modal-title"
        >
          <div className="w-full max-w-md bg-white border border-[#DDE2EA] rounded-2xl shadow-xl overflow-hidden">
            <div className="px-6 py-5 border-b border-[#DDE2EA] flex items-center justify-between">
              <div>
                <h2
                  id="auth-modal-title"
                  className="font-display text-[length:var(--cw-text-body)] font-bold text-[#0B192C]"
                >
                  {authMode === 'signin'
                    ? 'Sign in to CarryWay'
                    : authMode === 'signup'
                      ? 'Create CarryWay account'
                      : 'Reset your password'}
                </h2>
                <p className="text-[14px] text-[#4A5A70] mt-0.5">
                  {authMode === 'reset'
                    ? 'Enter your email address to receive a reset link.'
                    : 'Continue with Google or email and password.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCloseAuthModal}
                disabled={signingIn}
                aria-label="Close sign-in dialog"
                className="p-1.5 rounded-lg text-[#4A5A70] hover:text-[#0B192C] hover:bg-[#F4F5F7] transition-colors duration-150 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {authMode !== 'reset' && (
                <div className="grid grid-cols-2 p-1 bg-[#F4F5F7] rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      onClearAuthError?.();
                      setAuthMode('signin');
                    }}
                    className={`py-1.5 text-[14px] font-semibold rounded-md transition-colors duration-150 cursor-pointer ${
                      authMode === 'signin'
                        ? 'bg-white text-[#0B192C] shadow-xs'
                        : 'text-[#4A5A70] hover:text-[#0B192C]'
                    }`}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClearAuthError?.();
                      setAuthMode('signup');
                    }}
                    className={`py-1.5 text-[14px] font-semibold rounded-md transition-colors duration-150 cursor-pointer ${
                      authMode === 'signup'
                        ? 'bg-white text-[#0B192C] shadow-xs'
                        : 'text-[#4A5A70] hover:text-[#0B192C]'
                    }`}
                  >
                    Create account
                  </button>
                </div>
              )}

              {authNotice && (
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-lg text-[14px] text-emerald-900">
                  {authNotice}
                </div>
              )}

              {authError && (
                <div className="p-3.5 bg-red-50 border border-red-200 rounded-lg text-[14px] text-red-900">
                  {authError}
                </div>
              )}

              {authMode !== 'reset' && (
                <>
                  <button
                    type="button"
                    onClick={() => void onSignIn()}
                    disabled={signingIn}
                    className="w-full flex items-center justify-center gap-3 px-4 py-2.5 bg-white border border-[#CBD5E1] hover:bg-[#F4F5F7] disabled:opacity-60 rounded-lg text-[14px] font-semibold text-[#0B192C] transition-colors duration-150 cursor-pointer"
                  >
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                    <span>{signingIn ? 'Connecting...' : 'Sign in with Google'}</span>
                  </button>

                  <div className="relative flex items-center">
                    <div className="grow border-t border-[#DDE2EA]" />
                    <span className="px-3 text-[14px] text-[#4A5A70]">or with email</span>
                    <div className="grow border-t border-[#DDE2EA]" />
                  </div>
                </>
              )}

              <form onSubmit={handleEmailSubmit} className="space-y-4">
                {authMode === 'signup' && (
                  <div>
                    <label
                      htmlFor="auth-full-name"
                      className="block text-[14px] font-medium text-[#0B192C] mb-1"
                    >
                      Full name
                    </label>
                    <input
                      id="auth-full-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Sarah Jenkins"
                      className="w-full px-3.5 py-2 text-[14px] border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#154EC1] focus:border-transparent"
                    />
                  </div>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="block text-[14px] font-medium text-[#0B192C] mb-1"
                  >
                    Email address
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full px-3.5 py-2 text-[14px] border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#154EC1] focus:border-transparent"
                  />
                </div>

                {authMode !== 'reset' && (
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="auth-password"
                        className="block text-[14px] font-medium text-[#0B192C]"
                      >
                        Password
                      </label>
                      {authMode === 'signin' && (
                        <button
                          type="button"
                          onClick={() => {
                            onClearAuthError?.();
                            setAuthMode('reset');
                          }}
                          className="text-[14px] font-medium text-[#154EC1] hover:text-[#0F3D9B] cursor-pointer"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <input
                      id="auth-password"
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full px-3.5 py-2 text-[14px] border border-[#CBD5E1] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#154EC1] focus:border-transparent"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={signingIn}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-[#154EC1] hover:bg-[#0F3D9B] disabled:opacity-60 text-white text-[14px] font-semibold rounded-lg transition-colors duration-150 cursor-pointer"
                >
                  <Mail className="w-4 h-4" />
                  <span>
                    {signingIn
                      ? 'Please wait...'
                      : authMode === 'signin'
                        ? 'Sign in with email'
                        : authMode === 'signup'
                          ? 'Create account'
                          : 'Send reset link'}
                  </span>
                </button>
              </form>

              <p className="text-center text-[14px] text-[#4A5A70]">
                {authMode === 'signin' ? (
                  <>
                    New to CarryWay?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        onClearAuthError?.();
                        setAuthMode('signup');
                      }}
                      className="font-semibold text-[#154EC1] hover:text-[#0F3D9B] cursor-pointer"
                    >
                      Create an account
                    </button>
                  </>
                ) : authMode === 'signup' ? (
                  <>
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        onClearAuthError?.();
                        setAuthMode('signin');
                      }}
                      className="font-semibold text-[#154EC1] hover:text-[#0F3D9B] cursor-pointer"
                    >
                      Sign in
                    </button>
                  </>
                ) : (
                  <>
                    Remembered your password?{' '}
                    <button
                      type="button"
                      onClick={() => {
                        onClearAuthError?.();
                        setAuthMode('signin');
                      }}
                      className="font-semibold text-[#154EC1] hover:text-[#0F3D9B] cursor-pointer"
                    >
                      Back to sign in
                    </button>
                  </>
                )}
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
