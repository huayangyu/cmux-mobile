export const ADMIN_DASHBOARD_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>cmux Relay Admin</title>
  <style>
    :root {
      --bg: #0b0e14;
      --card: #131823;
      --border: #232b3b;
      --text: #e6edf3;
      --muted: #8b949e;
      --accent: #3b82f6;
      --green: #22c55e;
      --red: #ef4444;
      --amber: #f59e0b;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: var(--bg); color: var(--text); padding: 24px 16px 60px;
    }
    .wrap { max-width: 1080px; margin: 0 auto; }
    h1 { font-size: 22px; margin: 0 0 6px; display: flex; align-items: center; gap: 10px; }
    .sub { color: var(--muted); font-size: 13px; margin-bottom: 20px; }
    .card {
      background: var(--card); border: 1px solid var(--border); border-radius: 12px;
      padding: 16px; margin-bottom: 16px;
    }
    .stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; margin-bottom: 16px; }
    .stat { background: var(--card); border: 1px solid var(--border); border-radius: 12px; padding: 14px 16px; }
    .stat .k { color: var(--muted); font-size: 12px; }
    .stat .v { font-size: 24px; font-weight: 700; margin-top: 4px; }
    .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: flex-end; }
    label { display: flex; flex-direction: column; gap: 5px; font-size: 12px; color: var(--muted); }
    input {
      background: #0d111a; border: 1px solid var(--border); color: var(--text);
      padding: 8px 10px; border-radius: 8px; font-size: 13px; min-width: 120px;
    }
    input:focus { outline: none; border-color: var(--accent); }
    button {
      background: var(--accent); color: #fff; border: none; border-radius: 8px;
      padding: 8px 14px; font-size: 13px; font-weight: 600; cursor: pointer;
    }
    button:hover { opacity: 0.9; }
    button.ghost { background: #1e2636; color: var(--text); }
    button.danger { background: rgba(239,68,68,.18); color: #fca5a5; border: 1px solid rgba(239,68,68,.35); }
    button.warn { background: rgba(245,158,11,.18); color: #fcd34d; border: 1px solid rgba(245,158,11,.35); }
    button.sm { padding: 5px 9px; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; padding: 10px 8px; border-bottom: 1px solid var(--border); vertical-align: middle; }
    th { color: var(--muted); font-weight: 500; font-size: 12px; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
    .pill {
      display: inline-block; padding: 2px 8px; border-radius: 999px; font-size: 11px; font-weight: 600;
    }
    .pill.on { background: rgba(34,197,94,.16); color: #86efac; }
    .pill.off { background: rgba(239,68,68,.16); color: #fca5a5; }
    .actions { display: flex; flex-wrap: wrap; gap: 6px; }
    .hidden { display: none !important; }
    .toast {
      position: fixed; bottom: 20px; right: 20px; background: #1e293b; border: 1px solid var(--border);
      color: var(--text); padding: 10px 14px; border-radius: 10px; font-size: 13px; z-index: 99;
    }
    .table-wrap { overflow-x: auto; }
  </style>
</head>
<body>
  <div class="wrap">
    <h1>⚡ Relay Admin Dashboard</h1>
    <div class="sub">管理邀请 Key、连接数/房间数配额、实时在线状态与流量统计（协议无关 WebSocket 中继）</div>

    <div id="authCard" class="card">
      <div class="row">
        <label style="flex:1; min-width: 240px;">
          Admin Token（位于服务器 /opt/cmux-relay/.env 中的 RELAY_ADMIN_TOKEN）
          <input id="adminTokenInput" type="password" placeholder="粘贴 RELAY_ADMIN_TOKEN..." />
        </label>
        <button onclick="login()">登录控制台</button>
      </div>
    </div>

    <div id="app" class="hidden">
      <div class="stats">
        <div class="stat"><div class="k">在线房间</div><div class="v" id="stRooms">0</div></div>
        <div class="stat"><div class="k">在线连接（Host + Client）</div><div class="v" id="stConns">0</div></div>
        <div class="stat"><div class="k">Key 总数（启用 / 全部）</div><div class="v" id="stKeys">0 / 0</div></div>
        <div class="stat"><div class="k">累计总流量</div><div class="v" id="stTraffic">0 B</div></div>
      </div>

      <div class="card">
        <div style="font-weight:600;margin-bottom:10px;">创建新 Key</div>
        <div class="row">
          <label>备注名称<input id="newLabel" placeholder="例如：张三的 Mac" /></label>
          <label>最大房间数<input id="newMaxRooms" type="number" value="2" min="1" max="100" style="width:95px" /></label>
          <label>最大连接数<input id="newMaxConns" type="number" value="6" min="1" max="200" style="width:95px" /></label>
          <label>流量上限 MB（0=不限）<input id="newLimitMB" type="number" value="0" min="0" style="width:130px" /></label>
          <button onclick="createKey()">+ 生成 Key</button>
          <button class="ghost" onclick="refresh()">刷新</button>
          <button class="ghost" onclick="logout()">退出</button>
        </div>
      </div>

      <div class="card">
        <div style="font-weight:600;margin-bottom:10px;">Key 列表与流量统计（每 5 秒自动刷新）</div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>备注 / Key</th>
                <th>状态</th>
                <th>在线房间</th>
                <th>在线连接</th>
                <th>流量（入 / 出 / 总）</th>
                <th>最近活跃</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody id="keyTbody"></tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
  <div id="toast" class="toast hidden"></div>

  <script>
    const API_BASE = location.pathname.replace(/\\/admin\\/?$/, '') + '/admin/api';
    const STORAGE_KEY = 'cmux_relay_admin_token';
    let token = localStorage.getItem(STORAGE_KEY) || '';
    let timer = null;

    function showToast(msg) {
      const el = document.getElementById('toast');
      el.textContent = msg;
      el.classList.remove('hidden');
      setTimeout(() => el.classList.add('hidden'), 2600);
    }

    function fmtBytes(b) {
      if (!b || b < 1024) return (b || 0) + ' B';
      if (b < 1024 * 1024) return (b / 1024).toFixed(1) + ' KB';
      if (b < 1024 * 1024 * 1024) return (b / (1024 * 1024)).toFixed(2) + ' MB';
      return (b / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
    }

    function fmtTime(ts) {
      if (!ts) return '从未使用';
      return new Date(ts).toLocaleString();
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
        logout();
        throw new Error('Admin Token 无效');
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || '请求失败');
      return data;
    }

    async function login() {
      token = document.getElementById('adminTokenInput').value.trim();
      if (!token) return showToast('请输入 Admin Token');
      localStorage.setItem(STORAGE_KEY, token);
      await refresh();
    }

    function logout() {
      token = '';
      localStorage.removeItem(STORAGE_KEY);
      if (timer) clearInterval(timer);
      document.getElementById('app').classList.add('hidden');
      document.getElementById('authCard').classList.remove('hidden');
    }

    async function refresh() {
      try {
        const data = await api('/overview');
        document.getElementById('authCard').classList.add('hidden');
        document.getElementById('app').classList.remove('hidden');
        document.getElementById('stRooms').textContent = data.summary.activeRooms;
        document.getElementById('stConns').textContent = data.summary.activeConnections;
        document.getElementById('stKeys').textContent = data.summary.enabledKeys + ' / ' + data.summary.totalKeys;
        document.getElementById('stTraffic').textContent = fmtBytes(data.summary.totalBytes);
        renderTable(data.keys);
        if (!timer) timer = setInterval(refresh, 5000);
      } catch (e) {
        showToast(e.message);
      }
    }

    function esc(s) {
      return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    }

    function renderTable(keys) {
      const tbody = document.getElementById('keyTbody');
      tbody.innerHTML = keys.map(k => {
        const limitText = k.trafficLimitBytes > 0 ? ' / ' + fmtBytes(k.trafficLimitBytes) : '';
        return \`<tr>
          <td>
            <div style="font-weight:600">\${esc(k.label)}</div>
            <div class="mono" style="color:var(--muted)">\${esc(k.key)}</div>
          </td>
          <td><span class="pill \${k.enabled ? 'on' : 'off'}">\${k.enabled ? '启用' : '已禁用'}</span></td>
          <td class="mono">\${k.activeRooms} / \${k.maxRooms}</td>
          <td class="mono">\${k.activeConnections} / \${k.maxConnections}</td>
          <td class="mono">
            <div>\${fmtBytes(k.totalBytes)}\${limitText}</div>
            <div style="color:var(--muted);font-size:11px">↑\${fmtBytes(k.bytesIn)} · ↓\${fmtBytes(k.bytesOut)} · \${k.messagesCount}条</div>
          </td>
          <td style="font-size:12px;color:var(--muted)">\${fmtTime(k.lastUsedAt)}</td>
          <td>
            <div class="actions">
              <button class="ghost sm" onclick="copyText('\${esc(k.key)}')">复制Key</button>
              <button class="ghost sm" onclick="editQuota('\${k.id}', \${k.maxRooms}, \${k.maxConnections}, \${Math.round((k.trafficLimitBytes||0)/1048576)})">改配额</button>
              <button class="warn sm" onclick="toggleKey('\${k.id}', \${!k.enabled})">\${k.enabled ? '禁用并踢出' : '启用'}</button>
              <button class="ghost sm" onclick="resetTraffic('\${k.id}')">清零流量</button>
              <button class="danger sm" onclick="deleteKey('\${k.id}', '\${esc(k.label)}')">删除</button>
            </div>
          </td>
        </tr>\`;
      }).join('');
    }

    async function copyText(t) {
      try { await navigator.clipboard.writeText(t); showToast('已复制: ' + t); }
      catch { prompt('请手动复制:', t); }
    }

    async function createKey() {
      try {
        const res = await api('/keys', {
          method: 'POST',
          body: JSON.stringify({
            label: document.getElementById('newLabel').value.trim() || 'New User',
            maxRooms: Number(document.getElementById('newMaxRooms').value || 2),
            maxConnections: Number(document.getElementById('newMaxConns').value || 6),
            trafficLimitMB: Number(document.getElementById('newLimitMB').value || 0),
          })
        });
        document.getElementById('newLabel').value = '';
        showToast('已创建 Key: ' + res.key.key);
        await refresh();
      } catch (e) { showToast(e.message); }
    }

    async function toggleKey(id, enabled) {
      try {
        await api('/keys/' + id, { method: 'PATCH', body: JSON.stringify({ enabled }) });
        showToast(enabled ? '已启用' : '已禁用并断开所有在线连接');
        await refresh();
      } catch (e) { showToast(e.message); }
    }

    async function editQuota(id, curRooms, curConns, curMB) {
      const r = prompt('最大房间数:', String(curRooms)); if (r === null) return;
      const c = prompt('最大连接数:', String(curConns)); if (c === null) return;
      const m = prompt('流量上限 MB（0=不限）:', String(curMB)); if (m === null) return;
      try {
        await api('/keys/' + id, {
          method: 'PATCH',
          body: JSON.stringify({ maxRooms: Number(r), maxConnections: Number(c), trafficLimitMB: Number(m) })
        });
        showToast('配额已更新');
        await refresh();
      } catch (e) { showToast(e.message); }
    }

    async function resetTraffic(id) {
      if (!confirm('确认将该 Key 的累计流量清零？')) return;
      try {
        await api('/keys/' + id, { method: 'PATCH', body: JSON.stringify({ resetTraffic: true }) });
        showToast('流量已清零');
        await refresh();
      } catch (e) { showToast(e.message); }
    }

    async function deleteKey(id, label) {
      if (!confirm('确认删除 Key「' + label + '」并断开其所有在线连接？')) return;
      try {
        await api('/keys/' + id, { method: 'DELETE' });
        showToast('已删除');
        await refresh();
      } catch (e) { showToast(e.message); }
    }

    if (token) { refresh(); }
  </script>
</body>
</html>`;
