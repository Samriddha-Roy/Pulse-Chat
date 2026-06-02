import React, { useState, useCallback, useEffect } from 'react';
import {
  Sparkles, CheckSquare, Bell, Target, Calendar,
  RefreshCw, X, ChevronDown, ChevronUp, Zap, Clock,
  MessageSquare, AlertCircle, Loader2, FlaskConical
} from 'lucide-react';
import { useDigestStore } from '../../store/useDigestStore.js';

// ─── Tab Configuration ─────────────────────────────────────────────────────
const TABS = [
  { id: 'highlights',  label: 'Highlights',    icon: Bell,        color: '#f59e0b', glowColor: 'rgba(245,158,11,0.3)'  },
  { id: 'actions',     label: 'Action Items',  icon: CheckSquare, color: '#22c55e', glowColor: 'rgba(34,197,94,0.3)'   },
  { id: 'mentions',    label: 'Mentions',      icon: Target,      color: '#3b82f6', glowColor: 'rgba(59,130,246,0.3)'  },
  { id: 'events',      label: 'Events',        icon: Calendar,    color: '#a855f7', glowColor: 'rgba(168,85,247,0.3)'  },
];

// ─── Skeleton Loading Block ────────────────────────────────────────────────
const SkeletonBlock = ({ width = '100%', height = 12, className = '' }) => (
  <div
    className={`rounded-lg animate-pulse bg-gradient-to-r from-white/[0.04] via-white/[0.08] to-white/[0.04] ${className}`}
    style={{ width, height }}
  />
);

// ─── Individual Tab Panel ──────────────────────────────────────────────────
const TabPanel = ({ items = [], emptyLabel, icon: Icon, color, glowColor, isChecklist = false }) => {
  const [checked, setChecked] = useState({});

  const toggle = (i) => setChecked((prev) => ({ ...prev, [i]: !prev[i] }));

  if (!items.length) {
    return (
      <div className="flex items-center gap-2 py-3 text-slate-500 text-xs italic select-none">
        <AlertCircle className="w-3.5 h-3.5 shrink-0" style={{ color }} />
        {emptyLabel}
      </div>
    );
  }

  return (
    <ul className="space-y-2 mt-1">
      {items.map((item, i) => (
        <li
          key={i}
          className={`group flex items-start gap-2.5 text-xs leading-relaxed transition-all duration-200 ${
            isChecklist && checked[i] ? 'opacity-40' : 'opacity-90 hover:opacity-100'
          }`}
        >
          {isChecklist ? (
            <button
              onClick={() => toggle(i)}
              className="mt-0.5 shrink-0 w-4 h-4 rounded border transition-all duration-200 flex items-center justify-center"
              style={{
                borderColor: checked[i] ? color : 'rgba(255,255,255,0.15)',
                backgroundColor: checked[i] ? color : 'transparent',
                boxShadow: checked[i] ? `0 0 8px ${glowColor}` : 'none'
              }}
            >
              {checked[i] && (
                <svg className="w-2.5 h-2.5 text-white" fill="none" viewBox="0 0 12 12" stroke="currentColor" strokeWidth={2.5}>
                  <path d="M2 6l3 3 5-5" />
                </svg>
              )}
            </button>
          ) : (
            <span
              className="mt-1 shrink-0 w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: color, boxShadow: `0 0 6px ${glowColor}` }}
            />
          )}
          <span className={`text-slate-300 ${isChecklist && checked[i] ? 'line-through text-slate-500' : ''}`}>
            {item}
          </span>
        </li>
      ))}
    </ul>
  );
};

