(() => {
  let dashboardData = null;
  let selectedTab = 'overview';
  let loading = false;
  let supportRefreshTimer = null;
  let supportRefreshBusy = false;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
  const call = async (path, options = {}) => {
    let response;
    try { response = await fetch(path, { ...options, headers: { 'Content-Type':'application/json', Authorization:`Bearer ${localStorage.getItem('xcrow_token')}`, ...(options.headers || {}) } }); }
    catch { throw new Error('XCROW could not reach the administrator service. Check your connection and retry.'); }
    const data = response.headers.get('content-type')?.includes('application/json') ? await response.json().catch(() => null) : null;
    if (!response.ok) throw new Error(data?.error || 'The administrator service could not load.');
    return data;
  };
  const style = document.createElement('style'); style.textContent = '.admin-shell{max-width:1120px}.admin-top{align-items:flex-start;display:flex;gap:15px;justify-content:space-between;margin-bottom:23px}.admin-top h2{margin:4px 0}.admin-refresh{background:#fff;border:1px solid #bfdbfe;border-radius:7px;color:#1d4ed8;font-weight:700;padding:10px 13px}.admin-tabs{display:grid;gap:12px;grid-template-columns:repeat(4,1fr);margin-bottom:22px}.admin-tab{background:#fff;border:1px solid #dce3ed;border-radius:10px;color:#172033;padding:17px;text-align:left}.admin-tab:hover,.admin-tab.active{border-color:#2563eb;box-shadow:0 6px 18px #2563eb16}.admin-tab small{color:#64748b;display:block;font-size:11px}.admin-tab b{color:#2563eb;display:block;font-size:28px;margin:5px 0}.admin-pane{background:#fff;border:1px solid #dce3ed;border-radius:10px;padding:20px}.admin-pane h3{font-size:17px;margin:0 0 16px}.admin-table{border-collapse:collapse;width:100%}.admin-table th{color:#64748b;font-size:10px;letter-spacing:.06em;text-align:left;text-transform:uppercase}.admin-table td,.admin-table th{border-bottom:1px solid #e7edf5;padding:11px 7px;vertical-align:top}.admin-table td{font-size:12px}.admin-table td small{color:#64748b}.admin-search{border:1px solid #cbd5e1;border-radius:7px;margin:0 0 14px;padding:10px;width:100%}.admin-deal-card{border:1px solid #e0e7ef;border-radius:8px;margin:10px 0;padding:14px}.admin-deal-card h4{font-size:14px;margin:0 0 7px}.admin-deal-card p{font-size:12px;line-height:1.6;margin:6px 0}.admin-actions{display:flex;flex-wrap:wrap;gap:7px;margin-top:10px}.admin-actions button{font-size:11px}.admin-empty{color:#64748b;padding:20px 0}.admin-error{background:#fff1f2;border:1px solid #fecdd3;border-radius:10px;color:#9f1239;padding:20px}.admin-error button{margin-top:12px}@media(max-width:720px){.admin-tabs{grid-template-columns:1fr 1fr}.admin-top{align-items:stretch;flex-direction:column}.admin-table{display:block;overflow-x:auto;white-space:nowrap}}'; document.head.append(style);
  function panel() { return document.querySelector('#admin-view'); }
  function setAdminView() { document.querySelectorAll('.view').forEach(view => view.hidden = true); panel().hidden = false; }
  function showStructuredAdmin() {
    let target = panel();
    if (!target) { target = document.createElement('div'); target.id = 'admin-view'; target.className = 'view'; document.querySelector('.workspace')?.append(target); }
    if (!target) return;
    target.dataset.structured = '1';
    setAdminView();
    load();
  }
  function stopSupportPolling() { if (supportRefreshTimer) clearInterval(supportRefreshTimer); supportRefreshTimer = null; }
  function startSupportPolling() {
    stopSupportPolling();
    supportRefreshTimer = setInterval(async () => {
      if (selectedTab !== 'support' || document.hidden || supportRefreshBusy) return;
      supportRefreshBusy = true;
      try { await loadSupportTickets(); } finally { supportRefreshBusy = false; }
    }, 2000);
  }
  // This replaces the earlier lightweight renderer. One renderer owns the
  // administrator panel, preventing panels from intermittently replacing one another.
  window.showAdmin = showStructuredAdmin;
  function renderMembers(data) { return data.members.length ? `<table class="admin-table"><thead><tr><th>Member</th><th>Registered email</th><th>Joined</th><th>Account</th><th>Actions</th></tr></thead><tbody>${data.members.map(member => `<tr><td><b>${esc(member.name)}</b></td><td>${esc(member.email)}</td><td>${new Date(member.joinedAt).toLocaleDateString()}</td><td>${member.accountDisabled ? '<span style="color:#b91c1c;font-weight:700">Disabled</span>' : '<span style="color:#15803d;font-weight:700">Active</span>'}</td><td><button class="copy" data-member-toggle="${esc(member.id)}" data-disabled="${member.accountDisabled ? 'true' : 'false'}">${member.accountDisabled ? 'Enable' : 'Disable'}</button> <button class="copy" style="border-color:#fecaca;color:#b91c1c" data-member-delete="${esc(member.id)}" data-member-email="${esc(member.email)}">Delete data</button></td></tr>`).join('')}</tbody></table><p class="admin-empty">Disabling blocks sign-in and keeps records. Permanent deletion removes the account and its escrow history; it is blocked while any escrow is still active.</p>` : '<p class="admin-empty">No registered members yet.</p>'; }
  let supportLoading = false;
  async function loadSupportTickets() {
    const host = panel()?.querySelector('#support-inbox');
    if (!host || supportLoading) return;
    supportLoading = true;
    try {
      const tickets = await call('/api/admin/support-tickets');
      const snapshot = JSON.stringify(tickets);
      if (host.dataset.snapshot === snapshot) return;
      const pageScroll = window.scrollY;
      const chatScroll = new Map([...host.querySelectorAll('[data-ticket-messages]')].map(chat => [chat.dataset.ticketMessages, { top: chat.scrollTop, atBottom: chat.scrollHeight - chat.clientHeight - chat.scrollTop < 32 }]));
      const replyDrafts = new Map([...host.querySelectorAll('[data-support-reply]')].map(input => [input.dataset.supportReply, input.value]));
      const activeReply = document.activeElement?.matches('[data-support-reply]') ? { id:document.activeElement.dataset.supportReply, start:document.activeElement.selectionStart, end:document.activeElement.selectionEnd } : null;
      const supportNames = ['XCROW Support', 'Escrow live support'];
      const currentId = String(window.xcrowState?.user?.id || '');
      const activeEscrows = (dashboardData?.escrows || []).filter(deal => !['Closed','Released','Refunded'].includes(deal.status) && deal.parties?.some(person => supportNames.includes(person.name) || (person.role === 'third_party' && currentId && String(person.user) === currentId)));
      const escrowHtml = activeEscrows.length ? activeEscrows.map(deal => `<article class="admin-deal-card"><h4>${esc(deal.code)} · ${esc(deal.title)}</h4><p><span class="status">${esc(deal.status)}</span> · ${esc(deal.parties.map(person => person.name).join(' · '))}</p><div class="admin-actions"><button class="button" data-active-chat="${deal._id}">Open active conversation</button>${deal.status === 'Appeal review' ? `<button class="copy" data-resolve-appeal="${deal._id}">Resolve appeal</button>` : ''}</div></article>`).join('') : '<p class="admin-empty">No active escrow support conversations.</p>';
      const ticketHtml = tickets.length ? tickets.map(ticket => `<article class="admin-deal-card"><h4>${esc(ticket.code || 'Direct support')} · ${esc(ticket.userName)} <span class="status">Active</span></h4><p>${esc(ticket.email || 'Guest')} · ${esc(ticket.category || 'General')} · ${esc(ticket.priority || 'normal')}</p><div class="chat" data-ticket-messages="${ticket._id}" style="max-height:320px;overflow:auto">${(ticket.messages || []).map(message => `<p><b>${esc(message.sender)}</b><span>${esc(message.body)}</span><small>${new Date(message.at).toLocaleString()}</small></p>`).join('')}</div><textarea data-support-reply="${ticket._id}" maxlength="1500" placeholder="Reply as Escrow live support" style="width:100%;margin:8px 0;padding:10px"></textarea><button class="button" data-support-send="${ticket._id}">Send reply</button><button class="copy" data-support-status="${ticket._id}">Resolve conversation</button></article>`).join('') : '<p class="admin-empty">No active direct support conversations.</p>';
      host.innerHTML = `<h3>Active escrow conversations</h3>${escrowHtml}<h3 style="margin-top:24px">Active direct support conversations</h3>${ticketHtml}`;
      host.dataset.snapshot = snapshot;
      host.querySelectorAll('[data-ticket-messages]').forEach(chat => {
        const prior = chatScroll.get(chat.dataset.ticketMessages);
        if (prior) chat.scrollTop = prior.atBottom ? chat.scrollHeight : prior.top;
      });
      host.querySelectorAll('[data-support-reply]').forEach(input => {
        if (replyDrafts.has(input.dataset.supportReply)) input.value = replyDrafts.get(input.dataset.supportReply);
      });
      if (activeReply) { const input = host.querySelector(`[data-support-reply="${activeReply.id}"]`); input?.focus({ preventScroll:true }); input?.setSelectionRange(activeReply.start, activeReply.end); }
      window.scrollTo(0, pageScroll);
      host.querySelectorAll('[data-active-chat]').forEach(button => button.onclick = () => openGroupChat(button.dataset.activeChat));
      host.querySelectorAll('[data-resolve-appeal]').forEach(button => button.onclick = async () => { button.disabled = true; try { await call(`/api/admin/deals/${button.dataset.resolveAppeal}/resolve-appeal`, { method:'POST' }); await load(); } catch (error) { alert(error.message); button.disabled = false; } });
      host.querySelectorAll('[data-support-send]').forEach(button => button.onclick = async () => { const input = host.querySelector(`[data-support-reply="${button.dataset.supportSend}"]`); const body = input.value.trim(); if (!body) return alert('Write a reply first.'); button.disabled = true; button.textContent = 'Sending…'; try { const updated = await call(`/api/admin/support-tickets/${button.dataset.supportSend}/reply`, { method:'POST', body:JSON.stringify({ body }) }); input.value = ''; const latestChat = host.querySelector(`[data-ticket-messages="${button.dataset.supportSend}"]`); if (latestChat) { latestChat.innerHTML = (updated.messages || []).map(message => `<p><b>${esc(message.sender)}</b><span>${esc(message.body)}</span><small>${new Date(message.at).toLocaleString()}</small></p>`).join(''); latestChat.scrollTop = latestChat.scrollHeight; } host.dataset.snapshot = ''; await loadSupportTickets(); } catch (error) { alert(error.message); } finally { button.disabled = false; button.textContent = 'Send reply'; } });
      host.querySelectorAll('[data-support-status]').forEach(button => button.onclick = async () => { try { await call(`/api/admin/support-tickets/${button.dataset.supportStatus}/status`, { method:'PATCH', body:JSON.stringify({ status:'resolved' }) }); await loadSupportTickets(); } catch (error) { alert(error.message); } });
    } catch (error) { host.innerHTML = `<div class="admin-error"><b>Conversations could not load.</b><p>${esc(error.message)}</p><button class="button" type="button" id="support-retry">Retry conversations</button></div>`; host.querySelector('#support-retry').onclick = () => loadSupportTickets(); } finally { supportLoading = false; }
  }  function controls(deal) { const closed = deal.status === 'Closed'; const canFund = !closed && !['Funded','Release processing','Refund processing','Released','Refunded'].includes(deal.status); return `<div class="admin-actions">${deal.currency === 'USDT' && canFund ? `<button class="button" data-mark="${deal._id}">✔ Mark funded</button>` : ''}${deal.currency === 'KES' && canFund ? `<button class="button" data-mpesa="${deal._id}">✔ Mark M-Pesa received</button>` : ''}${deal.status === 'Release processing' ? `<button class="button" data-complete="${deal._id}">🔐 Release funds</button>` : ''}${deal.status === 'Refund processing' ? `<button class="button" data-complete-refund="${deal._id}">↩ Complete refund</button>` : ''}${closed ? `<small style="color:#b91c1c;font-weight:700">Escrow session closed</small>` : `<button class="copy" data-support="${deal._id}">🛡️ Add support</button><button class="copy" data-dispute="${deal._id}">⚖️ Dispute review</button><button class="button" data-chat="${deal._id}">🎧 Open group chat</button>`}</div>`; }
  function renderDeals(deals, caption) { return `<h3>${caption}</h3><input class="admin-search" id="admin-search" placeholder="Search escrow code, title, status, name, or email"><div id="admin-deal-results">${dealCards(deals)}</div>`; }
  function dealCards(deals) { return deals.length ? deals.map(deal => `<article class="admin-deal-card" data-deal="${esc(JSON.stringify(deal).toLowerCase())}"><h4>${esc(deal.code)} · ${esc(deal.title)}</h4><p><span class="status">${esc(deal.status)}</span> · ${Number(deal.fee?.buyerTotal || deal.amount || 0).toLocaleString()} ${esc(deal.currency)}${deal.currency === 'USDT' ? ` · ${esc(deal.cryptoChain || 'TRC20')}` : ''}</p><p>${deal.parties.map(person => `${esc(person.name)} <small>(${esc(person.role)}) · ${esc(person.email)}</small>`).join('<br>')}</p>${controls(deal)}</article>`).join('') : '<p class="admin-empty">Nothing to show here.</p>'; }
  function renderPane() { const data = dashboardData; if (!data) return; const actionableStatuses = ['Ready to deposit','Deposit prompt sent','Deposit prompt resent','Checkout opened','Awaiting TRC20 confirmation','Awaiting BEP20 confirmation','Release processing','Refund processing']; const actionQueue = data.escrows.filter(deal => actionableStatuses.includes(deal.status)); const pending = data.cryptoPending || data.trc20Pending || []; const pendingCount = data.counts.cryptoPending ?? data.counts.trc20Pending ?? pending.length; const actionLabel = value => /manual|confirm/i.test(value) ? 'Funded' : /complete/i.test(value) ? 'Released' : value; let html = ''; if (selectedTab === 'overview') html = `<h3>Action queue</h3><p class="admin-empty">Fund payments and complete releases or refunds from here.</p>${dealCards(actionQueue)}<h3 style="margin-top:25px">Recent activity</h3>${data.actions.slice(0,8).map(action => `<p><b>${esc(actionLabel(action.action))}</b> · ${esc(action.note || '')}<br><small>${new Date(action.createdAt).toLocaleString()}</small></p>`).join('') || '<p class="admin-empty">No administrator actions recorded yet.</p>'}`; if (selectedTab === 'members') html = `<h3>Registered members</h3>${renderMembers(data)}`; if (selectedTab === 'escrows') html = renderDeals(data.escrows, `All escrows (${data.escrows.length})`); if (selectedTab === 'pending') html = renderDeals(pending, `Crypto pending confirmations (${pending.length})`); if (selectedTab === 'support') html = '<h3>Escrow live support conversations</h3><div id="support-inbox">Loading conversations…</div>'; panel().innerHTML = `<div class="admin-shell"><div class="admin-top"><div><span class="tag">XCROW ADMIN</span><h2>Operations dashboard</h2></div><button class="admin-refresh" id="admin-refresh">Refresh data ↻</button></div><div class="admin-tabs"><button class="admin-tab ${selectedTab === 'overview' ? 'active':''}" data-tab="overview"><small>Action queue</small><b>${actionQueue.length}</b>Active actions</button><button class="admin-tab ${selectedTab === 'members' ? 'active':''}" data-tab="members"><small>Accounts</small><b>${data.counts.members}</b>Registered members</button><button class="admin-tab ${selectedTab === 'escrows' ? 'active':''}" data-tab="escrows"><small>Transactions</small><b>${data.counts.escrows}</b>All escrows</button><button class="admin-tab ${selectedTab === 'pending' ? 'active':''}" data-tab="pending"><small>Verify funds</small><b>${pendingCount}</b>Crypto pending</button><button class="admin-tab ${selectedTab === 'support' ? 'active':''}" data-tab="support"><small>Active conversations</small><b>↗</b>Live support</button></div><section class="admin-pane">${html}</section></div>`; bind(); if (selectedTab === 'support') { loadSupportTickets(); startSupportPolling(); } else stopSupportPolling(); }
  async function openGroupChat(id) {
    const deal = dashboardData?.escrows.find(item => item._id === id);
    if (!deal) return;
    const currentId = String(window.xcrowState?.user?.id || '');
    const supportAdded = deal.parties?.some(person => ['XCROW Support','Escrow live support'].includes(person.name) || (person.role === 'third_party' && currentId && String(person.user) === currentId));
    if (!supportAdded) return alert('Escrow live support has not been added to this conversation yet.');
    try {
      const dialog = document.createElement('dialog');
      dialog.innerHTML = `<form class="modal" style="width:min(650px,calc(100vw - 28px))"><button class="close" type="button">×</button><span class="tag">🎧 ESCROW LIVE SUPPORT · ${esc(deal.code)}</span><h2>${esc(deal.title)}</h2><p class="detail-meta">Active escrow conversation · ${esc(deal.status)}</p><div id="admin-group-messages" class="chat" style="max-height:340px;overflow:auto"></div><input name="body" maxlength="1500" placeholder="Message this escrow group as Escrow live support" required style="width:100%;margin:12px 0;padding:10px"><small class="message" aria-live="polite"></small><button class="button" type="submit">Send message</button></form>`;
      document.body.append(dialog); dialog.showModal();
      const box = dialog.querySelector('#admin-group-messages');
      let messageSnapshot = '';
      let currentMessages = [];
      const renderMessages = entries => {
        const snapshot = JSON.stringify(entries);
        currentMessages = entries;
        if (snapshot === messageSnapshot) return;
        const wasAtBottom = box.scrollHeight - box.clientHeight - box.scrollTop < 32;
        const previousTop = box.scrollTop;
        box.innerHTML = entries.map(message => `<p><b>${esc(message.senderName)}</b><span>${esc(message.body)}</span><small>${new Date(message.createdAt).toLocaleString()}</small></p>`).join('') || '<small>No messages yet.</small>';
        box.scrollTop = wasAtBottom ? box.scrollHeight : previousTop;
        messageSnapshot = snapshot;
      };
      let refreshing = false;
      const refresh = async () => { if (refreshing || !dialog.open || document.hidden) return; refreshing = true; try { const messages = await call(`/api/deals/${id}/messages`); if (dialog.open) renderMessages(messages); } catch (error) { const status = dialog.querySelector('.message'); if (status) status.textContent = `Could not refresh this conversation: ${error.message}`; } finally { refreshing = false; } };
      renderMessages(await call(`/api/deals/${id}/messages`));
      const timer = setInterval(refresh, 2000);
      const close = () => { clearInterval(timer); dialog.close(); dialog.remove(); };
      dialog.querySelector('.close').onclick = close; dialog.addEventListener('close', () => clearInterval(timer), { once:true });
      dialog.querySelector('form').onsubmit = async event => { event.preventDefault(); const form=event.currentTarget; const input=form.elements.body; const send=form.querySelector('[type="submit"]'); const body=String(input.value||'').trim(); if (!body || send.disabled) return; send.disabled=true; send.textContent='Sending…'; try { const sent = await call(`/api/deals/${id}/messages`, { method:'POST', body:JSON.stringify({ body }) }); input.value=''; currentMessages = [...currentMessages, sent]; renderMessages(currentMessages); form.querySelector('.message').textContent='Message sent.'; await refresh(); } catch (error) { form.querySelector('.message').textContent=error.message; } finally { send.disabled=false; send.textContent='Send message'; } };
    } catch (error) { alert(error.message); }
  }  function bind() { panel().querySelector('#admin-refresh').onclick = load; panel().querySelectorAll('[data-tab]').forEach(button => button.onclick = () => { selectedTab = button.dataset.tab; renderPane(); });panel().querySelectorAll('[data-member-toggle]').forEach(button => button.onclick = async () => { const disabled = button.dataset.disabled !== 'true'; if (!confirm(`${disabled ? 'Disable' : 'Enable'} this member account?${disabled ? ' They will be signed out and cannot sign in until enabled.' : ''}`)) return; button.disabled = true; try { await call(`/api/admin/members/${button.dataset.memberToggle}/status`, { method:'PATCH', body:JSON.stringify({ disabled }) }); await load(); } catch (error) { alert(error.message); button.disabled = false; } }); panel().querySelectorAll('[data-member-delete]').forEach(button => button.onclick = async () => { const email = button.dataset.memberEmail; const typed = prompt(`Permanently delete this member account and all associated support messages and escrow records? This cannot be undone. Enter ${email} to confirm:`); if (typed === null) return; if (typed.trim().toLowerCase() !== email.toLowerCase()) return alert('The email did not match. Nothing was deleted.'); if (!confirm(`Final confirmation: permanently delete ${email} and all associated data?`)) return; button.disabled = true; try { await call(`/api/admin/members/${button.dataset.memberDelete}`, { method:'DELETE', body:JSON.stringify({ confirmEmail:typed }) }); await load(); } catch (error) { alert(error.message); button.disabled = false; } }); panel().querySelector('#admin-search')?.addEventListener('input', event => { panel().querySelectorAll('[data-deal]').forEach(card => card.hidden = !card.dataset.deal.includes(event.target.value.toLowerCase())); }); panel().querySelectorAll('[data-mark]').forEach(button => button.onclick = async () => { const hash = prompt('Optional TRC20 transaction hash:') ?? ''; try { await call(`/api/admin/deals/${button.dataset.mark}/mark-crypto-funded`, { method:'POST', body:JSON.stringify({ transactionHash:hash }) }); await load(); } catch (error) { alert(error.message); } }); panel().querySelectorAll('[data-mpesa]').forEach(button => button.onclick = async () => { const reference = prompt('Optional M-Pesa transaction code:') ?? ''; try { await call(`/api/admin/deals/${button.dataset.mpesa}/mark-mpesa-received`, { method:'POST', body:JSON.stringify({ reference }) }); await load(); } catch (error) { alert(error.message); } }); panel().querySelectorAll('[data-complete]').forEach(button => button.onclick = async () => { try { await call(`/api/admin/deals/${button.dataset.complete}/complete`, { method:'POST' }); await load(); } catch (error) { alert(error.message); } }); panel().querySelectorAll('[data-complete-refund]').forEach(button => button.onclick = async () => { try { await call(`/api/admin/deals/${button.dataset.completeRefund}/complete-refund`, { method:'POST' }); await load(); } catch (error) { alert(error.message); } }); panel().querySelectorAll('[data-support]').forEach(button => button.onclick = async () => { try { await call(`/api/admin/deals/${button.dataset.support}/support`, { method:'POST' }); await load(); } catch (error) { alert(error.message); } }); panel().querySelectorAll('[data-dispute]').forEach(button => button.onclick = async () => { const note = prompt('Dispute note for participants:') ?? ''; try { await call(`/api/admin/deals/${button.dataset.dispute}/dispute`, { method:'POST', body:JSON.stringify({ note }) }); await load(); } catch (error) { alert(error.message); } }); panel().querySelectorAll('[data-chat]').forEach(button => button.onclick = () => openGroupChat(button.dataset.chat)); }
  async function load() { if (loading || location.hash !== '#admin') return; loading = true; const target = panel(); if (!target) { loading = false; return; } target.dataset.portalReady = '1'; setAdminView(); target.innerHTML = '<div class="admin-shell"><span class="tag">XCROW ADMIN</span><h2>Loading secure operations…</h2></div>'; try { dashboardData = await call('/api/admin/portal'); renderPane(); } catch (error) { target.innerHTML = `<div class="admin-shell admin-error"><b>Dashboard could not load.</b><p>${esc(error.message)}</p><button class="button" id="admin-retry">Try again</button></div>`; target.querySelector('#admin-retry').onclick = () => load(); } finally { loading = false; } }
  async function ensureMpesaControl() {
    const host = panel()?.querySelector('.admin-shell');
    if (!host || host.querySelector('#mpesa-operations-control') || host.dataset.mpesaControlLoading) return;
    host.dataset.mpesaControlLoading = '1';
    try {
      const settings = await call('/api/admin/settings/mpesa');
      if (!host.isConnected || host.querySelector('#mpesa-operations-control')) return;
      const control = document.createElement('section'); control.id = 'mpesa-operations-control';
      control.style.cssText = 'align-items:center;background:#f8fafc;border:1px solid #dce3ed;border-radius:10px;display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;margin:0 0 18px;padding:16px';
      host.insertBefore(control, host.querySelector('.admin-tabs'));
      const render = paused => { control.innerHTML = `<div><b style="color:${paused ? '#b91c1c' : '#14532d'}">📲 M-Pesa payments ${paused ? 'paused' : 'active'}</b><p style="color:#64748b;font-size:12px;margin:5px 0 0">${paused ? 'New M-Pesa prompts are blocked for all members.' : 'Members can start M-Pesa payment prompts.'}</p></div><button class="${paused ? 'button' : 'copy'}" type="button">${paused ? '▶ Resume M-Pesa payments' : '⏸ Pause M-Pesa payments'}</button>`; control.querySelector('button').onclick = async event => { const button = event.currentTarget; button.disabled = true; try { const result = await call('/api/admin/settings/mpesa', { method:'PUT', body:JSON.stringify({ paused:!paused }) }); render(result.mpesaPaused); } catch (error) { alert(error.message); button.disabled = false; } }; };
      render(settings.mpesaPaused);
    } catch (error) { console.warn('Could not load M-Pesa operations setting:', error.message); }
    finally { delete host.dataset.mpesaControlLoading; }
  }
  async function ensureMaintenanceControl() {
    const host = panel()?.querySelector('.admin-shell');
    if (!host || host.querySelector('#maintenance-operations-control') || host.dataset.maintenanceControlLoading) return;
    host.dataset.maintenanceControlLoading = '1';
    try {
      const settings = await call('/api/admin/settings/maintenance');
      if (!host.isConnected || host.querySelector('#maintenance-operations-control')) return;
      const control = document.createElement('section'); control.id = 'maintenance-operations-control';
      control.style.cssText = 'align-items:center;background:#fff7ed;border:1px solid #fed7aa;border-radius:10px;display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;margin:0 0 18px;padding:16px';
      host.insertBefore(control, host.querySelector('.admin-tabs'));
      const render = enabled => { control.innerHTML = `<div><b style="color:${enabled ? '#b91c1c' : '#14532d'}">🛠️ Site maintenance ${enabled ? 'ON' : 'OFF'}</b><p style="color:#64748b;font-size:12px;margin:5px 0 0">${enabled ? 'Visitors see the maintenance page. This admin panel stays available at /admin.' : 'Visitors can access XCROW normally.'}</p></div><button class="${enabled ? 'button' : 'copy'}" type="button">${enabled ? 'Turn maintenance off' : 'Turn maintenance on'}</button>`; control.querySelector('button').onclick = async event => { const button = event.currentTarget; if (!enabled && !confirm('Turn on maintenance mode? Members will see the maintenance page while this admin panel stays available.')) return; button.disabled = true; try { const result = await call('/api/admin/settings/maintenance', { method:'PUT', body:JSON.stringify({ enabled:!enabled }) }); render(result.maintenanceMode); } catch (error) { alert(error.message); button.disabled = false; } }; };
      render(settings.maintenanceMode);
    } catch (error) { console.warn('Could not load maintenance setting:', error.message); }
    finally { delete host.dataset.maintenanceControlLoading; }
  }  setInterval(() => { if (location.hash === '#admin' && window.xcrowState?.user?.admin) { if (!document.querySelector('#admin-view')?.dataset.structured) showStructuredAdmin(); ensureMpesaControl(); ensureMaintenanceControl(); } }, 2500);
  setInterval(() => { if (location.hash === '#admin' && selectedTab === 'support') loadSupportTickets(); }, 8000);
  // Do not observe the entire document. Settlement updates change many DOM
  // nodes and a global observer can recursively reload the admin dashboard.
})();
