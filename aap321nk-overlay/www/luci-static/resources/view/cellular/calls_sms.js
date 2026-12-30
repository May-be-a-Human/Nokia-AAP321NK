'use strict';
'require view';
'require rpc';
'require poll';

var CACHE_KEY = 'luci_calls_sms_status_cache_v1';

var callCallsSmsStatus = rpc.declare({
	object: 'luci.calls_sms',
	method: 'status',
	params: [ 'force' ]
});

function saveBrowserCache(data) {
	try {
		if (data && (data.bridge_detected || (data.sms && data.sms.length))) {
			localStorage.setItem(CACHE_KEY, JSON.stringify({
				saved_at: Date.now(),
				data: data
			}));
		}
	} catch (e) {}
}

function loadBrowserCache() {
	try {
		var raw = localStorage.getItem(CACHE_KEY);
		if (!raw) return null;
		var obj = JSON.parse(raw);
		if (obj && obj.data) return obj;
	} catch (e) {}
	return null;
}

function makeTable(rows) {
	return E('table', { 'class': 'table' }, rows.map(function(r) {
		return E('tr', { 'class': 'tr' }, [
			E('td', { 'class': 'td left', 'style': 'width:34%;font-weight:500;' }, r[0]),
			E('td', { 'class': 'td left' }, r[1])
		]);
	}));
}

function settingsButton() {
	return E('button', {
		'class': 'cbi-button cbi-button-neutral',
		'style': 'margin-left:8px;',
		'click': function() {
			window.location.href = L.url('admin/cellular_status/settings');
		}
	}, _('⚙ Open Settings'));
}

function renderSms(container, d) {
	var nodes = [];
	var smsList = (d && d.sms) || [];

	if (d && d.sms_error) {
		nodes.push(E('div', { 'class': 'cbi-section' }, [
			E('p', { 'class': 'alert-message warning' }, d.sms_error),
			E('div', { 'style': 'margin-top:8px;' }, [ settingsButton() ])
		]));
	}

	var smsRows = [
		E('tr', { 'class': 'tr table-titles' }, [
			E('th', { 'class': 'th' }, _('Time')),
			E('th', { 'class': 'th' }, _('From')),
			E('th', { 'class': 'th' }, _('Message')),
			E('th', { 'class': 'th' }, _('Status'))
		])
	];

	if (smsList.length) {
		smsList.forEach(function(m) {
			smsRows.push(E('tr', { 'class': 'tr' }, [
				E('td', { 'class': 'td', 'style': 'white-space:nowrap;' }, m.time || '-'),
				E('td', { 'class': 'td', 'style': 'word-break:break-word;' }, m.peer || '-'),
				E('td', { 'class': 'td', 'style': 'white-space:pre-wrap;overflow-wrap:anywhere;' }, m.text || '-'),
				E('td', {
					'class': 'td',
					'style': m.unread ? 'white-space:nowrap;font-weight:600;' : 'white-space:nowrap;'
				}, m.unread ? _('Unread') : _('Read'))
			]));
		});
	} else {
		smsRows.push(E('tr', { 'class': 'tr' }, [
			E('td', { 'class': 'td', 'colspan': '4' },
				(d && d.sms_error) ? _('SMS could not be loaded from the ODU.') : _('No SMS messages found on the ODU.'))
		]));
	}

	var title = (d && d.sms_source == 'sip-bridge') ? _('Recent SMS (SIP Bridge)') : _('Recent SMS (ODU)');
	nodes.push(E('div', { 'class': 'cbi-section' }, [
		E('h3', {}, title),
		E('table', { 'class': 'table' }, smsRows)
	]));

	container.appendChild(E('div', {}, nodes));
}

