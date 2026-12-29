export const ADMIN_DASHBOARD_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Relay Console · cmux-mobile</title>
  <style>
    :root {
      --bg: #07090e;
      --bg-elev: #0e121b;
      --card: rgba(17, 22, 34, 0.78);
      --card-solid: #111622;
      --card-hover: rgba(24, 31, 48, 0.9);
      --border: rgba(148, 163, 184, 0.14);
      --border-strong: rgba(148, 163, 184, 0.24);
      --text: #f1f5f9;
      --text-2: #cbd5e1;
      --muted: #7c8aa5;
      --accent: #3b82f6;
      --accent-2: #6366f1;
      --accent-glow: rgba(59, 130, 246, 0.28);
      --green: #22c55e;
      --red: #ef4444;
      --amber: #f59e0b;
      --radius: 14px;
      --radius-sm: 9px;
      --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
      --sans: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Roboto, "PingFang SC", "Hiragino Sans GB", sans-serif;
    }

    * { box-sizing: border-box; }
    html, body { height: 100%; }
    body {
      margin: 0;
      font-family: var(--sans);
      background-color: var(--bg);
      background-image:
        radial-gradient(60rem 40rem at 15% -10%, rgba(59, 130, 246, 0.16), transparent 60%),
        radial-gradient(50rem 35rem at 85% 0%, rgba(99, 102, 241, 0.13), transparent 55%),
        linear-gradient(rgba(148, 163, 184, 0.03) 1px, transparent 1px),
        linear-gradient(90deg, rgba(148, 163, 184, 0.03) 1px, transparent 1px);
      background-size: auto, auto, 36px 36px, 36px 36px;
      color: var(--text);
      -webkit-font-smoothing: antialiased;
      line-height: 1.5;
    }

    .hidden { display: none !important; }
    .mono { font-family: var(--mono); }

    /* ================= LOGIN SCREEN ================= */
    .login-shell {
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px 16px;
    }
    .login-card {
      width: 100%;
      max-width: 420px;
      background: linear-gradient(180deg, rgba(20, 26, 40, 0.92), rgba(13, 17, 27, 0.94));
      border: 1px solid var(--border-strong);
      border-radius: 20px;
      padding: 32px 28px 26px;
      box-shadow: 0 24px 64px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255,255,255,0.03) inset;
      backdrop-filter: blur(18px);
    }
    .brand-badge {
      width: 48px; height: 48px;
      border-radius: 14px;
      background: linear-gradient(135deg, var(--accent), var(--accent-2));
      display: flex; align-items: center; justify-content: center;
      box-shadow: 0 10px 28px var(--accent-glow);
      margin-bottom: 18px;
    }
    .login-title {
      font-size: 22px; font-weight: 700; letter-spacing: -0.02em; margin: 0 0 6px;
    }
    .login-sub {
      color: var(--muted); font-size: 13.5px; margin: 0 0 24px;
    }
    .field { display: flex; flex-direction: column; gap: 7px; margin-bottom: 16px; }
    .field label { font-size: 12.5px; font-weight: 500; color: var(--text-2); }
    .input-wrap {
      position: relative; display: flex; align-items: center;
    }
    input[type="text"], input[type="password"], input[type="number"] {
      width: 100%;
      background: rgba(7, 10, 17, 0.85);
      border: 1px solid var(--border-strong);
      color: var(--text);
      padding: 10px 12px;
      border-radius: 10px;
      font-size: 13.5px;
      transition: border-color .15s, box-shadow .15s;
    }
    input:focus {
      outline: none;
      border-color: var(--accent);
      box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.2);
    }
    .eye-btn {
      position: absolute; right: 8px;
      background: transparent; border: none; color: var(--muted);
      padding: 6px; cursor: pointer; border-radius: 6px;
      display: flex; align-items: center; justify-content: center;
    }
    .eye-btn:hover { color: var(--text); background: rgba(255,255,255,0.06); }
    .login-error {
      background: rgba(239, 68, 68, 0.12);
      border: 1px solid rgba(239, 68, 68, 0.35);
      color: #fca5a5;
      font-size: 12.5px;
      padding: 9px 12px;
      border-radius: 9px;
      margin-bottom: 14px;
    }
    .login-footer {
      margin-top: 22px;
      padding-top: 16px;
      border-top: 1px solid var(--border);
      display: flex; flex-wrap: wrap; gap: 8px;
      font-size: 11.5px; color: var(--muted);
    }
    .tag-chip {
      display: inline-flex; align-items: center; gap: 5px;
      padding: 3px 8px; border-radius: 999px;
      background: rgba(148, 163, 184, 0.08);
      border: 1px solid var(--border);
    }

    /* ================= BUTTONS ================= */
    .btn {
      display: inline-flex; align-items: center; justify-content: center; gap: 7px;
      border: 1px solid transparent;
      border-radius: 10px;
      padding: 9px 15px;
      font-size: 13px; font-weight: 600;
      cursor: pointer;
      transition: all .15s ease;
      white-space: nowrap;
      font-family: var(--sans);
    }
    .btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .btn-primary {
      background: linear-gradient(135deg, var(--accent), var(--accent-2));
      color: #fff;
      box-shadow: 0 6px 20px var(--accent-glow);
    }
    .btn-primary:hover:not(:disabled) { filter: brightness(1.08); transform: translateY(-0.5px); }
    .btn-block { width: 100%; padding: 11px 16px; font-size: 14px; }
    .btn-ghost {
      background: rgba(148, 163, 184, 0.08);
      border-color: var(--border);
      color: var(--text-2);
    }
    .btn-ghost:hover:not(:disabled) { background: rgba(148, 163, 184, 0.16); color: var(--text); }
    .btn-warn {
      background: rgba(245, 158, 11, 0.12);
      border-color: rgba(245, 158, 11, 0.3);
      color: #fcd34d;
    }
    .btn-warn:hover:not(:disabled) { background: rgba(245, 158, 11, 0.22); }
    .btn-danger {
      background: rgba(239, 68, 68, 0.12);
      border-color: rgba(239, 68, 68, 0.3);
      color: #fca5a5;
    }
    .btn-danger:hover:not(:disabled) { background: rgba(239, 68, 68, 0.22); }
    .btn-sm { padding: 6px 10px; font-size: 12px; border-radius: 8px; }
    .btn-icon { padding: 7px; border-radius: 8px; }

    /* ================= DASHBOARD SHELL ================= */
    .topbar {
      position: sticky; top: 0; z-index: 30;
      background: rgba(7, 9, 14, 0.78);
      backdrop-filter: blur(16px);
      border-bottom: 1px solid var(--border);
    }
    .topbar-inner {
      max-width: 1160px; margin: 0 auto;
      padding: 14px 20px;
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      flex-wrap: wrap;
    }
    .topbar-left { display: flex; align-items: center; gap: 12px; }
    .logo-sm {
      width: 34px; height: 34px; border-radius: 10px;
      background: linear-gradient(135deg, var(--accent), var(--accent-2));
      display: flex; align-items: center; justify-content: center;
      box-shadow: 0 4px 14px var(--accent-glow);
    }
    .topbar-title { font-size: 16px; font-weight: 700; letter-spacing: -0.01em; }
    .live-pill {
      display: inline-flex; align-items: center; gap: 6px;
      font-size: 11.5px; color: #86efac;
      background: rgba(34, 197, 94, 0.12);
      border: 1px solid rgba(34, 197, 94, 0.28);
      padding: 3px 9px; border-radius: 999px;
    }
    .dot-pulse {
      width: 7px; height: 7px; border-radius: 50%; background: var(--green);
      box-shadow: 0 0 0 0 rgba(34, 197, 94, 0.7);
      animation: pulse 2s infinite;
    }
    @keyframes pulse {
      0% { box-shadow: 0 0 0 0 rgba(34, 197, 94, 0.65); }
      70% { box-shadow: 0 0 0 7px rgba(34, 197, 94, 0); }
      100% { box-shadow: 0 0 0 0 rgba(34, 197, 94, 0); }
    }
    .topbar-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

    .container {
      max-width: 1160px; margin: 0 auto; padding: 22px 20px 64px;
    }

    /* ================= KPI GRID ================= */
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 14px;
      margin-bottom: 20px;
    }
    @media (max-width: 820px) { .kpi-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 480px) { .kpi-grid { grid-template-columns: 1fr; } }

    .kpi-card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      padding: 16px 18px;
      backdrop-filter: blur(12px);
      display: flex; flex-direction: column; gap: 6px;
    }
    .kpi-head {
      display: flex; align-items: center; justify-content: space-between;
      color: var(--muted); font-size: 12.5px; font-weight: 500;
    }
    .kpi-icon {
      width: 28px; height: 28px; border-radius: 8px;
      display: flex; align-items: center; justify-content: center;
      background: rgba(59, 130, 246, 0.12); color: #60a5fa;
    }
    .kpi-val { font-size: 26px; font-weight: 700; letter-spacing: -0.02em; }
    .kpi-sub { font-size: 12px; color: var(--muted); }

    /* ================= MAIN PANEL ================= */
    .panel {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: var(--radius);
      backdrop-filter: blur(12px);
      overflow: hidden;
    }
    .panel-toolbar {
      padding: 14px 18px;
      border-bottom: 1px solid var(--border);
      display: flex; align-items: center; justify-content: space-between; gap: 12px;
      flex-wrap: wrap;
    }
    .filter-tabs {
      display: inline-flex; gap: 4px;
      background: rgba(7, 10, 17, 0.65);
      padding: 4px; border-radius: 10px; border: 1px solid var(--border);
    }
    .filter-tab {
      background: transparent; border: none; color: var(--muted);
      padding: 5px 11px; border-radius: 7px; font-size: 12.5px; font-weight: 500;
      cursor: pointer; transition: all .15s;
    }
    .filter-tab.active { background: rgba(59, 130, 246, 0.2); color: #93c5fd; }
    .search-box { width: 240px; max-width: 100%; }
    .search-box input { padding: 7px 11px; font-size: 12.5px; }

    .table-wrap { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th {
      text-align: left; padding: 11px 16px;
      font-size: 11.5px; font-weight: 600; color: var(--muted);
      text-transform: uppercase; letter-spacing: 0.04em;
      background: rgba(7, 10, 17, 0.45);
      border-bottom: 1px solid var(--border);
      white-space: nowrap;
    }
    td {
      padding: 14px 16px;
      border-bottom: 1px solid var(--border);
      vertical-align: middle;
    }
    tbody tr:last-child td { border-bottom: none; }
    tbody tr:hover { background: rgba(255, 255, 255, 0.025); }

    .key-cell { display: flex; flex-direction: column; gap: 4px; min-width: 185px; }
    .key-name {
      display: flex; align-items: center; gap: 7px;
      font-weight: 600; font-size: 13.5px; color: var(--text);
    }
    .key-code {
      display: inline-flex; align-items: center; gap: 6px;
      font-family: var(--mono); font-size: 11.5px; color: var(--muted);
      cursor: pointer; width: fit-content;
      padding: 2px 6px; border-radius: 6px;
      background: rgba(148, 163, 184, 0.08);
      transition: background .15s, color .15s;
    }
    .key-code:hover { background: rgba(59, 130, 246, 0.18); color: #93c5fd; }

    .status-badge {
      display: inline-flex; align-items: center; gap: 6px;
      padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 600;
      white-space: nowrap;
    }
    .status-online { background: rgba(34, 197, 94, 0.15); color: #86efac; border: 1px solid rgba(34, 197, 94, 0.28); }
    .status-idle { background: rgba(148, 163, 184, 0.12); color: #cbd5e1; border: 1px solid var(--border); }
    .status-off { background: rgba(239, 68, 68, 0.14); color: #fca5a5; border: 1px solid rgba(239, 68, 68, 0.3); }
    .status-warn { background: rgba(245, 158, 11, 0.14); color: #fcd34d; border: 1px solid rgba(245, 158, 11, 0.3); }

    .meter-wrap { min-width: 100px; }
    .meter-text { font-family: var(--mono); font-size: 12.5px; margin-bottom: 5px; }
    .meter-bar {
      height: 5px; width: 100%; border-radius: 999px;
      background: rgba(148, 163, 184, 0.14); overflow: hidden;
    }
    .meter-fill { height: 100%; border-radius: 999px; background: var(--accent); transition: width .25s ease; }
    .meter-fill.warn { background: var(--amber); }
    .meter-fill.danger { background: var(--red); }

    .traffic-main { font-family: var(--mono); font-size: 13px; font-weight: 600; }
    .traffic-sub { font-family: var(--mono); font-size: 11px; color: var(--muted); margin-top: 2px; }

    .action-row { display: flex; align-items: center; gap: 6px; flex-wrap: nowrap; }

    .empty-state {
      padding: 48px 20px; text-align: center; color: var(--muted); font-size: 13.5px;
    }

    /* ================= MODAL ================= */
    .modal-backdrop {
      position: fixed; inset: 0; z-index: 50;
      background: rgba(3, 5, 9, 0.72);
      backdrop-filter: blur(8px);
      display: flex; align-items: center; justify-content: center;
      padding: 16px;
    }
    .modal {
      width: 100%; max-width: 480px;
      background: var(--card-solid);
      border: 1px solid var(--border-strong);
      border-radius: 18px;
      padding: 22px 22px 20px;
      box-shadow: 0 28px 70px rgba(0, 0, 0, 0.65);
    }
    .modal-head {
      display: flex; align-items: center; justify-content: space-between;
      margin-bottom: 16px;
    }
    .modal-title { font-size: 16px; font-weight: 700; margin: 0; }
    .modal-close {
      background: transparent; border: none; color: var(--muted);
      font-size: 18px; cursor: pointer; padding: 4px 8px; border-radius: 6px;
    }
    .modal-close:hover { background: rgba(255,255,255,0.08); color: var(--text); }
    .modal-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 10px; }
    @media (max-width: 480px) { .modal-grid { grid-template-columns: 1fr; } }
    .preset-row { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 14px; }
    .preset-btn {
      font-size: 11.5px; padding: 5px 9px; border-radius: 8px;
      background: rgba(59, 130, 246, 0.1); border: 1px solid rgba(59, 130, 246, 0.25);
      color: #93c5fd; cursor: pointer;
    }
    .preset-btn:hover { background: rgba(59, 130, 246, 0.2); }
    .modal-foot {
      display: flex; justify-content: flex-end; gap: 8px; margin-top: 18px;
    }
    .code-block {
      background: #070a11;
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 10px 12px;
      font-family: var(--mono);
      font-size: 11.5px;
      color: #93c5fd;
      word-break: break-all;
      margin-bottom: 10px;
    }
    .code-label {
      display: flex; align-items: center; justify-content: space-between;
      font-size: 12px; color: var(--muted); margin-bottom: 5px;
    }

    /* ================= TOAST ================= */
    .toast {
      position: fixed; bottom: 22px; right: 22px; z-index: 90;
      background: #172033; border: 1px solid var(--border-strong);
      color: var(--text); padding: 10px 15px; border-radius: 11px;
      font-size: 13px; box-shadow: 0 12px 32px rgba(0,0,0,0.45);
      display: flex; align-items: center; gap: 8px;
    }
  </style>
</head>
<body>

  <!-- ================= LOGIN VIEW ================= -->
  <div id="loginView" class="login-shell">
    <div class="login-card">
      <div class="brand-badge">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
        </svg>
      </div>
      <h1 class="login-title">cmux Relay Console</h1>
      <p class="login-sub">管理多租户 WebSocket 中继 Key、连接数配额与实时流量统计</p>

      <div id="loginError" class="login-error hidden"></div>

      <div class="field">
        <label for="adminTokenInput">Admin Token</label>
        <div class="input-wrap">
          <input id="adminTokenInput" type="password" placeholder="输入 RELAY_ADMIN_TOKEN" autocomplete="current-password" />
          <button type="button" class="eye-btn" onclick="toggleTokenVisibility()" aria-label="显示或隐藏">
            <svg id="eyeIcon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/>
            </svg>
          </button>
        </div>
      </div>

      <button id="loginBtn" class="btn btn-primary btn-block" onclick="login()">进入管理控制台</button>

      <div class="login-footer">
        <span class="tag-chip">🔒 TLS / WSS</span>
        <span class="tag-chip">⚡ 协议无关转发</span>
        <span class="tag-chip">🛡 零内容落盘</span>
      </div>
    </div>
  </div>

  <!-- ================= DASHBOARD VIEW ================= -->
  <div id="appView" class="hidden">
    <header class="topbar">
      <div class="topbar-inner">
        <div class="topbar-left">
          <div class="logo-sm">
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
              <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>
            </svg>
          </div>
          <div>
            <div class="topbar-title">cmux Relay Console</div>
          </div>
          <span class="live-pill"><span class="dot-pulse"></span><span id="lastSyncText">实时监控</span></span>
        </div>
        <div class="topbar-actions">
          <button class="btn btn-primary" onclick="openCreateModal()">+ 创建新 Key</button>
          <button class="btn btn-ghost" onclick="refresh(true)">刷新</button>
          <button class="btn btn-ghost" onclick="logout()">退出</button>
        </div>
      </div>
    </header>

    <main class="container">
      <section class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-head">
            <span>在线房间</span>
            <span class="kpi-icon">🏠</span>
          </div>
          <div class="kpi-val" id="stRooms">0</div>
          <div class="kpi-sub">活跃 Host / Client 房间</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-head">
            <span>在线连接</span>
            <span class="kpi-icon">🔌</span>
          </div>
          <div class="kpi-val" id="stConns">0</div>
          <div class="kpi-sub">当前活跃 WebSocket 数</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-head">
            <span>启用中 Key</span>
            <span class="kpi-icon">🔑</span>
          </div>
          <div class="kpi-val" id="stKeys">0 / 0</div>
          <div class="kpi-sub">已启用 / 全部签发</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-head">
            <span>累计转发流量</span>
            <span class="kpi-icon">📊</span>
          </div>
          <div class="kpi-val" id="stTraffic">0 B</div>
          <div class="kpi-sub" id="stMessages">0 条消息</div>
        </div>
      </section>

      <section class="panel">
        <div class="panel-toolbar">
          <div class="filter-tabs" id="filterTabs">
            <button class="filter-tab active" data-filter="all" onclick="setFilter('all')">全部</button>
            <button class="filter-tab" data-filter="online" onclick="setFilter('online')">在线</button>
            <button class="filter-tab" data-filter="enabled" onclick="setFilter('enabled')">已启用</button>
            <button class="filter-tab" data-filter="disabled" onclick="setFilter('disabled')">已禁用</button>
          </div>
          <div class="search-box">
            <input id="searchInput" type="text" placeholder="搜索备注名或 Key..." oninput="renderTable()" />
          </div>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>备注 / Key</th>
                <th>状态</th>
                <th>房间配额</th>
                <th>连接配额</th>
                <th>累计流量</th>
                <th>最近活跃</th>
                <th style="text-align:right">操作</th>
              </tr>
            </thead>
            <tbody id="keyTbody"></tbody>
          </table>
          <div id="emptyState" class="empty-state hidden">暂无符合条件的 Key，点击右上角「+ 创建新 Key」开始。</div>
        </div>
      </section>

      <section id="frpsPanel" class="panel hidden" style="margin-top:20px;">
        <div class="panel-toolbar">
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
            <span style="font-weight:700;font-size:14.5px;">⚡ frp / Orca TCP 转发监控</span>
            <span class="tag-chip mono" id="frpsBadge">0 / 0 在线</span>
            <span class="tag-chip mono" id="frpsTrafficBadge">今日流量 0 B</span>
          </div>
          <span style="font-size:12px;color:var(--muted)" id="frpsSubNote">仅通过本机回环 127.0.0.1 采集，不暴露公网面板</span>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>隧道名称 / Client ID</th>
                <th>状态</th>
                <th>转发端口</th>
                <th>当前连接数</th>
                <th>今日流量（入 / 出 / 总）</th>
                <th>最近上线</th>
              </tr>
            </thead>
            <tbody id="frpsTbody"></tbody>
          </table>
          <div id="frpsEmpty" class="empty-state hidden">当前暂无 frp TCP 转发隧道。</div>
        </div>
      </section>
    </main>
  </div>

  <!-- ================= CREATE KEY MODAL ================= -->
  <div id="createModal" class="modal-backdrop hidden" onclick="backdropClose(event, 'createModal')">
    <div class="modal">
      <div class="modal-head">
        <h3 class="modal-title">创建新邀请 Key</h3>
        <button class="modal-close" onclick="closeModal('createModal')">×</button>
      </div>
      <div class="preset-row">
        <button class="preset-btn" onclick="applyPreset(1, 4, 500)">朋友试用 · 1房 / 4连 / 500MB</button>
        <button class="preset-btn" onclick="applyPreset(2, 6, 200)">通用测试 · 2房 / 6连 / 200MB</button>
        <button class="preset-btn" onclick="applyPreset(5, 12, 0)">主力自用 · 5房 / 12连 / 不限</button>
      </div>
      <div class="field">
        <label>备注名称</label>
        <input id="cLabel" type="text" placeholder="例如：张三的 Mac" />
      </div>
      <div class="modal-grid">
        <div class="field">
          <label>最大房间数</label>
          <input id="cRooms" type="number" value="2" min="1" max="100" />
        </div>
        <div class="field">
          <label>最大连接数</label>
          <input id="cConns" type="number" value="6" min="1" max="200" />
        </div>
        <div class="field">
          <label>流量上限 MB</label>
          <input id="cLimitMB" type="number" value="500" min="0" />
        </div>
      </div>
      <div style="font-size:11.5px;color:var(--muted);margin-top:-6px;">提示：1 组正常连接需 1 房间 + 2 连接（Mac host + 手机 client）；流量填 0 表示不限制。</div>
      <div class="modal-foot">
        <button class="btn btn-ghost" onclick="closeModal('createModal')">取消</button>
        <button class="btn btn-primary" onclick="submitCreateKey()">生成 Key</button>
      </div>
    </div>
  </div>

  <!-- ================= EDIT QUOTA MODAL ================= -->
  <div id="editModal" class="modal-backdrop hidden" onclick="backdropClose(event, 'editModal')">
    <div class="modal">
      <div class="modal-head">
        <h3 class="modal-title">编辑配额</h3>
        <button class="modal-close" onclick="closeModal('editModal')">×</button>
      </div>
      <input id="eId" type="hidden" />
      <div class="field">
        <label>备注名称</label>
        <input id="eLabel" type="text" />
      </div>
      <div class="modal-grid">
        <div class="field">
          <label>最大房间数</label>
          <input id="eRooms" type="number" min="1" max="100" />
        </div>
        <div class="field">
          <label>最大连接数</label>
          <input id="eConns" type="number" min="1" max="200" />
        </div>
        <div class="field">
          <label>流量上限 MB</label>
          <input id="eLimitMB" type="number" min="0" />
        </div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-ghost" onclick="closeModal('editModal')">取消</button>
        <button class="btn btn-primary" onclick="submitEditQuota()">保存修改</button>
      </div>
    </div>
  </div>

  <!-- ================= CONNECT GUIDE MODAL ================= -->
  <div id="guideModal" class="modal-backdrop hidden" onclick="backdropClose(event, 'guideModal')">
    <div class="modal" style="max-width:560px">
      <div class="modal-head">
        <h3 class="modal-title" id="guideTitle">接入方式</h3>
        <button class="modal-close" onclick="closeModal('guideModal')">×</button>
      </div>

      <div class="code-label">
        <span>邀请 Key</span>
        <button class="btn btn-ghost btn-sm" onclick="copyEl('gKey')">复制</button>
      </div>
      <div class="code-block" id="gKey"></div>

      <div class="code-label">
        <span>cmux-mobile Mac Bridge 启动命令</span>
        <button class="btn btn-ghost btn-sm" onclick="copyEl('gBridgeCmd')">复制</button>
      </div>
      <div class="code-block" id="gBridgeCmd"></div>

      <div class="code-label">
        <span>通用 WebSocket（不依赖 cmux）Host / Client 地址</span>
        <button class="btn btn-ghost btn-sm" onclick="copyEl('gGenericUrl')">复制</button>
      </div>
      <div class="code-block" id="gGenericUrl"></div>

      <div class="modal-foot">
        <button class="btn btn-primary" onclick="closeModal('guideModal')">完成</button>
      </div>
    </div>
  </div>

  <!-- ================= CONFIRM MODAL ================= -->
  <div id="confirmModal" class="modal-backdrop hidden" onclick="backdropClose(event, 'confirmModal')">
    <div class="modal" style="max-width:400px">
      <div class="modal-head">
        <h3 class="modal-title" id="confirmTitle">确认操作</h3>
        <button class="modal-close" onclick="closeModal('confirmModal')">×</button>
      </div>
      <p id="confirmBody" style="margin:0;font-size:13.5px;color:var(--text-2);"></p>
      <div class="modal-foot">
        <button class="btn btn-ghost" onclick="closeModal('confirmModal')">取消</button>
        <button id="confirmOkBtn" class="btn btn-danger">确认</button>
      </div>
    </div>
  </div>

  <div id="toast" class="toast hidden"></div>

  <script>
    const RELAY_BASE_PATH = location.pathname.replace(/\\/admin\\/?$/, '');
    const API_BASE = RELAY_BASE_PATH + '/admin/api';
    const WS_ORIGIN = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + (RELAY_BASE_PATH || '/relay');
    const STORAGE_KEY = 'cmux_relay_admin_token';

    let token = localStorage.getItem(STORAGE_KEY) || '';
    let allKeys = [];
    let currentFilter = 'all';
    let pollTimer = null;
    let toastTimer = null;

    document.getElementById('adminTokenInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') login();
    });

    function toggleTokenVisibility() {
      const inp = document.getElementById('adminTokenInput');
      inp.type = inp.type === 'password' ? 'text' : 'password';
    }

    function showToast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.classList.remove('hidden');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
    }

    function fmtBytes(b) {
      if (!b || b < 1024) return (b || 0) + ' B';
      if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
      if (b < 1024 * 1024 * 1024) return (b / (1024 * 1024)).toFixed(2) + ' MB';
      return (b / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
    }

    function fmtRelative(ts) {
      if (!ts) return '从未使用';
      const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
      if (sec < 15) return '刚刚';
      if (sec < 60) return sec + ' 秒前';
      if (sec < 3600) return Math.floor(sec / 60) + ' 分钟前';
      if (sec < 86400) return Math.floor(sec / 3600) + ' 小时前';
      return Math.floor(sec / 86400) + ' 天前';
    }

    function maskKey(k) {
      if (!k || k.length <= 14) return k;
      return k.slice(0, 9) + '···' + k.slice(-5);
    }

    function esc(s) {
      return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }

    async function api(path, opts = {}) {
      const res = await fetch(API_BASE + path, {
        ...opts,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + token,
          ...(opts.headers || {})
        }
      });
      if (res.status === 401) {
        logout(false);
        throw new Error('Admin Token 无效或已过期');
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '请求失败');
      return data;
    }

    async function login() {
      const errBox = document.getElementById('loginError');
      const btn = document.getElementById('loginBtn');
      const inputVal = document.getElementById('adminTokenInput').value.trim();
      errBox.classList.add('hidden');
      if (!inputVal) {
        errBox.textContent = '请输入 Admin Token';
        errBox.classList.remove('hidden');
        return;
      }
      token = inputVal;
      btn.disabled = true;
      btn.textContent = '验证中...';
      try {
        await refresh(false);
        localStorage.setItem(STORAGE_KEY, token);
      } catch (e) {
        errBox.textContent = e.message;
        errBox.classList.remove('hidden');
      } finally {
        btn.disabled = false;
        btn.textContent = '进入管理控制台';
      }
    }

    function logout(clearInput = true) {
      token = '';
      localStorage.removeItem(STORAGE_KEY);
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
      document.getElementById('appView').classList.add('hidden');
      document.getElementById('loginView').classList.remove('hidden');
      if (clearInput) document.getElementById('adminTokenInput').value = '';
    }

    async function refresh(manual = false) {
      const data = await api('/overview');
      document.getElementById('loginView').classList.add('hidden');
      document.getElementById('appView').classList.remove('hidden');

      allKeys = data.keys || [];
      const totalMsgs = allKeys.reduce((acc, k) => acc + (k.messagesCount || 0), 0);
      document.getElementById('stRooms').textContent = data.summary.activeRooms;
      document.getElementById('stConns').textContent = data.summary.activeConnections;
      document.getElementById('stKeys').textContent = data.summary.enabledKeys + ' / ' + data.summary.totalKeys;
      document.getElementById('stTraffic').textContent = fmtBytes(data.summary.totalBytes);
      document.getElementById('stMessages').textContent = totalMsgs.toLocaleString() + ' 条消息';
      document.getElementById('lastSyncText').textContent = '已同步 ' + new Date().toLocaleTimeString();

      renderTable();
      renderFrps(data.frps);
      if (!pollTimer) pollTimer = setInterval(() => { refresh(false).catch(() => {}); }, 5000);
      if (manual) showToast('数据已刷新');
    }

    function renderFrps(frps) {
      const panel = document.getElementById('frpsPanel');
      if (!frps || !frps.enabled) {
        panel.classList.add('hidden');
        return;
      }
      panel.classList.remove('hidden');
      const totalToday = (frps.todayTrafficIn || 0) + (frps.todayTrafficOut || 0);
      document.getElementById('frpsBadge').textContent =
        frps.error ? ('采集异常: ' + frps.error) : (frps.onlineCount + ' / ' + frps.totalCount + ' 在线 · ' + frps.curConns + ' 连接');
      document.getElementById('frpsTrafficBadge').textContent = '今日流量 ' + fmtBytes(totalToday);

      const tbody = document.getElementById('frpsTbody');
      const empty = document.getElementById('frpsEmpty');
      const list = frps.proxies || [];
      if (list.length === 0) {
        tbody.innerHTML = '';
        empty.classList.remove('hidden');
        return;
      }
      empty.classList.add('hidden');
      tbody.innerHTML = list.map(p => {
        const isOnline = p.status === 'online';
        const badge = isOnline
          ? '<span class="status-badge status-online"><span class="dot-pulse"></span>在线</span>'
          : '<span class="status-badge status-off">● 离线</span>';
        const sum = (p.todayTrafficIn || 0) + (p.todayTrafficOut || 0);
        return \`<tr>
          <td>
            <div class="key-cell">
              <div class="key-name">\${esc(p.name)}</div>
              <div class="mono" style="font-size:11px;color:var(--muted)">client: \${esc(p.clientID || '-')}</div>
            </div>
          </td>
          <td>\${badge}</td>
          <td class="mono" style="font-weight:600;color:#93c5fd">:\${p.remotePort ?? '-'}</td>
          <td class="mono">\${p.curConns}</td>
          <td>
            <div class="traffic-main">\${fmtBytes(sum)}</div>
            <div class="traffic-sub">↑\${fmtBytes(p.todayTrafficIn)} · ↓\${fmtBytes(p.todayTrafficOut)}</div>
          </td>
          <td class="mono" style="font-size:12px;color:var(--muted)">\${esc(p.lastStartTime || '-')}</td>
        </tr>\`;
      }).join('');
    }

    function setFilter(f) {
      currentFilter = f;
      document.querySelectorAll('#filterTabs .filter-tab').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.filter === f);
      });
      renderTable();
    }

    function meterClass(ratio) {
      if (ratio >= 0.95) return 'danger';
      if (ratio >= 0.75) return 'warn';
      return '';
    }

    function renderTable() {
      const q = (document.getElementById('searchInput').value || '').trim().toLowerCase();
      const filtered = allKeys.filter(k => {
        if (currentFilter === 'online' && k.activeConnections <= 0) return false;
        if (currentFilter === 'enabled' && !k.enabled) return false;
        if (currentFilter === 'disabled' && k.enabled) return false;
        if (q && !k.label.toLowerCase().includes(q) && !k.key.toLowerCase().includes(q)) return false;
        return true;
      });

      const tbody = document.getElementById('keyTbody');
      const empty = document.getElementById('emptyState');
      if (filtered.length === 0) {
        tbody.innerHTML = '';
        empty.classList.remove('hidden');
        return;
      }
      empty.classList.add('hidden');

      tbody.innerHTML = filtered.map(k => {
        const overTraffic = k.trafficLimitBytes > 0 && k.totalBytes >= k.trafficLimitBytes;
        const roomRatio = k.maxRooms > 0 ? Math.min(1, k.activeRooms / k.maxRooms) : 0;
        const connRatio = k.maxConnections > 0 ? Math.min(1, k.activeConnections / k.maxConnections) : 0;
        const trafficRatio = k.trafficLimitBytes > 0 ? Math.min(1, k.totalBytes / k.trafficLimitBytes) : 0;

        let badge = '';
        if (!k.enabled) badge = '<span class="status-badge status-off">● 已禁用</span>';
        else if (overTraffic) badge = '<span class="status-badge status-warn">● 流量超限</span>';
        else if (k.activeConnections > 0) badge = '<span class="status-badge status-online"><span class="dot-pulse"></span>在线</span>';
        else badge = '<span class="status-badge status-idle">● 空闲</span>';

        const limitStr = k.trafficLimitBytes > 0 ? ' / ' + fmtBytes(k.trafficLimitBytes) : '';
        const trafficBar = k.trafficLimitBytes > 0
          ? \`<div class="meter-bar" style="margin-top:5px"><div class="meter-fill \${meterClass(trafficRatio)}" style="width:\${Math.round(trafficRatio*100)}%"></div></div>\`
          : '';

        return \`<tr>
          <td>
            <div class="key-cell">
              <div class="key-name">\${esc(k.label)}</div>
              <div class="key-code" title="点击复制完整 Key" onclick="copyText('\${esc(k.key)}')">\${esc(maskKey(k.key))} <span>📋</span></div>
            </div>
          </td>
          <td>\${badge}</td>
          <td>
            <div class="meter-wrap">
              <div class="meter-text">\${k.activeRooms} / \${k.maxRooms}</div>
              <div class="meter-bar"><div class="meter-fill \${meterClass(roomRatio)}" style="width:\${Math.round(roomRatio*100)}%"></div></div>
            </div>
          </td>
          <td>
            <div class="meter-wrap">
              <div class="meter-text">\${k.activeConnections} / \${k.maxConnections}</div>
              <div class="meter-bar"><div class="meter-fill \${meterClass(connRatio)}" style="width:\${Math.round(connRatio*100)}%"></div></div>
            </div>
          </td>
          <td>
            <div class="traffic-main">\${fmtBytes(k.totalBytes)}\${limitStr}</div>
            <div class="traffic-sub">↑\${fmtBytes(k.bytesIn)} · ↓\${fmtBytes(k.bytesOut)} · \${k.messagesCount}条</div>
            \${trafficBar}
          </td>
          <td style="font-size:12px;color:var(--muted)" title="\${k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString() : ''}">\${fmtRelative(k.lastUsedAt)}</td>
          <td>
            <div class="action-row" style="justify-content:flex-end">
              <button class="btn btn-ghost btn-sm" onclick="openGuide('\${k.id}')">接入</button>
              <button class="btn btn-ghost btn-sm" onclick="openEditModal('\${k.id}')">配额</button>
              <button class="btn \${k.enabled ? 'btn-warn' : 'btn-ghost'} btn-sm" onclick="confirmToggle('\${k.id}')">\${k.enabled ? '禁用' : '启用'}</button>
              <button class="btn btn-ghost btn-sm" onclick="confirmReset('\${k.id}')">清零</button>
              <button class="btn btn-danger btn-sm" onclick="confirmDelete('\${k.id}')">删除</button>
            </div>
          </td>
        </tr>\`;
      }).join('');
    }

    function openModal(id) { document.getElementById(id).classList.remove('hidden'); }
    function closeModal(id) { document.getElementById(id).classList.add('hidden'); }
    function backdropClose(e, id) { if (e.target.id === id) closeModal(id); }

    function applyPreset(r, c, mb) {
      document.getElementById('cRooms').value = r;
      document.getElementById('cConns').value = c;
      document.getElementById('cLimitMB').value = mb;
    }

    function openCreateModal() {
      document.getElementById('cLabel').value = '';
      applyPreset(2, 6, 500);
      openModal('createModal');
      setTimeout(() => document.getElementById('cLabel').focus(), 60);
    }

    async function submitCreateKey() {
      try {
        const res = await api('/keys', {
          method: 'POST',
          body: JSON.stringify({
            label: document.getElementById('cLabel').value.trim() || 'New User',
            maxRooms: Number(document.getElementById('cRooms').value || 2),
            maxConnections: Number(document.getElementById('cConns').value || 6),
            trafficLimitMB: Number(document.getElementById('cLimitMB').value || 0),
          })
        });
        closeModal('createModal');
        showToast('已创建 Key');
        await refresh(false);
        openGuide(res.key.id);
      } catch (e) { showToast(e.message); }
    }

    function openEditModal(id) {
      const k = allKeys.find(x => x.id === id);
      if (!k) return;
      document.getElementById('eId').value = k.id;
      document.getElementById('eLabel').value = k.label;
      document.getElementById('eRooms').value = k.maxRooms;
      document.getElementById('eConns').value = k.maxConnections;
      document.getElementById('eLimitMB').value = Math.round((k.trafficLimitBytes || 0) / 1048576);
      openModal('editModal');
    }

    async function submitEditQuota() {
      const id = document.getElementById('eId').value;
      try {
        await api('/keys/' + id, {
          method: 'PATCH',
          body: JSON.stringify({
            label: document.getElementById('eLabel').value.trim(),
            maxRooms: Number(document.getElementById('eRooms').value || 1),
            maxConnections: Number(document.getElementById('eConns').value || 2),
            trafficLimitMB: Number(document.getElementById('eLimitMB').value || 0),
          })
        });
        closeModal('editModal');
        showToast('配额已保存');
        await refresh(false);
      } catch (e) { showToast(e.message); }
    }

    function openGuide(id) {
      const k = allKeys.find(x => x.id === id);
      if (!k) return;
      document.getElementById('guideTitle').textContent = '接入信息 · ' + k.label;
      document.getElementById('gKey').textContent = k.key;
      document.getElementById('gBridgeCmd').textContent =
        \`CMUX_RELAY_URL=\${WS_ORIGIN} CMUX_RELAY_KEY=\${k.key} CMUX_RELAY_ROOM=my-room npm run start\`;
      document.getElementById('gGenericUrl').textContent =
        \`\${WS_ORIGIN}?role=host&room=my-room&token=YOUR_SECRET_8PLUS&key=\${k.key}\`;
      openModal('guideModal');
    }

    function askConfirm(title, body, btnText, isDanger, onConfirm) {
      document.getElementById('confirmTitle').textContent = title;
      document.getElementById('confirmBody').textContent = body;
      const okBtn = document.getElementById('confirmOkBtn');
      okBtn.textContent = btnText;
      okBtn.className = 'btn ' + (isDanger ? 'btn-danger' : 'btn-primary');
      okBtn.onclick = async () => {
        closeModal('confirmModal');
        await onConfirm();
      };
      openModal('confirmModal');
    }

    function confirmToggle(id) {
      const k = allKeys.find(x => x.id === id);
      if (!k) return;
      if (!k.enabled) {
        api('/keys/' + id, { method: 'PATCH', body: JSON.stringify({ enabled: true }) })
          .then(() => { showToast('已启用 Key'); refresh(false); })
          .catch(e => showToast(e.message));
        return;
      }
      askConfirm(
        '禁用并踢下线？',
        \`禁用「\${k.label}」后，该 Key 当前在线的 \${k.activeConnections} 个连接将被立即断开。\`,
        '确认禁用',
        true,
        async () => {
          try {
            await api('/keys/' + id, { method: 'PATCH', body: JSON.stringify({ enabled: false }) });
            showToast('已禁用并踢出在线连接');
            await refresh(false);
          } catch (e) { showToast(e.message); }
        }
      );
    }

    function confirmReset(id) {
      const k = allKeys.find(x => x.id === id);
      if (!k) return;
      askConfirm(
        '清零累计流量？',
        \`将「\${k.label}」的入站/出站流量和消息计数清零，不影响当前在线连接。\`,
        '确认清零',
        false,
        async () => {
          try {
            await api('/keys/' + id, { method: 'PATCH', body: JSON.stringify({ resetTraffic: true }) });
            showToast('流量已清零');
            await refresh(false);
          } catch (e) { showToast(e.message); }
        }
      );
    }

    function confirmDelete(id) {
      const k = allKeys.find(x => x.id === id);
      if (!k) return;
      askConfirm(
        '永久删除 Key？',
        \`删除「\${k.label}」后无法恢复，且会立即断开其所有在线连接。\`,
        '永久删除',
        true,
        async () => {
          try {
            await api('/keys/' + id, { method: 'DELETE' });
            showToast('已删除 Key');
            await refresh(false);
          } catch (e) { showToast(e.message); }
        }
      );
    }

    async function copyText(t) {
      try { await navigator.clipboard.writeText(t); showToast('已复制到剪贴板'); }
      catch { prompt('请手动复制:', t); }
    }

    function copyEl(id) {
      copyText(document.getElementById(id).textContent);
    }

    if (token) {
      refresh(false).catch(() => logout(false));
    }
  </script>
</body>
</html>`;
