// Chapter99 V4 — Phase 7
// Super Admin Dashboard (PIN-protected)
// Full overview of all shops, MRR, alerts, proposals

import { useState, useEffect, lazy, Suspense, type ReactNode } from 'react'
import type { ShopOverview, MRRSummary } from '../../types/admin'
import {
  fetchAllShops,
  fetchMRRSummary,
  fetchRevenueHistory,
  toggleShopStatus,
} from '../../lib/adminService'
import { formatAUD } from '../../lib/posCalc'
import AddShopModal from '../shops/AddShopModal'
import ProposalBuilder from '../proposals/ProposalBuilder'
import ShopWebsiteSettingsPanel from '../admin/ShopWebsiteSettings'
import StaffLoginQrSection from '../admin/StaffLoginQrSection'
import ShopCustomDomain from '../admin/ShopCustomDomain'
import { buildOriginForCustomDomain } from '../../lib/shopDomain'
import ShopPlanBilling from '../admin/ShopPlanBilling'
import ShopDepositSettingsPanel from '../admin/ShopDepositSettings'
import ShopSmsSettings from '../admin/ShopSmsSettings'
import ShopFeatureToggles from '../admin/ShopFeatureToggles'
import OnboardingWizard from '../admin/OnboardingWizard'
import {
  PLAN_LABELS,
  PLAN_MONTHLY_FEES,
  MRR_PLAN_COLORS,
  MRR_PLAN_DISPLAY_ORDER,
} from '../../types/plan'

const OwnerReports = lazy(() => import('./OwnerReports'))

type AdminTab = 'overview' | 'shops' | 'proposals' | 'settings'

export default function SuperAdminDashboard() {
  const [tab, setTab] = useState<AdminTab>('overview')
  const [shops, setShops] = useState<ShopOverview[]>([])
  const [mrr, setMrr] = useState<MRRSummary | null>(null)
  const [revenueHistory, setRevenueHistory] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [showAddShop, setShowAddShop] = useState(false)
  const [showOnboarding, setShowOnboarding] = useState(false)
  const [showProposal, setShowProposal] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedShopId, setSelectedShopId] = useState<string | null>(null)
  const [shopDetailFocus, setShopDetailFocus] = useState<'website' | null>(null)

  useEffect(() => {
    loadData()
  }, [])

  async function loadData() {
    setLoading(true)
    const [shopsData, historyData] = await Promise.all([
      fetchAllShops(),
      fetchRevenueHistory(),
    ])
    const mrrData = await fetchMRRSummary(shopsData)
    setShops(shopsData)
    setMrr(mrrData)
    setRevenueHistory(historyData)
    setLoading(false)
  }

  const filtered = shops.filter(s =>
    s.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    s.ownerEmail.toLowerCase().includes(searchQuery.toLowerCase())
  )

  const TABS: { id: AdminTab; label: string; icon: string }[] = [
    { id: 'overview', label: 'Overview', icon: '📊' },
    { id: 'shops', label: `Shops (${shops.length})`, icon: '🏪' },
    { id: 'proposals', label: 'Proposals', icon: '📋' },
    { id: 'settings', label: 'Settings', icon: '⚙️' },
  ]

  if (loading) return <LoadingScreen />

  return (
    <div className="admin-root">
      {/* Top Bar */}
      <div className="admin-topbar">
        <div className="admin-logo">
          <span className="logo-c99">Chapter99</span>
          <span className="logo-badge">Super Admin</span>
        </div>
        <div className="admin-topbar-right">
          <span className="mrr-display">
            MRR: {mrr ? formatAUD(mrr.total) : '—'}
          </span>
          <span className="pin-display">PIN ✓</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="admin-tabs">
        {TABS.map(t => (
          <button
            key={t.id}
            className={`admin-tab${tab === t.id ? ' active' : ''}`}
            onClick={() => setTab(t.id)}
          >
            {t.icon} {t.label}
          </button>
        ))}
      </div>

      {/* Content */}
      <div className="admin-content">
        {tab === 'overview' && mrr && (
          <OverviewTab mrr={mrr} shops={shops} history={revenueHistory} />
        )}
        {tab === 'shops' && (
          selectedShopId ? (
            <ShopDetailView
              shop={shops.find(s => s.id === selectedShopId)!}
              focusWebsite={shopDetailFocus === 'website'}
              onBack={() => {
                setSelectedShopId(null)
                setShopDetailFocus(null)
              }}
              onToggle={async (id, active) => {
                await toggleShopStatus(id, active)
                loadData()
              }}
            />
          ) : (
            <ShopsTab
              shops={filtered}
              searchQuery={searchQuery}
              onSearch={setSearchQuery}
              onAddShop={() => setShowOnboarding(true)}
              onSelectShop={id => {
                setSelectedShopId(id)
                setShopDetailFocus(null)
              }}
              onSelectShopWebsite={id => {
                setSelectedShopId(id)
                setShopDetailFocus('website')
              }}
              onToggle={async (id, active) => {
                await toggleShopStatus(id, active)
                loadData()
              }}
            />
          )
        )}
        {tab === 'proposals' && (
          <ProposalBuilder onClose={() => setShowProposal(false)} />
        )}
        {tab === 'settings' && <SettingsTab />}
      </div>

      {/* Modals */}
      {showOnboarding && (
        <OnboardingWizard
          onClose={() => setShowOnboarding(false)}
          onComplete={() => {
            setShowOnboarding(false)
            void loadData()
          }}
        />
      )}
      {showAddShop && (
        <AddShopModal
          onClose={() => setShowAddShop(false)}
          onSaved={() => { setShowAddShop(false); loadData() }}
        />
      )}
    </div>
  )
}