function renderCalls(container, d) {
	var nodes = [];
	var callList = (d && d.calls) || [];

	if (d && d.bridge_detected) {
		var feat = d.odu_features || {};
		nodes.push(E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, _('SIP Bridge Status')),
			makeTable([
				[ _('Bridge State'), d.running ? _('Running') : _('Configured (Stopped)') ],
				[ _('IMS Registration'), d.registration || '-' ],
				[ _('Detected Paths'), (d.paths && d.paths.length) ? d.paths.join(', ') : '-' ],
				[ _('Containers (crun)'), (d.containers && d.containers.length) ? d.containers.join(', ') : _('None') ],
				[ _('Listening SIP Ports'), d.ports || '-' ],
				[ _('ODU Capabilities'), d.odu_detected ? (_('Voice: ') + (feat.voice_enabled ? _('Enabled') : _('Disabled')) + _(' · SMS: ') + (feat.sms_enabled ? _('Enabled') : _('Disabled'))) : _('ODU not cached/connected') ]
			])
		]));
	} else {
		nodes.push(E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, _('SIP Bridge Status')),
			E('p', { 'class': 'alert-message info' },
				_('SIP Bridge is not configured. SMS is read directly from the ODU; received-call history requires a SIP/IMS client.'))
		]));
	}

	var callRows = [
		E('tr', { 'class': 'tr table-titles' }, [
			E('th', { 'class': 'th' }, _('Time')),
			E('th', { 'class': 'th' }, _('Peer')),
			E('th', { 'class': 'th' }, _('Direction / Status'))
		])
	];

	if (callList.length) {
		callList.forEach(function(c) {
			callRows.push(E('tr', { 'class': 'tr' }, [
				E('td', { 'class': 'td' }, c.time || '-'),
				E('td', { 'class': 'td' }, c.peer || '-'),
				E('td', { 'class': 'td' }, c.status || '-')
			]));
		});
	} else {
		callRows.push(E('tr', { 'class': 'tr' }, [
			E('td', { 'class': 'td', 'colspan': '3' },
				d && d.bridge_detected ? _('No recent calls recorded yet.') : _('Not available without a SIP bridge.'))
		]));
	}

	nodes.push(E('div', { 'class': 'cbi-section' }, [
		E('h3', {}, _('Recent Calls')),
		E('table', { 'class': 'table' }, callRows)
	]));

	container.appendChild(E('div', {}, nodes));
}

function renderData(container, d) {
	container.innerHTML = '';
	renderSms(container, d);
	renderCalls(container, d);
}

return view.extend({
	load: function() {
		var cached = loadBrowserCache();
		if (cached)
			return Promise.resolve({ _browser_cached: true, saved_at: cached.saved_at, data: cached.data });
		return callCallsSmsStatus(false).catch(function() {
			return {
				bridge_detected: false,
				sms: [],
				calls: [],
				sms_error: _('Unable to query the ODU SMS service.')
			};
		});
	},
	render: function(initData) {
		var body = E('div', {});
		var isCached = !!(initData && initData._browser_cached);
		var lastData = isCached ? initData.data : (initData || null);
		var ts = E('span', { 'style': 'margin-right:10px;opacity:0.75;' },
			isCached
				? _('Cached (%s) · Updating…').format(new Date(initData.saved_at).toLocaleTimeString())
				: (_('Updated: ') + new Date().toLocaleTimeString()));

		if (!isCached)
			saveBrowserCache(lastData);

		function doRefresh(force) {
			refreshBtn.disabled = true;
			return callCallsSmsStatus(!!force).then(function(res) {
				lastData = res;
				saveBrowserCache(res);
				renderData(body, res);
				ts.textContent = _('Updated: ') + new Date().toLocaleTimeString();
				refreshBtn.disabled = false;
			}, function() {
				if (lastData) {
					ts.textContent = _('Update failed: ') + new Date().toLocaleTimeString();
				} else {
					renderData(body, {
						bridge_detected: false,
						sms: [],
						calls: [],
						sms_error: _('Unable to query the ODU SMS service.')
					});
				}
				refreshBtn.disabled = false;
			});
		}

		var refreshBtn = E('button', {
			'class': 'cbi-button cbi-button-action',
			'click': function() {
				ts.textContent = _('Refreshing…');
				doRefresh(true);
			}
		}, _('↻ Refresh Now'));

		renderData(body, lastData || {
			bridge_detected: false,
			sms: [],
			calls: [],
			sms_error: _('Unable to query the ODU SMS service.')
		});

		if (isCached)
			doRefresh(false);

		poll.add(function() {
			return doRefresh(false);
		}, 60);

		return E('div', { 'class': 'cbi-map' }, [
			E('div', { 'style': 'display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;' }, [
				E('h2', { 'style': 'margin:0;' }, _('Cellular Status — Calls & SMS')),
				E('div', {}, [ ts, refreshBtn ])
			]),
			body
		]);
	},
	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
