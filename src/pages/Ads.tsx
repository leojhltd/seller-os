import { Fragment, useEffect, useState } from 'react';
import StatusBadge from '@/components/StatusBadge';
import { fmtCurrency, fmtPercent, fmtNumber } from '@/utils/format';
import { Sparkles, Download, RefreshCw, CheckCircle2, AlertTriangle, ArrowUpDown, Loader2, PauseCircle, PlayCircle, Archive, DollarSign, X, Check, ChevronDown } from 'lucide-react';
import { adsApi, storesApi, type AdsResp, type Campaign, type AdKeyword, type AdSearchTerm, type StoreItem } from '@/lib/api';
import { useAuthStore } from '@/store/auth';
import { useNavigate } from 'react-router-dom';
import { useStoresStore } from '@/store/stores';

// 操作结果提示
interface ActionMsg { ok: boolean; text: string; at: number }

// 预算效果预估：把日预算按该活动历史 CPC / CVR / 客单价换算成预期指标
function estimateBudget(c: Campaign, budget: number) {
  const cpc = c.cpc > 0 ? c.cpc : 0;
  const cvrPct = c.cvr > 0 ? c.cvr : 0; // CVR 为百分数（4.17 表示 4.17%）
  const aov = c.orders > 0 ? c.sales / c.orders : 0;
  const clicks = cpc > 0 ? budget / cpc : 0;
  const orders = clicks * (cvrPct / 100);
  const sales = orders * aov;
  const acos = sales > 0 ? (budget / sales) * 100 : 0;
  return {
    clicks,
    orders,
    sales,
    acos,
    cpc,
    cvrPct,
    aov,
    valid: cpc > 0,
    // 预算翻倍以上时线性外推会偏乐观，给个提示
    saturated: c.spend > 0 && budget > c.spend * 2,
  };
}