// ─── Main GroupDigestCard Component ──────────────────────────────────────
const GroupDigestCard = ({ conversationId, isGroup }) => {
  const [activeTab, setActiveTab] = useState('highlights');
  const [isExpanded, setIsExpanded] = useState(true);
  const [showDevTools, setShowDevTools] = useState(false);

  const { getDigestForConv, markAsRead, regenerateDigest, dismissLocal, seedMockUnreads, isRegenerating } = useDigestStore();
  const digestState = getDigestForConv(conversationId);
  const { status, digest, unreadCount } = digestState;

  // ─── Handlers ───────────────────────────────────────────────────────
  const handleMarkRead = useCallback(async () => {
    if (!digest?.id) {
      dismissLocal(conversationId);
      return;
    }
    await markAsRead(digest.id, conversationId);
  }, [digest, conversationId, markAsRead, dismissLocal]);

  const handleRegenerate = useCallback(async () => {
    await regenerateDigest(conversationId);
  }, [conversationId, regenerateDigest]);

  const handleSeedMock = useCallback(async () => {
    setShowDevTools(false);
    await seedMockUnreads(conversationId);
  }, [conversationId, seedMockUnreads]);

  // ─── Render Guards ──────────────────────────────────────────────────
  if (!isGroup) return null;
  if (status === 'INACTIVE' || status === 'ERROR' || status === 'IDLE') return null;

  const isLoading = status === 'LOADING' || status === 'GENERATING';
  const isReady = status === 'READY' && !!digest;

  const activeTabConfig = TABS.find((t) => t.id === activeTab);

  return (
    <div className="digest-card-wrapper">
      {/* ── Main Card ─────────────────────────────────────────────────── */}
      <div className="digest-card">

        {/* ── Ambient glow layers ──────────────────────────────────── */}
        <div className="digest-glow-top-left" />
        <div className="digest-glow-bottom-right" />

        {/* ── Animated border shimmer ──────────────────────────────── */}
        <div className="digest-border-shimmer" />

        {/* ── HEADER ───────────────────────────────────────────────── */}
        <div className="digest-header">
          <div className="flex items-center gap-2.5 min-w-0">
            {/* Icon badge */}
            <div className="digest-icon-badge">
              <Sparkles className="w-3.5 h-3.5 text-amber-300" />
            </div>

            <div className="min-w-0">
              <div className="digest-title">
                <Zap className="w-3 h-3 text-amber-400 shrink-0" />
                While You Were Away
              </div>
              {!isLoading && unreadCount > 0 && (
                <div className="digest-subtitle">
                  <Clock className="w-2.5 h-2.5 shrink-0" />
                  {unreadCount} missed message{unreadCount !== 1 ? 's' : ''} summarized
                </div>
              )}
            </div>
          </div>

          {/* ── Control buttons ───────────────────────────────────── */}
          <div className="flex items-center gap-1 shrink-0">
            {/* Dev tools toggle */}
            <div className="relative">
              <button
                onClick={() => setShowDevTools((p) => !p)}
                title="Developer Playground"
                className="digest-btn-ghost text-slate-500 hover:text-purple-400"
              >
                <FlaskConical className="w-3.5 h-3.5" />
              </button>
              {showDevTools && (
                <div className="digest-devtools-popup">
                  <div className="text-[10px] font-bold text-purple-400 uppercase tracking-widest mb-2 flex items-center gap-1.5">
                    <FlaskConical className="w-3 h-3" />
                    Developer Playground
                  </div>
                  <button onClick={handleSeedMock} className="digest-devtools-btn">
                    🌱 Seed 25 mock unreads
                  </button>
                  <p className="text-[9px] text-slate-600 mt-2 leading-snug">
                    Injects realistic group messages into this conversation to simulate the digest trigger threshold (20+ unreads).
                  </p>
                </div>
              )}
            </div>

            {/* Regenerate */}
            <button
              onClick={handleRegenerate}
              disabled={isLoading || isRegenerating}
              title="Regenerate Summary"
              className="digest-btn-ghost text-slate-400 hover:text-cyan-400 disabled:opacity-30"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRegenerating ? 'animate-spin' : ''}`} />
            </button>

            {/* Collapse / Expand */}
            <button
              onClick={() => setIsExpanded((p) => !p)}
              title={isExpanded ? 'Collapse' : 'Expand'}
              className="digest-btn-ghost text-slate-400 hover:text-white"
            >
              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {/* Dismiss */}
            <button
              onClick={handleMarkRead}
              title="Mark as read & dismiss"
              className="digest-btn-ghost text-slate-400 hover:text-red-400"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* ── BODY (collapsible) ──────────────────────────────────────── */}
        {isExpanded && (
          <div className="digest-body">
            {/* ── LOADING SKELETON ─────────────────────────────────── */}
            {isLoading && (
              <div className="space-y-4 pt-1">
                <div className="flex items-center gap-2 py-2 px-3 rounded-lg bg-amber-500/5 border border-amber-500/15">
                  <Loader2 className="w-3.5 h-3.5 text-amber-400 animate-spin shrink-0" />
                  <span className="text-xs text-amber-300/80 font-medium">
                    AI Scribe is compiling your catch-up summary…
                  </span>
                </div>
                <SkeletonBlock height={14} width="80%" />
                <SkeletonBlock height={10} width="65%" />
                <SkeletonBlock height={10} width="90%" />
                <div className="flex gap-1.5 pt-1">
                  {TABS.map((t) => <SkeletonBlock key={t.id} height={26} width={80} className="rounded-lg" />)}
                </div>
              </div>
            )}

            {/* ── READY STATE ─────────────────────────────────────── */}
            {isReady && (
              <>
                {/* Summary paragraph */}
                <div className="digest-summary-block">
                  <div className="flex items-center gap-2 mb-2">
                    <MessageSquare className="w-3 h-3 text-amber-400 shrink-0" />
                    <span className="text-[10px] font-bold text-amber-400/70 uppercase tracking-widest">30-second summary</span>
                  </div>
                  <p className="text-sm text-slate-200 leading-relaxed font-light">
                    {digest.summaryText}
                  </p>
                </div>

                {/* Tab selector */}
                <div className="digest-tab-bar">
                  {TABS.map((tab) => {
                    const Icon = tab.icon;
                    const isActive = activeTab === tab.id;
                    // Compute count badge
                    const count = {
                      highlights: digest.importantMessages?.length,
                      actions:    digest.actionItems?.length,
                      mentions:   digest.mentions?.length,
                      events:     digest.upcomingEvents?.length
                    }[tab.id] || 0;

                    return (
                      <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={`digest-tab ${isActive ? 'digest-tab-active' : ''}`}
                        style={isActive ? {
                          borderColor: tab.color,
                          color: tab.color,
                          boxShadow: `0 0 12px ${tab.glowColor}, inset 0 0 8px ${tab.glowColor}`
                        } : {}}
                      >
                        <Icon className="w-3 h-3 shrink-0" />
                        <span className="truncate">{tab.label}</span>
                        {count > 0 && (
                          <span
                            className="digest-tab-badge"
                            style={{ backgroundColor: isActive ? tab.color : 'rgba(255,255,255,0.08)' }}
                          >
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Active Tab Content */}
                <div className="pt-1">
                  {activeTab === 'highlights' && (
                    <TabPanel
                      items={digest.importantMessages}
                      emptyLabel="No major highlights detected in missed messages."
                      icon={Bell}
                      color={activeTabConfig?.color}
                      glowColor={activeTabConfig?.glowColor}
                    />
                  )}
                  {activeTab === 'actions' && (
                    <TabPanel
                      items={digest.actionItems}
                      emptyLabel="No action items assigned while you were away."
                      icon={CheckSquare}
                      color={activeTabConfig?.color}
                      glowColor={activeTabConfig?.glowColor}
                      isChecklist
                    />
                  )}
                  {activeTab === 'mentions' && (
                    <TabPanel
                      items={digest.mentions}
                      emptyLabel="No direct mentions or questions addressed to you."
                      icon={Target}
                      color={activeTabConfig?.color}
                      glowColor={activeTabConfig?.glowColor}
                    />
                  )}
                  {activeTab === 'events' && (
                    <TabPanel
                      items={digest.upcomingEvents}
                      emptyLabel="No upcoming events or deadlines detected."
                      icon={Calendar}
                      color={activeTabConfig?.color}
                      glowColor={activeTabConfig?.glowColor}
                    />
                  )}
                </div>

                {/* Footer action bar */}
                <div className="digest-footer">
                  <button
                    onClick={handleMarkRead}
                    className="digest-read-btn"
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                    Mark as read
                  </button>
                  <button
                    onClick={handleRegenerate}
                    disabled={isRegenerating}
                    className="digest-regen-btn"
                  >
                    {isRegenerating ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    Regenerate
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default GroupDigestCard;
