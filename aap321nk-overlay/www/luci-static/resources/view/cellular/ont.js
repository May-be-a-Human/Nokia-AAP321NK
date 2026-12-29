'use strict';
'require view';
'require rpc';
'require ui';
'require poll';

var CACHE_KEY = 'luci_ont_status_cache_v1';

var callOntStatus = rpc.declare({
	object: 'luci.ont',
	method: 'status',
	params: [ 'force', 'cached_only' ]
});

var callOntReboot = rpc.declare({
	object: 'luci.ont',
	method: 'reboot'
});

function saveBrowserCache(data) {
	try {
		if (data && data.ont_detected && !data.error) {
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

function renderData(container, d) {
	var local = d.local || {};
	var nodes = [];

	if (d.used_fallback && !d.error) {
		nodes.push(E('p', { 'class': 'alert-message warning' },
			_('Fallback Active: Auto-detect failed after 3 trials — connected via Fallback ONT (%s).').format(d.ont_url || '-')));
	}

	if (!d.ont_detected || d.error) {
		var errChildren = [
			E('h3', {}, d.ont_detected ? _('GPON/ONT Connection Error') : _('GPON/ONT Unreachable')),
			E('p', { 'class': d.ont_detected ? 'alert-message warning' : 'alert-message error' },
				d.ont_detected
					? _('ONT detected at %s, but query failed: %s').format(d.ont_url, d.error)
					: (d.message || _('No GPON/ONT detected after 3 auto-detect trials.')))
		];

		errChildren.push(makeTable([
			[ _('Upstream Interface'), local.upstream_proto || local.upstream_dev || '-' ],
			[ _('Upstream IP / Gateway'), (local.upstream_ip || '-') + ' → ' + (local.upstream_gw || '-') ],
			[ _('Router LAN IP'), local.router_lan_ip || '-' ],
			[ _('Auto-Detect Trials'), String(d.trials_attempted || 3) + ' (fixed)' ]
		]));

		if (d.probe_trace && d.probe_trace.length) {
			var traceRows = [
				E('tr', { 'class': 'tr table-titles' }, [
					E('th', { 'class': 'th' }, _('Trial')),
					E('th', { 'class': 'th' }, _('Target')),
					E('th', { 'class': 'th' }, _('Result'))
				])
			];
			d.probe_trace.forEach(function(pt) {
				traceRows.push(E('tr', { 'class': 'tr' }, [
					E('td', { 'class': 'td' }, String(pt.trial || '-')),
					E('td', { 'class': 'td' }, pt.target || '-'),
					E('td', { 'class': 'td' }, pt.result || '-')
				]));
			});
			errChildren.push(E('h4', { 'style': 'margin-top:12px;' }, _('Probe Trace')));
			errChildren.push(E('table', { 'class': 'table' }, traceRows));
		}

		var retryBtn = E('button', {
			'class': 'cbi-button cbi-button-action',
			'click': function() {
				retryBtn.disabled = true;
				retryBtn.textContent = _('Retrying…');
				callOntStatus(true, false).then(function(res) {
					renderData(container, res);
				});
			}
		}, _('↻ Retry Now'));

		var settingsBtn = E('button', {
			'class': 'cbi-button cbi-button-neutral',
			'style': 'margin-left:8px;',
			'click': function() {
				window.location.href = L.url('admin/cellular_status/settings');
			}
		}, _('⚙ Open Settings'));

		errChildren.push(E('div', { 'style': 'margin-top:12px;' }, [ retryBtn, settingsBtn ]));
		nodes.push(E('div', { 'class': 'cbi-section' }, errChildren));
	} else {
		var ont = d.ont || {};
		var pon = ont.pon || {};
		var wan = ont.wan || {};

		nodes.push(E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, _('ONT Overview & Hardware')),
			makeTable([
				[ _('Detected ONT URL'), (d.ont_url || '-') + ' (via ' + (local.upstream_dev || '-') + ' → ' + (local.upstream_gw || '-') + ')' ],
				[ _('Vendor / Model'), (ont.vendor || '-') + ' — ' + (ont.model || '-') ],
				[ _('Firmware Version'), ont.firmware || '-' ],
				[ _('Uptime'), ont.uptime || '-' ]
			])
		]));

		nodes.push(E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, _('GPON / EPON Optical Status')),
			makeTable([
				[ _('PON Link State'), pon.state || '-' ],
				[ _('Optical Rx Power'), pon.rx_power || '-' ],
				[ _('Optical Tx Power'), pon.tx_power || '-' ],
				[ _('OLT Rx Power'), pon.olt_rx || '-' ],
				[ _('Temperature'), pon.temperature || '-' ],
				[ _('Supply Voltage'), pon.voltage || '-' ],
				[ _('Bias Current'), pon.bias_current || '-' ]
			])
		]));

		nodes.push(E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, _('ONT WAN Status')),
			makeTable([
				[ _('WAN Connection'), wan.status || '-' ],
				[ _('WAN IPv4 Address'), wan.ip || '-' ]
			])
		]));
	}

	var devRows = [
		E('tr', { 'class': 'tr table-titles' }, [
			E('th', { 'class': 'th' }, _('Device / Hostname')),
			E('th', { 'class': 'th' }, _('IP Address')),
			E('th', { 'class': 'th' }, _('Host / Gateway IP')),
			E('th', { 'class': 'th' }, _('Interface')),
			E('th', { 'class': 'th' }, _('Source'))
		])
	];
	if (local.upstream_gw) {
		devRows.push(E('tr', { 'class': 'tr' }, [
			E('td', { 'class': 'td' }, 'Upstream Gateway'),
			E('td', { 'class': 'td' }, local.upstream_gw),
			E('td', { 'class': 'td' }, d.ont_url ? d.ont_url.replace(/^https?:\/\//, '') : local.upstream_gw),
			E('td', { 'class': 'td' }, local.upstream_proto || local.upstream_dev || '-'),
			E('td', { 'class': 'td' }, 'Upstream')
		]));
	}
	if (local.upstream_ip) {
		devRows.push(E('tr', { 'class': 'tr' }, [
			E('td', { 'class': 'td' }, 'Router WAN'),
			E('td', { 'class': 'td' }, local.upstream_ip),
			E('td', { 'class': 'td' }, local.upstream_gw || '-'),
			E('td', { 'class': 'td' }, local.upstream_dev || '-'),
			E('td', { 'class': 'td' }, 'Router WAN')
		]));
	}
	(local.clients || []).forEach(function(c) {
		devRows.push(E('tr', { 'class': 'tr' }, [
			E('td', { 'class': 'td' }, c.hostname || 'Unknown'),
			E('td', { 'class': 'td' }, c.ip || '-'),
			E('td', { 'class': 'td' }, c.host_ip || '-'),
			E('td', { 'class': 'td' }, (c.iface || '-') + ' (' + (c.mac || '') + ')'),
			E('td', { 'class': 'td' }, c.source || 'Router LAN')
		]));
	});
	nodes.push(E('div', { 'class': 'cbi-section' }, [
		E('h3', {}, _('Connected Devices & Host IPs')),
		E('table', { 'class': 'table' }, devRows)
	]));

	container.innerHTML = '';
	nodes.forEach(function(n) { container.appendChild(n); });
}

return view.extend({
	load: function() {
		var cached = loadBrowserCache();
		if (cached)
			return Promise.resolve({ _browser_cached: true, saved_at: cached.saved_at, data: cached.data });
		return callOntStatus(false, false).catch(function(err) {
			return {
				ont_detected: false,
				ont_type: 'none',
				trials_attempted: 3,
				local: {},
				message: _('GPON/ONT probe timed out or unreachable (%s). Configure a Fallback ONT IP in Settings.').format(err && err.message ? err.message : 'timeout')
			};
		});
	},
	render: function(initData) {
		var body = E('div', {});
		var isCached = !!(initData && initData._browser_cached);
		var data = isCached ? initData.data : initData;
		var ts = E('span', { 'style': 'margin-right:10px;opacity:0.75;' },
			isCached
				? _('Cached (%s) · Updating…').format(new Date(initData.saved_at).toLocaleTimeString())
				: (_('Updated: ') + new Date().toLocaleTimeString() + (data && data.from_cache ? _(' (RAM cache)') : '')));

		if (!isCached)
			saveBrowserCache(data);

		function doRefresh(force) {
			refreshBtn.disabled = true;
			return callOntStatus(!!force, false).then(function(res) {
				if (res && !res.cache_miss) {
					saveBrowserCache(res);
					renderData(body, res);
					ts.textContent = _('Updated: ') + new Date().toLocaleTimeString() + (res.from_cache ? _(' (RAM cache)') : '');
				}
				refreshBtn.disabled = false;
			}, function(err) {
				renderData(body, {
					ont_detected: false,
					ont_type: 'none',
					trials_attempted: 3,
					local: {},
					message: _('GPON/ONT probe timed out or unreachable (%s).').format(err && err.message ? err.message : 'timeout')
				});
				ts.textContent = _('Updated: ') + new Date().toLocaleTimeString();
				refreshBtn.disabled = false;
			});
		}

		var refreshBtn = E('button', {
			'class': 'cbi-button cbi-button-action',
			'click': function() {
				ts.textContent = _('Refreshing live…');
				doRefresh(true);
			}
		}, _('↻ Refresh'));

		var rebootBtn = E('button', {
			'class': 'cbi-button cbi-button-negative',
			'style': 'margin-left:8px;',
			'click': function() {
				ui.showModal(_('Confirm ONT Reboot'), [
					E('p', {}, _('Reboot the connected GPON/ONT? Internet connectivity will drop for ~2 minutes.')),
					E('div', { 'class': 'right' }, [
						E('button', { 'class': 'cbi-button', 'click': ui.hideModal }, _('Cancel')),
						' ',
						E('button', {
							'class': 'cbi-button cbi-button-negative',
							'click': function() {
								ui.hideModal();
								callOntReboot().then(function(r) {
									ui.addNotification(null, E('p', {}, r && r.ok ? _('ONT reboot command sent.') : _('Reboot failed: ') + (r && r.error)), r && r.ok ? 'info' : 'error');
								});
							}
						}, _('Reboot ONT'))
					])
				]);
			}
		}, _('⏻ Reboot ONT'));

		renderData(body, data || {});

		if (isCached)
			doRefresh(false);

		poll.add(function() {
			return doRefresh(true);
		}, 10);

		return E('div', { 'class': 'cbi-map' }, [
			E('div', { 'style': 'display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;' }, [
				E('h2', { 'style': 'margin:0;' }, _('GPON / ONT Monitor')),
				E('div', {}, [ ts, refreshBtn, rebootBtn ])
			]),
			body
		]);
	},
	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