export default function Ads() {
  const can = useAuthStore((s) => s.can);
  const navigate = useNavigate();
  const currentStoreId = useStoresStore((s) => s.currentStoreId);
  const [tab, setTab] = useState<'SP' | 'SB' | 'SD'>('SP');
  const [data, setData] = useState<AdsResp | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMsg, setSyncMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [currentStore, setCurrentStore] = useState<StoreItem | null>(null);

  // 活动行操作状态
  const [busyIds, setBusyIds] = useState<Record<string, boolean>>({});
  const [editingBudgetId, setEditingBudgetId] = useState<string | null>(null);
  const [budgetDraft, setBudgetDraft] = useState<string>('');
  const [actionMsg, setActionMsg] = useState<ActionMsg | null>(null);

  // 关键词/定向竞价（展开行）
  const [expandedCampaignId, setExpandedCampaignId] = useState<string | null>(null);
  const [keywordsByCampaign, setKeywordsByCampaign] = useState<Record<string, AdKeyword[]>>({});
  const [kwLoading, setKwLoading] = useState<Record<string, boolean>>({});
  const [editingBidId, setEditingBidId] = useState<string | null>(null);
  const [bidDraft, setBidDraft] = useState<string>('');

  // 客户搜索词 + 自定义添加关键词
  const [searchTermsByCampaign, setSearchTermsByCampaign] = useState<Record<string, AdSearchTerm[]>>({});
  const [addFor, setAddFor] = useState<string | null>(null); // 正在添加关键词的 campaignId
  const [newText, setNewText] = useState('');
  const [newMatch, setNewMatch] = useState('exact');
  const [newBid, setNewBid] = useState('0.50');
  const [adding, setAdding] = useState(false);

  // 库存联动结果（后端在读取列表时自动执行守护）
  const [guardInfo, setGuardInfo] = useState<AdsResp['inventoryGuard'] | null>(null);

  // 读取当前店铺的 Ads API 凭证状态 + 上次同步时间
  useEffect(() => {
    storesApi.mine().then((list) => {
      setCurrentStore(list.find((s) => s.id === currentStoreId) || null);
    }).catch(() => {});
  }, [currentStoreId]);

  useEffect(() => {
    adsApi.list(tab).then((d) => {
      setData(d);
      setGuardInfo(d.inventoryGuard ?? null);
    }).catch(() => setData(null));
  }, [tab]);

  async function handleSync() {
    setSyncing(true);
    setSyncMsg(null);
    try {
      const r = await adsApi.sync();
      const t = r.data;
      const parts: string[] = [];
      if (t?.campaignTypes) parts.push(`SP ${t.campaignTypes.SP} / SB ${t.campaignTypes.SB} / SD ${t.campaignTypes.SD}`);
      parts.push(`共更新 ${t?.updated ?? 0} 条`);
      if (t?.skippedNoSummary) parts.push(`${t.skippedNoSummary} 条 summary 跳过`);
      if (t?.errors?.length) parts.push(`${t.errors.length} 个端点失败`);
      setSyncMsg({ ok: true, text: parts.join(' · ') });
      // 拉完自动刷新当前 tab
      await adsApi.list(tab).then(setData).catch(() => {});
      // 刷新当前店铺的 adsLastSyncedAt
      const mine = await storesApi.mine();
      const cur = mine.find((s) => s.id === currentStoreId);
      if (cur) setCurrentStore(cur);
    } catch (e: any) {
      setSyncMsg({ ok: false, text: e.message || '同步失败' });
    } finally {
      setSyncing(false);
    }
  }

  const hasAdsCred = !!currentStore?.hasAdsCredentials;
  const needsConfig = !hasAdsCred;

  // —— 活动行操作 ——
  function flashMsg(ok: boolean, text: string) {
    setActionMsg({ ok, text, at: Date.now() });
    setTimeout(() => {
      setActionMsg((m) => (m && Date.now() - m.at >= 1400 ? null : m));
    }, 1500);
  }

  function optimisticUpdate(id: string, patch: Partial<Campaign>) {
    setData((d) => {
      if (!d) return d;
      return { ...d, list: d.list.map((c) => (c.id === id ? { ...c, ...patch } : c)) };
    });
  }

  async function toggleState(c: Campaign) {
    if (busyIds[c.id] || c.status === 'archived') return;
    const nextState: 'enabled' | 'paused' = c.status === 'enabled' ? 'paused' : 'enabled';
    setBusyIds((s) => ({ ...s, [c.id]: true }));
    optimisticUpdate(c.id, { status: nextState }); // 乐观更新
    try {
      const r = await adsApi.updateCampaign(c.id, { state: nextState });
      flashMsg(true, `${c.name} ${nextState === 'enabled' ? '已启用' : '已暂停'}${r?.mode === 'amazon' ? '' : '（演示模式）'}`);
    } catch (e: any) {
      optimisticUpdate(c.id, { status: c.status }); // 回滚
      flashMsg(false, e.message || '操作失败');
    } finally {
      setBusyIds((s) => ({ ...s, [c.id]: false }));
    }
  }

  async function saveBudget(c: Campaign) {
    const v = parseFloat(budgetDraft);
    if (isNaN(v) || v < 0 || v > 100000) { flashMsg(false, '预算需要 0–100000 的数字'); return; }
    setBusyIds((s) => ({ ...s, [c.id]: true }));
    setEditingBudgetId(null);
    optimisticUpdate(c.id, { budget: v });
    try {
      const r = await adsApi.updateCampaign(c.id, { dailyBudget: v });
      flashMsg(true, `${c.name} 预算调整为 $${v}${r?.mode === 'amazon' ? '' : '（演示模式）'}`);
    } catch (e: any) {
      optimisticUpdate(c.id, { budget: c.budget });
      flashMsg(false, e.message || '操作失败');
    } finally {
      setBusyIds((s) => ({ ...s, [c.id]: false }));
    }
  }

  async function archiveCampaign(c: Campaign) {
    if (busyIds[c.id] || c.status === 'archived') return;
    if (!confirm(`确认归档「${c.name}」？归档后 Amazon 侧将停止投放。`)) return;
    setBusyIds((s) => ({ ...s, [c.id]: true }));
    optimisticUpdate(c.id, { status: 'archived' });
    try {
      const r = await adsApi.updateCampaign(c.id, { state: 'archived' });
      flashMsg(true, `${c.name} 已归档${r?.mode === 'amazon' ? '' : '（演示模式）'}`);
    } catch (e: any) {
      optimisticUpdate(c.id, { status: c.status });
      flashMsg(false, e.message || '操作失败');
    } finally {
      setBusyIds((s) => ({ ...s, [c.id]: false }));
    }
  }

  // —— 关键词 / 定向竞价 ——
  async function toggleExpand(c: Campaign) {
    if (expandedCampaignId === c.id) {
      setExpandedCampaignId(null);
      return;
    }
    setExpandedCampaignId(c.id);
    if (keywordsByCampaign[c.id] && searchTermsByCampaign[c.id]) return; // 已加载过就不重复拉
    setKwLoading((s) => ({ ...s, [c.id]: true }));
    try {
      // 关键词 + 客户搜索词一起拉
      const [kw, st] = await Promise.all([adsApi.keywords(c.id), adsApi.searchTerms(c.id)]);
      setKeywordsByCampaign((m) => ({ ...m, [c.id]: kw.list }));
      setSearchTermsByCampaign((m) => ({ ...m, [c.id]: st.list }));
    } catch (e: any) {
      flashMsg(false, e.message || '关键词加载失败');
      setExpandedCampaignId(null);
    } finally {
      setKwLoading((s) => ({ ...s, [c.id]: false }));
    }
  }

  function optimisticKeywordBid(campaignId: string, keywordId: string, bid: number) {
    setKeywordsByCampaign((m) => {
      const list = m[campaignId];
      if (!list) return m;
      return { ...m, [campaignId]: list.map((k) => (k.id === keywordId ? { ...k, bid } : k)) };
    });
  }

  async function saveBid(c: Campaign, kw: AdKeyword) {
    const v = parseFloat(bidDraft);
    if (isNaN(v) || v < 0.02 || v > 100) {
      flashMsg(false, '竞价需要 0.02–100 的数字');
      return;
    }
    setEditingBidId(null);
    optimisticKeywordBid(c.id, kw.id, v); // 乐观更新
    try {
      const r = await adsApi.updateKeyword(kw.id, { bid: v });
      flashMsg(true, `「${kw.text}」竞价调整为 $${v.toFixed(2)}${r?.mode === 'amazon' ? '' : '（演示模式）'}`);
    } catch (e: any) {
      optimisticKeywordBid(c.id, kw.id, kw.bid); // 回滚
      flashMsg(false, e.message || '操作失败');
    }
  }

  // 关键词快速禁用 / 启用
  async function toggleKeywordStatus(c: Campaign, kw: AdKeyword) {
    const next: 'enabled' | 'disabled' = kw.status === 'enabled' ? 'disabled' : 'enabled';
    const patchLocal = (status: string) =>
      setKeywordsByCampaign((m) => ({
        ...m,
        [c.id]: (m[c.id] ?? []).map((k) => (k.id === kw.id ? { ...k, status } : k)),
      }));
    patchLocal(next); // 乐观更新
    try {
      const r = await adsApi.updateKeyword(kw.id, { status: next });
      flashMsg(true, `「${kw.text}」已${next === 'enabled' ? '启用' : '禁用'}${r?.mode === 'amazon' ? '' : '（演示模式）'}`);
    } catch (e: any) {
      patchLocal(kw.status); // 回滚
      flashMsg(false, e.message || '操作失败');
    }
  }

  // 打开自定义添加表单（可选预填搜索词）
  function openAddForm(c: Campaign, presetText = '') {
    setAddFor(c.id);
    setNewText(presetText);
    setNewMatch('exact');
    setNewBid('0.50');
    setEditingBidId(null);
  }

  async function addKeyword(c: Campaign) {
    const text = newText.trim();
    const bid = parseFloat(newBid);
    if (!text) { flashMsg(false, '请输入关键词'); return; }
    if (isNaN(bid) || bid < 0.02 || bid > 100) { flashMsg(false, '竞价需要 0.02–100 的数字'); return; }
    setAdding(true);
    try {
      const r = await adsApi.createKeyword({ campaignId: c.id, text, matchType: newMatch, bid });
      setKeywordsByCampaign((m) => ({ ...m, [c.id]: [r.keyword, ...(m[c.id] ?? [])] }));
      setAddFor(null);
      flashMsg(true, `已添加关键词「${text}」${r?.mode === 'amazon' ? '' : '（演示模式）'}`);
    } catch (e: any) {
      flashMsg(false, e.message || '添加失败');
    } finally {
      setAdding(false);
    }
  }

  const list = data?.list ?? [];
  const totals = data?.totals ?? {
    spend: 0, sales: 0, orders: 0, clicks: 0, impressions: 0, weightedAcos: 0,
  };
  if (totals.sales === 0 && totals.spend === 0) {
    totals.spend = list.reduce((s, a) => s + a.spend, 0);
    totals.sales = list.reduce((s, a) => s + a.sales, 0);
    totals.orders = list.reduce((s, a) => s + a.orders, 0);
    totals.clicks = list.reduce((s, a) => s + a.clicks, 0);
    totals.impressions = list.reduce((s, a) => s + a.impressions, 0);
    totals.weightedAcos = totals.sales > 0 ? +(totals.spend / totals.sales * 100).toFixed(1) : 0;
  }

  const totalAcos = totals.weightedAcos;

  return (
    <div className="p-4 md:p-6 space-y-5 page-bg">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-xl font-semibold text-text-primary">广告管理</h2>
          <p className="text-xs text-text-muted mt-1">
            今日 · {fmtCurrency(totals.spend)} 花费 · ACOS {fmtPercent(totalAcos)}
            {currentStore?.adsLastSyncedAt && <span className="ml-2 mono">· 上次同步 {new Date(currentStore.adsLastSyncedAt).toLocaleString()}</span>}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {needsConfig ? (
            <button
              className="btn-ghost inline-flex items-center gap-1.5 text-xs text-amber border border-amber/30 hover:bg-amber/10"
              onClick={() => navigate('/settings/stores')}
              title="前往店铺管理配置 Ads API 凭证"
            >
              <AlertTriangle size={13} /> 未配置 Ads API
            </button>
          ) : (
            <button
              className="btn-ghost border border-border inline-flex items-center gap-1.5 text-xs disabled:opacity-60 disabled:cursor-not-allowed"
              disabled={syncing}
              onClick={handleSync}
              title="从 Amazon Ads API 拉取最新 Campaigns + Summary 覆盖本地数据"
            >
              {syncing ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
              {syncing ? '同步中…' : '从 Amazon 同步'}
            </button>
          )}
          <button className="btn-ghost border border-border disabled:opacity-50 disabled:cursor-not-allowed" disabled title="导出报告功能开发中">
            <Download size={14} /> 导出报告
          </button>
          {can('ads:diagnose') && (
            <button className="btn-primary" onClick={() => navigate('/skills/sk-001')}>
              <Sparkles size={16} strokeWidth={2} /> 启动 ACOS 诊断 Skill
            </button>
          )}
        </div>
      </div>

      {syncMsg && (
        <div className={`flex items-center gap-1.5 text-xs rounded px-3 py-2 border ${
          syncMsg.ok ? 'text-emerald bg-emerald/10 border-emerald/20' : 'text-rose bg-rose/10 border-rose/20'
        }`}>
          {syncMsg.ok ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />} {syncMsg.text}
        </div>
      )}

      {actionMsg && (
        <div
          key={actionMsg.at}
          className={`flex items-center gap-1.5 text-xs rounded px-3 py-2 border fade-in-up ${
            actionMsg.ok ? 'text-emerald bg-emerald/10 border-emerald/20' : 'text-rose bg-rose/10 border-rose/20'
          }`}
        >
          {actionMsg.ok ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />} {actionMsg.text}
        </div>
      )}

      {guardInfo && guardInfo.restrictedCampaigns.length > 0 && (
        <div className="flex items-start gap-2 text-xs rounded px-3 py-2 border text-amber bg-amber/10 border-amber/20">
          <AlertTriangle size={13} className="mt-0.5 shrink-0" />
          <span>
            库存守护：{guardInfo.restrictedCampaigns.map((p) => `${p.name}（可售库存 ${p.stock}）`).join('、')}
            因可售库存 ≤ 1 已自动暂停并关闭全部关键词竞价{guardInfo.disabledKeywords > 0 ? `（本次禁用 ${guardInfo.disabledKeywords} 个）` : ''}。补货后可手动重新启用。
          </span>
        </div>
      )}

      {needsConfig && (
        <div className="card p-5 border-amber/30 bg-amber/5">
          <div className="flex items-start gap-3">
            <AlertTriangle size={18} className="text-amber shrink-0 mt-0.5" />
            <div className="flex-1">
              <div className="text-sm font-medium text-amber">当前店铺尚未配置 Amazon Ads API 凭证</div>
              <p className="text-xs text-text-muted mt-1">
                广告数据目前是本地演示数据。配置后可以从 Amazon 拉取真实 Campaigns + Performance。
                广告 API 需要独立的 refresh token（带 ads scope，前缀通常是 Atzr）和 Advertiser ID。
              </p>
              <button
                onClick={() => navigate('/settings/stores')}
                className="btn-ghost mt-3 border border-amber/40 text-amber text-xs"
              >前往店铺管理 → 配置 Ads API</button>
            </div>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-1 p-1 rounded-md bg-bg-3 border border-border w-fit">
        {(['SP', 'SB', 'SD'] as const).map((t) => {
          return (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`px-4 py-1.5 text-sm rounded transition-colors ${
                tab === t ? 'bg-bg-4 text-amber font-medium' : 'text-text-muted hover:text-text-secondary'
              }`}
            >
              {t}
            </button>
          );
        })}
      </div>

      {/* 汇总条 */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[
          { label: '总花费', value: fmtCurrency(totals.spend), color: 'text-text-primary' },
          { label: '总销售', value: fmtCurrency(totals.sales), color: 'text-text-primary' },
          { label: '总订单', value: fmtNumber(totals.orders), color: 'text-text-primary' },
          { label: '总点击', value: fmtNumber(totals.clicks), color: 'text-text-primary' },
          { label: '加权 ACOS', value: fmtPercent(totalAcos), color: totalAcos > 15 ? 'text-rose' : 'text-emerald' },
        ].map((m) => (
          <div key={m.label} className="card p-4">
            <div className="text-[11px] text-text-muted uppercase tracking-wider">{m.label}</div>
            <div className={`mono text-xl font-semibold mt-1.5 ${m.color}`}>{m.value}</div>
          </div>
        ))}
      </div>

      {/* 表格 */}
      <div className="card overflow-hidden">
        <div className="table-scroll">
        <table className="w-full text-sm min-w-[1080px]">
          <thead>
            <tr className="border-b border-border text-[11px] text-text-muted uppercase tracking-wider">
              <th className="px-4 py-3 text-left font-medium">活动名称</th>
              <th className="px-3 py-3 text-left font-medium">状态</th>
              <th className="px-3 py-3 text-right font-medium">预算</th>
              <th className="px-3 py-3 text-right font-medium">花费</th>
              <th className="px-3 py-3 text-right font-medium">销售</th>
              <th className="px-3 py-3 text-right font-medium">订单</th>
              <th className="px-3 py-3 text-right font-medium">点击</th>
              <th className="px-3 py-3 text-right font-medium">CTR</th>
              <th className="px-3 py-3 text-right font-medium">CVR</th>
              <th className="px-3 py-3 text-right font-medium">CPC</th>
              <th className="px-3 py-3 text-right font-medium">ACOS</th>
              <th className="px-3 py-3 text-right font-medium">ROAS</th>
              <th className="px-3 py-3 text-center font-medium w-[140px]">操作</th>
            </tr>
          </thead>
          <tbody>
            {list.length === 0 && (
              <tr>
                <td colSpan={13} className="px-4 py-10 text-center text-xs text-text-muted">暂无广告活动数据</td>
              </tr>
            )}
            {list.map((c) => {
              const acosBad = c.acos > 15;
              const busy = busyIds[c.id];
              const editingBudget = editingBudgetId === c.id;
              const isArchived = c.status === 'archived';
              // 编辑态下按输入值实时推算预算效果
              const estDraft = editingBudget ? parseFloat(budgetDraft) : NaN;
              const est = editingBudget && !isNaN(estDraft) && estDraft >= 0 ? estimateBudget(c, estDraft) : null;
              const estBase = est ? estimateBudget(c, c.budget) : null;
              const expanded = expandedCampaignId === c.id;
              return (
                <Fragment key={c.id}>
                <tr className={`border-b border-border/60 hover:bg-bg-3/40 ${acosBad ? 'bg-rose/5' : ''}`}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <span className="chip mono">{c.type}</span>
                      <span className="text-text-primary font-medium">{c.name}</span>
                    </div>
                  </td>
                  <td className="px-3 py-3"><StatusBadge status={c.status} /></td>
                  <td className="px-3 py-3 text-right mono text-text-secondary">
                    {editingBudget ? (
                      <div className="flex items-center justify-end gap-1">
                        <span className="text-xs text-text-muted">$</span>
                        <input
                          value={budgetDraft}
                          onChange={(e) => setBudgetDraft(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') saveBudget(c); if (e.key === 'Escape') setEditingBudgetId(null); }}
                          className="w-20 px-1 py-0.5 text-right mono text-xs bg-bg-3 border border-amber/40 rounded focus:outline-none focus:border-amber"
                          autoFocus
                        />
                        <button onClick={() => saveBudget(c)} className="p-1 rounded hover:bg-emerald/10 text-emerald"><Check size={13} /></button>
                        <button onClick={() => setEditingBudgetId(null)} className="p-1 rounded hover:bg-rose/10 text-rose"><X size={13} /></button>
                      </div>
                    ) : (
                      <span
                        className={`cursor-pointer hover:text-amber ${busy ? 'opacity-50' : ''}`}
                        onClick={() => { setBudgetDraft(String(c.budget)); setEditingBudgetId(c.id); }}
                        title="点击修改预算"
                      >${c.budget}</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right mono text-text-primary">{fmtCurrency(c.spend)}</td>
                  <td className="px-3 py-3 text-right mono text-text-primary">{fmtCurrency(c.sales)}</td>
                  <td className="px-3 py-3 text-right mono text-text-secondary">{c.orders}</td>
                  <td className="px-3 py-3 text-right mono text-text-secondary">{fmtNumber(c.clicks)}</td>
                  <td className="px-3 py-3 text-right mono text-text-secondary">{fmtPercent(c.ctr)}</td>
                  <td className="px-3 py-3 text-right mono text-text-secondary">{fmtPercent(c.cvr)}</td>
                  <td className="px-3 py-3 text-right mono text-text-secondary">${c.cpc.toFixed(2)}</td>
                  <td className={`px-3 py-3 text-right mono font-semibold ${acosBad ? 'text-rose' : 'text-emerald'}`}>
                    {c.sales > 0 ? fmtPercent(c.acos) : '—'}
                  </td>
                  <td className="px-3 py-3 text-right mono text-amber font-medium">
                    {c.roas > 0 ? c.roas.toFixed(1) + 'x' : '—'}
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center justify-center gap-1">
                      {/* 展开关键词 / 定向，调单次点击竞价 */}
                      <button
                        onClick={() => toggleExpand(c)}
                        className="p-1.5 rounded hover:bg-bg-3 text-text-muted transition-colors"
                        title={expanded ? '收起关键词' : '查看关键词 / 调竞价'}
                      >
                        <ChevronDown size={15} className={`transition-transform ${expanded ? 'rotate-180' : ''}`} />
                      </button>
                      {busy ? (
                        <Loader2 size={14} className="animate-spin text-amber" />
                      ) : (
                        <>
                          {/* 暂停 / 启用 toggle（归档态禁用） */}
                          <button
                            disabled={isArchived}
                            onClick={() => toggleState(c)}
                            className={`p-1.5 rounded transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
                              c.status === 'enabled' ? 'hover:bg-amber/15 text-amber' : 'hover:bg-emerald/15 text-emerald'
                            }`}
                            title={c.status === 'enabled' ? '暂停' : c.status === 'paused' ? '启用' : '已归档'}
                          >
                            {c.status === 'enabled' ? <PauseCircle size={15} /> : <PlayCircle size={15} />}
                          </button>
                          {/* 改预算 */}
                          <button
                            onClick={() => { setBudgetDraft(String(c.budget)); setEditingBudgetId(c.id); }}
                            className="p-1.5 rounded hover:bg-sky/15 text-sky transition-colors"
                            title="调整预算"
                          >
                            <DollarSign size={14} />
                          </button>
                          {/* 归档（已归档禁用） */}
                          <button
                            disabled={isArchived}
                            onClick={() => archiveCampaign(c)}
                            className="p-1.5 rounded hover:bg-rose/15 text-rose transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                            title={isArchived ? '已归档' : '归档'}
                          >
                            <Archive size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
                {est && est.valid && (
                  <tr className="border-b border-border/60 bg-bg-3/30">
                    <td colSpan={13} className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
                        <span className="text-text-muted">
                          按历史 CPC <span className="mono text-text-secondary">${est.cpc.toFixed(2)}</span>
                          {' · '}CVR <span className="mono text-text-secondary">{est.cvrPct.toFixed(2)}%</span>
                          {est.aov > 0 && (
                            <>
                              {' · '}客单价 <span className="mono text-text-secondary">${est.aov.toFixed(2)}</span>
                            </>
                          )}
                          {' 推算'}
                        </span>
                        <span className="text-text-muted">
                          预计点击 <b className="mono text-text-primary">~{Math.round(est.clicks)}</b>
                        </span>
                        <span className="text-text-muted">
                          预计订单 <b className="mono text-text-primary">~{est.orders.toFixed(1)}</b>
                        </span>
                        <span className="text-text-muted">
                          预计销售额 <b className="mono text-text-primary">~${est.sales.toFixed(0)}</b>
                        </span>
                        <span className="text-text-muted">
                          预计 ACOS{' '}
                          <b className={`mono ${est.acos > 15 ? 'text-rose' : 'text-emerald'}`}>
                            {est.acos > 0 ? `~${est.acos.toFixed(1)}%` : '—'}
                          </b>
                        </span>
                        {estBase && estBase.valid && !isNaN(estDraft) && estDraft !== c.budget && (
                          <span className="text-text-secondary">
                            较当前 ${c.budget}：
                            订单 {est.orders - estBase.orders >= 0 ? '+' : ''}
                            {(est.orders - estBase.orders).toFixed(1)}，
                            销售额 {est.sales - estBase.sales >= 0 ? '+' : ''}
                            ${(est.sales - estBase.sales).toFixed(0)}
                          </span>
                        )}
                        {est.aov === 0 && (
                          <span className="text-amber">该活动暂无转化历史，订单/销售额预估为 0</span>
                        )}
                        {est.saturated && (
                          <span className="text-amber flex items-center gap-1">
                            <AlertTriangle size={12} /> 预算超过历史花费 2 倍，实际效果通常低于线性推算
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
                {expanded && (
                  <tr className="border-b border-border/60 bg-bg-2/60">
                    <td colSpan={13} className="px-4 py-3">
                      {kwLoading[c.id] ? (
                        <div className="flex items-center gap-2 text-xs text-text-muted">
                          <Loader2 size={13} className="animate-spin" /> 加载关键词…
                        </div>
                      ) : (keywordsByCampaign[c.id]?.length ?? 0) === 0 ? (
                        <div className="text-xs text-text-muted">该活动暂无关键词 / 定向数据</div>
                      ) : (
                        <div className="space-y-4">
                          <div>
                            <div className="flex items-center justify-between mb-2">
                              <span className="text-[11px] text-text-muted uppercase tracking-wider">
                                投放关键词 / 定向 · 点击竞价可修改
                              </span>
                              <button
                                onClick={() => (addFor === c.id ? setAddFor(null) : openAddForm(c))}
                                className="text-[11px] px-2 py-0.5 rounded border border-border/60 text-text-secondary hover:text-amber hover:border-amber/40 transition-colors"
                              >
                                {addFor === c.id ? '取消' : '+ 添加关键字'}
                              </button>
                            </div>
                            {addFor === c.id && (
                              <div className="flex flex-wrap items-center gap-2 mb-2 p-2 rounded bg-bg-3/60 border border-border/60">
                                <input
                                  value={newText}
                                  onChange={(e) => setNewText(e.target.value)}
                                  onKeyDown={(e) => { if (e.key === 'Enter') addKeyword(c); }}
                                  placeholder="输入要添加的关键词"
                                  className="flex-1 min-w-[160px] px-2 py-1 text-xs bg-bg-2 border border-border/60 rounded focus:outline-none focus:border-amber"
                                  autoFocus
                                />
                                <select
                                  value={newMatch}
                                  onChange={(e) => setNewMatch(e.target.value)}
                                  className="px-2 py-1 text-xs bg-bg-2 border border-border/60 rounded focus:outline-none focus:border-amber"
                                >
                                  <option value="exact">精确</option>
                                  <option value="phrase">词组</option>
                                  <option value="broad">广泛</option>
                                </select>
                                <div className="flex items-center gap-1 text-xs">
                                  <span className="text-text-muted">$</span>
                                  <input
                                    value={newBid}
                                    onChange={(e) => setNewBid(e.target.value)}
                                    onKeyDown={(e) => { if (e.key === 'Enter') addKeyword(c); }}
                                    className="w-16 px-2 py-1 text-right mono text-xs bg-bg-2 border border-border/60 rounded focus:outline-none focus:border-amber"
                                  />
                                </div>
                                <button
                                  onClick={() => addKeyword(c)}
                                  disabled={adding}
                                  className="px-2.5 py-1 text-xs rounded bg-emerald/15 text-emerald hover:bg-emerald/25 disabled:opacity-50"
                                >
                                  {adding ? '添加中…' : '添加'}
                                </button>
                              </div>
                            )}
                            <table className="w-full text-xs">
                            <thead>
                              <tr className="text-text-muted border-b border-border/60">
                                <th className="py-1.5 pr-3 text-left font-medium">关键词 / 定向</th>
                                <th className="py-1.5 px-2 text-left font-medium">匹配</th>
                                <th className="py-1.5 px-2 text-right font-medium">竞价</th>
                                <th className="py-1.5 px-2 text-right font-medium">建议</th>
                                <th className="py-1.5 px-2 text-right font-medium">点击</th>
                                <th className="py-1.5 px-2 text-right font-medium">花费</th>
                                <th className="py-1.5 px-2 text-right font-medium">订单</th>
                                <th className="py-1.5 pl-2 text-right font-medium">ACOS</th>
                                <th className="py-1.5 pl-2 text-right font-medium">状态</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(keywordsByCampaign[c.id] ?? []).map((kw) => {
                                const editingBid = editingBidId === kw.id;
                                return (
                                  <tr key={kw.id} className={`border-b border-border/40 last:border-0 ${kw.status === 'disabled' ? 'opacity-50' : ''}`}>
                                    <td className="py-1.5 pr-3 text-text-primary">{kw.text}</td>
                                    <td className="py-1.5 px-2">
                                      <span className="chip mono text-[10px]">{kw.matchType}</span>
                                    </td>
                                    <td className="py-1.5 px-2 text-right mono">
                                      {editingBid ? (
                                        <div className="flex items-center justify-end gap-1">
                                          <span className="text-text-muted">$</span>
                                          <input
                                            value={bidDraft}
                                            onChange={(e) => setBidDraft(e.target.value)}
                                            onKeyDown={(e) => { if (e.key === 'Enter') saveBid(c, kw); if (e.key === 'Escape') setEditingBidId(null); }}
                                            className="w-16 px-1 py-0.5 text-right mono text-xs bg-bg-3 border border-amber/40 rounded focus:outline-none focus:border-amber"
                                            autoFocus
                                          />
                                          <button onClick={() => saveBid(c, kw)} className="p-0.5 rounded hover:bg-emerald/10 text-emerald"><Check size={12} /></button>
                                          <button onClick={() => setEditingBidId(null)} className="p-0.5 rounded hover:bg-rose/10 text-rose"><X size={12} /></button>
                                        </div>
                                      ) : (
                                        <span
                                          className="cursor-pointer hover:text-amber"
                                          onClick={() => { setBidDraft(kw.bid.toFixed(2)); setEditingBidId(kw.id); }}
                                          title="点击修改竞价"
                                        >
                                          ${kw.bid.toFixed(2)}
                                        </span>
                                      )}
                                    </td>
                                    <td className="py-1.5 px-2 text-right mono text-text-muted">${kw.suggestedBid.toFixed(2)}</td>
                                    <td className="py-1.5 px-2 text-right mono text-text-secondary">{kw.clicks}</td>
                                    <td className="py-1.5 px-2 text-right mono text-text-secondary">{fmtCurrency(kw.spend)}</td>
                                    <td className="py-1.5 px-2 text-right mono text-text-secondary">{kw.orders}</td>
                                    <td className={`py-1.5 pl-2 text-right mono ${kw.acos > 15 ? 'text-rose' : 'text-emerald'}`}>
                                      {kw.sales > 0 ? fmtPercent(kw.acos) : '—'}
                                    </td>
                                    <td className="py-1.5 pl-2 text-right">
                                      <button
                                        onClick={() => toggleKeywordStatus(c, kw)}
                                        className={`text-[11px] px-1.5 py-0.5 rounded border transition-colors ${
                                          kw.status === 'enabled'
                                            ? 'border-border/60 text-text-muted hover:text-amber hover:border-amber/40'
                                            : 'border-emerald/40 text-emerald hover:bg-emerald/10'
                                        }`}
                                      >
                                        {kw.status === 'enabled' ? '禁用' : '启用'}
                                      </button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                          </div>

                          {/* 客户实际搜索词 */}
                          <div>
                            <div className="text-[11px] text-text-muted mb-2 uppercase tracking-wider">
                              客户搜索词（近 30 天）· 可一键添加为关键词
                            </div>
                            {(searchTermsByCampaign[c.id]?.length ?? 0) === 0 ? (
                              <div className="text-xs text-text-muted">暂无客户搜索词数据</div>
                            ) : (
                              <table className="w-full text-xs">
                                <thead>
                                  <tr className="text-text-muted border-b border-border/60">
                                    <th className="py-1.5 pr-3 text-left font-medium">客户搜索词</th>
                                    <th className="py-1.5 px-2 text-left font-medium">触发词</th>
                                    <th className="py-1.5 px-2 text-right font-medium">点击</th>
                                    <th className="py-1.5 px-2 text-right font-medium">花费</th>
                                    <th className="py-1.5 px-2 text-right font-medium">订单</th>
                                    <th className="py-1.5 px-2 text-right font-medium">ACOS</th>
                                    <th className="py-1.5 pl-2 text-right font-medium">操作</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {(searchTermsByCampaign[c.id] ?? []).map((t) => (
                                    <tr key={t.id} className="border-b border-border/40 last:border-0">
                                      <td className="py-1.5 pr-3 text-text-primary">{t.term}</td>
                                      <td className="py-1.5 px-2 text-text-muted">{t.triggeredBy || '—'}</td>
                                      <td className="py-1.5 px-2 text-right mono text-text-secondary">{t.clicks}</td>
                                      <td className="py-1.5 px-2 text-right mono text-text-secondary">{fmtCurrency(t.spend)}</td>
                                      <td className="py-1.5 px-2 text-right mono text-text-secondary">{t.orders}</td>
                                      <td className={`py-1.5 px-2 text-right mono ${t.acos > 15 ? 'text-rose' : 'text-emerald'}`}>
                                        {t.sales > 0 ? fmtPercent(t.acos) : '—'}
                                      </td>
                                      <td className="py-1.5 pl-2 text-right">
                                        <button
                                          onClick={() => openAddForm(c, t.term)}
                                          className="text-[11px] px-1.5 py-0.5 rounded border border-border/60 text-text-muted hover:text-amber hover:border-amber/40 transition-colors"
                                        >
                                          添加为关键词
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                          </div>
                        </div>
                      )}
                    </td>
                  </tr>
                )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>
      <div className="text-xs text-text-muted">
        🔎 建议：ACOS {'>'} 15% 的活动可启动 ACOS 诊断 Skill 进行单变量优化。
        <ArrowUpDown size={12} className="inline ml-1" />
      </div>
    </div>
  );
}