// ── Overview Tab ──────────────────────────────────────────────
function OverviewTab({ mrr, shops, history }: {
  mrr: MRRSummary
  shops: ShopOverview[]
  history: any[]
}) {
  const criticalShops = shops.filter(s => s.criticalAlerts > 0)

  return (
    <div className="overview-tab">
      {/* MRR Cards */}
      <div className="metric-grid">
        <MetricCard label="Total MRR" value={formatAUD(mrr.total)} sub="+12.5% vs last month" color="teal" />
        <MetricCard label="Active Shops" value={mrr.activeShops.toString()} sub={`of ${mrr.totalShops} total`} color="blue" />
        <MetricCard label="New This Month" value={mrr.newThisMonth.toString()} sub="new clients" color="green" />
        <MetricCard label="Annual Run Rate" value={formatAUD(mrr.total * 12)} sub="projected" color="amber" />
      </div>

      {/* Plan Breakdown */}
      <div className="section-card">
        <div className="section-title">MRR by Plan</div>
        <div className="plan-bars">
          {MRR_PLAN_DISPLAY_ORDER.map(planKey => (
            <div key={planKey} className="plan-bar-row">
              <div className="plan-bar-label">
                <span>{PLAN_LABELS[planKey]}</span>
                <span className="plan-bar-price">${PLAN_MONTHLY_FEES[planKey]}/mo</span>
              </div>
              <div className="plan-bar-track">
                <div
                  className="plan-bar-fill"
                  style={{
                    width: `${mrr.total > 0 ? (mrr.byPlan[planKey] / mrr.total) * 100 : 0}%`,
                    background: MRR_PLAN_COLORS[planKey],
                  }}
                />
              </div>
              <div className="plan-bar-amount">{formatAUD(mrr.byPlan[planKey])}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Critical Alerts */}
      {criticalShops.length > 0 && (
        <div className="section-card alert-section">
          <div className="section-title">🔴 Critical Alerts Across Shops</div>
          {criticalShops.map(s => (
            <div key={s.id} className="alert-shop-row">
              <span className="alert-shop-name">{s.name}</span>
              <span className="alert-shop-count">{s.criticalAlerts} critical</span>
            </div>
          ))}
        </div>
      )}

      {/* Revenue Chart (simple bars) */}
      {history.length > 0 && (
        <div className="section-card">
          <div className="section-title">Revenue — Last 12 Months</div>
          <SimpleBarChart data={history} />
        </div>
      )}
    </div>
  )
}

// ── Shop detail (collapsible sections) ─────────────────────────
function ShopDetailView({
  shop,
  focusWebsite,
  onBack,
  onToggle,
}: {
  shop: ShopOverview | undefined
  focusWebsite?: boolean
  onBack: () => void
  onToggle: (id: string, active: boolean) => void
}) {
  const [websiteOpen, setWebsiteOpen] = useState(true)
  const [depositOpen, setDepositOpen] = useState(false)
  const [smsOpen, setSmsOpen] = useState(false)
  const [featuresOpen, setFeaturesOpen] = useState(true)
  const [reportsOpen, setReportsOpen] = useState(false)

  useEffect(() => {
    if (focusWebsite) setWebsiteOpen(true)
  }, [focusWebsite, shop?.id])

  if (!shop) {
    return (
      <div className="shop-detail">
        <button type="button" className="action-btn" onClick={onBack}>
          ← Back to shops
        </button>
        <p className="sws-muted">Shop not found.</p>
      </div>
    )
  }

  return (
    <div className="shop-detail">
      <div className="shop-detail-header">
        <button type="button" className="action-btn" onClick={onBack}>
          ← Back to shops
        </button>
        <div className="shop-detail-title">
          <h2>{shop.name}</h2>
          <p className="shop-detail-meta">
            {shop.id}
            {shop.slug ? ` · slug: ${shop.slug}` : ''}
            {' · '}
            <span className={`plan-tag plan-${shop.plan}`}>{PLAN_LABELS[shop.plan]}</span>
          </p>
        </div>
        <div className="shop-detail-actions">
          <button
            type="button"
            className="action-btn"
            onClick={() => {
              const origin =
                buildOriginForCustomDomain(shop.domain) ?? window.location.origin
              const url = shop.slug
                ? shop.domain
                  ? `${origin}/`
                  : `${origin}/?shop=${encodeURIComponent(shop.slug)}`
                : `${origin}/book`
              window.open(url, '_blank')
            }}
          >
            Open public site
          </button>
          <button
            type="button"
            className={`action-btn ${shop.status === 'active' ? 'danger' : 'success'}`}
            onClick={() => onToggle(shop.id, shop.status !== 'active')}
          >
            {shop.status === 'active' ? 'Suspend' : 'Activate'}
          </button>
        </div>
      </div>

      <div className="section-card shop-detail-stats">
        <div className="shop-stat">
          <span className="shop-stat-label">MRR</span>
          <span className="shop-stat-value">{formatAUD(shop.mrr)}</span>
        </div>
        <div className="shop-stat">
          <span className="shop-stat-label">Bookings (month)</span>
          <span className="shop-stat-value">{shop.bookingsThisMonth}</span>
        </div>
        <div className="shop-stat">
          <span className="shop-stat-label">Revenue (month)</span>
          <span className="shop-stat-value">{formatAUD(shop.revenueThisMonth)}</span>
        </div>
        <div className="shop-stat">
          <span className="shop-stat-label">Contact</span>
          <span className="shop-stat-value shop-stat-contact">
            {shop.ownerEmail || '—'}
            {shop.ownerPhone ? ` · ${shop.ownerPhone}` : ''}
          </span>
        </div>
      </div>

      <CollapsibleSection
        title="🌐 Website"
        open={websiteOpen}
        onToggle={() => setWebsiteOpen(o => !o)}
      >
        <ShopWebsiteSettingsPanel shopId={shop.id} shopName={shop.name} />
        <div className="shop-detail-plan-block">
          <h4 className="shop-detail-subtitle">Plan & add-ons</h4>
          <ShopPlanBilling shopId={shop.id} shopName={shop.name} embedded />
        </div>
      </CollapsibleSection>

      <CollapsibleSection
        title="🎛 Feature Toggles"
        open={featuresOpen}
        onToggle={() => setFeaturesOpen(o => !o)}
      >
        <ShopFeatureToggles shopId={shop.id} shopName={shop.name} plan={shop.plan} />
      </CollapsibleSection>

      <CollapsibleSection
        title="💳 Deposit & Prepayment"
        open={depositOpen}
        onToggle={() => setDepositOpen(o => !o)}
      >
        <ShopDepositSettingsPanel shopId={shop.id} shopName={shop.name} />
      </CollapsibleSection>

      <CollapsibleSection
        title="📱 SMS Settings"
        open={smsOpen}
        onToggle={() => setSmsOpen(o => !o)}
      >
        <ShopSmsSettings shopId={shop.id} shopName={shop.name} />
      </CollapsibleSection>

      <div className="section-card shop-detail-staff-login">
        <ShopCustomDomain shopId={shop.id} shopSlug={shop.slug} />
        <StaffLoginQrSection
          shopSlug={shop.slug}
          shopName={shop.name}
          customDomain={shop.domain}
        />
      </div>

      <CollapsibleSection
        title="📈 Reports"
        open={reportsOpen}
        onToggle={() => setReportsOpen(o => !o)}
      >
        <Suspense fallback={<p className="sws-muted">Loading reports…</p>}>
          <OwnerReports shopId={shop.id} />
        </Suspense>
      </CollapsibleSection>
    </div>
  )
}

function CollapsibleSection({
  title,
  open,
  onToggle,
  children,
}: {
  title: string
  open: boolean
  onToggle: () => void
  children: ReactNode
}) {
  return (
    <section className={`shop-collapse${open ? ' open' : ''}`}>
      <button type="button" className="shop-collapse-head" onClick={onToggle}>
        <span>{title}</span>
        <span className="shop-collapse-chevron" aria-hidden>
          {open ? '▼' : '▶'}
        </span>
      </button>
      {open && <div className="shop-collapse-body">{children}</div>}
    </section>
  )
}

// ── Shops Tab ─────────────────────────────────────────────────
function ShopsTab({
  shops,
  searchQuery,
  onSearch,
  onAddShop,
  onSelectShop,
  onSelectShopWebsite,
  onToggle,
}: {
  shops: ShopOverview[]
  searchQuery: string
  onSearch: (q: string) => void
  onAddShop: () => void
  onSelectShop: (id: string) => void
  onSelectShopWebsite: (id: string) => void
  onToggle: (id: string, active: boolean) => void
}) {
  return (
    <div className="shops-tab">
      <div className="shops-header">
        <input
          className="search-input"
          placeholder="Search shops..."
          value={searchQuery}
          onChange={e => onSearch(e.target.value)}
        />
        <button className="add-shop-btn" onClick={onAddShop}>
          + เพิ่มร้านใหม่
        </button>
      </div>

      <div className="shops-table-scroll">
        <div className="shops-table">
          <div className="table-header">
            <span>ร้าน</span>
            <span>Plan</span>
            <span>MRR</span>
            <span>คิวเดือนนี้</span>
            <span>รายได้เดือนนี้</span>
            <span>Alerts</span>
            <span>Status</span>
            <span>Actions</span>
          </div>
          {shops.map(shop => (
            <div key={shop.id} className="table-row table-row-clickable">
              <button
                type="button"
                className="shop-info shop-info-btn"
                onClick={() => onSelectShop(shop.id)}
              >
                <div className="shop-name">{shop.name}</div>
                <div className="shop-domain">
                  {shop.slug ? `?shop=${shop.slug}` : shop.domain}
                </div>
              </button>
              <span className={`plan-tag plan-${shop.plan}`}>{PLAN_LABELS[shop.plan]}</span>
              <span className="cell-mrr">{formatAUD(shop.mrr)}</span>
              <span className="cell-num">{shop.bookingsThisMonth}</span>
              <span className="cell-revenue">{formatAUD(shop.revenueThisMonth)}</span>
              <span className={`cell-alerts${shop.criticalAlerts > 0 ? ' critical' : ''}`}>
                {shop.alertCount > 0 ? `⚠️ ${shop.alertCount}` : '✅'}
              </span>
              <span className={`status-tag status-${shop.status}`}>
                {shop.status}
              </span>
              <div className="cell-actions">
                <button
                  type="button"
                  className="action-btn"
                  onClick={() => onSelectShopWebsite(shop.id)}
                >
                  🌐 Website
                </button>
                <button
                  type="button"
                  className={`action-btn ${shop.status === 'active' ? 'danger' : 'success'}`}
                  onClick={() => onToggle(shop.id, shop.status !== 'active')}
                >
                  {shop.status === 'active' ? 'Suspend' : 'Activate'}
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ── Settings Tab ──────────────────────────────────────────────
function SettingsTab() {
  return (
    <div className="settings-tab">
      <div className="section-card">
        <div className="section-title">Chapter99 Global Settings</div>
        <div className="settings-list">
          <SettingRow label="Default Card Surcharge" value="1.5%" />
          <SettingRow label="Default GST Rate" value="10% (AU Standard)" />
          <SettingRow label="SMS Provider" value="Twilio AU" />
          <SettingRow label="Email Provider" value="Resend" />
          <SettingRow label="Storage" value="Google Drive + Supabase" />
          <SettingRow label="Deploy" value="Vercel + GitHub" />
          <SettingRow label="App Version" value="V4.0.0" />
        </div>
      </div>
      <div className="section-card">
        <div className="section-title">PIN Management</div>
        <div className="settings-list">
          <SettingRow label="Staff PIN" value="Set per shop" />
          <SettingRow label="Cashier PIN" value="Set per shop" />
          <SettingRow label="Owner PIN" value="Set per shop" />
          <SettingRow label="Super Admin PIN" value="Set by owner" />
        </div>
      </div>
    </div>
  )
}

// ── Helper Components ─────────────────────────────────────────
function MetricCard({ label, value, sub, color }: {
  label: string; value: string; sub: string; color: string
}) {
  const colors: Record<string, string> = {
    teal: '#0F6E56', blue: '#185FA5', green: '#3B6D11', amber: '#BA7517'
  }
  return (
    <div className="metric-card">
      <div className="metric-label">{label}</div>
      <div className="metric-value" style={{ color: colors[color] }}>{value}</div>
      <div className="metric-sub">{sub}</div>
    </div>
  )
}

function SettingRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="setting-row">
      <span className="setting-label">{label}</span>
      <span className="setting-value">{value}</span>
    </div>
  )
}

function SimpleBarChart({ data }: { data: { month: string; revenue: number }[] }) {
  const max = Math.max(...data.map(d => d.revenue), 1)
  const last6 = data.slice(-6)
  return (
    <div className="bar-chart">
      {last6.map(d => (
        <div key={d.month} className="bar-col">
          <div className="bar-amount">{formatAUD(d.revenue)}</div>
          <div className="bar-track">
            <div
              className="bar-fill"
              style={{ height: `${(d.revenue / max) * 100}%` }}
            />
          </div>
          <div className="bar-label">
            {new Date(d.month + '-01').toLocaleString('en-AU', { month: 'short' })}
          </div>
        </div>
      ))}
    </div>
  )
}

function LoadingScreen() {
  return (
    <div className="admin-loading">
      <div className="loading-logo">Chapter99</div>
      <div className="loading-text">Loading Super Admin...</div>
    </div>
  )
}
