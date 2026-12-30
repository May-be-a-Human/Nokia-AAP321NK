'use strict';
'require view';
'require rpc';
'require ui';
'require poll';

var CACHE_KEY = 'luci_odu_status_cache_v1';

var callOduStatus = rpc.declare({
	object: 'luci.odu',
	method: 'status',
	params: [ 'force', 'cached_only' ]
});

function saveBrowserCache(data) {
	try {
		if (data && data.odu_detected && !data.error) {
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

var callOduReboot = rpc.declare({
	object: 'luci.odu',
	method: 'reboot'
});

function fmtBytes(b) {
	b = Number(b || 0);
	if (b >= 1073741824) return (b / 1073741824).toFixed(2) + ' GB';
	if (b >= 1048576) return (b / 1048576).toFixed(2) + ' MB';
	if (b >= 1024) return (b / 1024).toFixed(1) + ' KB';
	return b + ' B';
}

function fmtUptime(s) {
	s = Number(s || 0);
	var d = Math.floor(s / 86400);
	var h = Math.floor((s % 86400) / 3600);
	var m = Math.floor((s % 3600) / 60);
	return (d ? d + 'd ' : '') + h + 'h ' + m + 'm';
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
			_('Fallback Active: Auto-detect failed after 3 trials — connected via Fallback ODU (%s).').format(d.odu_url || '-')));
	}

	if (!d.odu_detected || d.error) {
		var errChildren = [
			E('h3', {}, d.odu_detected ? _('ODU Connection Error') : _('ODU Unreachable')),
			E('p', { 'class': d.odu_detected ? 'alert-message warning' : 'alert-message error' },
				d.odu_detected
					? _('ODU detected at %s, but query failed: %s').format(d.odu_url, d.error)
					: (d.message || _('No Cellular ODU detected after 3 auto-detect trials.')))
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
				callOduStatus().then(function(res) {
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
		var dev = d.device || {};
		var cell = d.cellular || {};
		var sim = (d.sim && d.sim.sim_cfg && d.sim.sim_cfg[0]) || {};
		var net = (d.sim && d.sim.network_cfg && d.sim.network_cfg[0]) || {};
		var apn = (cell.apn_cfg && cell.apn_cfg[0]) || {};
		var cstats = (cell.cellular_stats && cell.cellular_stats[0]) || {};
		var nr = (cell.cell_5G_stats_cfg && cell.cell_5G_stats_cfg[0] && cell.cell_5G_stats_cfg[0].stat) || {};
		var lte = (cell.cell_LTE_stats_cfg && cell.cell_LTE_stats_cfg[0] && cell.cell_LTE_stats_cfg[0].stat) || {};
		var wanConn = (d.wan && d.wan.wan_conns && d.wan.wan_conns[0] && d.wan.wan_conns[0].ipConns && d.wan.wan_conns[0].ipConns[0]) || {};
		var wanStats = (d.stats && d.stats.WAN && d.stats.WAN[0] && d.stats.WAN[0].ipConns && d.stats.WAN[0].ipConns[0]) || {};
		var lanPorts = (d.stats && d.stats.LAN) || [];
		var ca = d.ca_state || {};
		var caParts = [];
		if (ca.NRDLCA && ca.NRDLCA.length) caParts.push('NR DL: ' + ca.NRDLCA.join(', '));
		if (ca.NRULCA && ca.NRULCA.length) caParts.push('NR UL: ' + ca.NRULCA.join(', '));
		if (ca.LTEDLCA && ca.LTEDLCA.length) caParts.push('LTE DL: ' + ca.LTEDLCA.join(', '));
		if (ca.LTEULCA && ca.LTEULCA.length) caParts.push('LTE UL: ' + ca.LTEULCA.join(', '));
		var caStr = caParts.length ? caParts.join(' · ') : _('Single Carrier (No CA active)');
		var nrActive = nr.Band && nr.RSRPCurrent !== -32768;
		var lteActive = lte.Band && lte.RSRPCurrent !== -32768;
		var apnList = cell.apn_cfg || [];
		var hasIms = apnList.some(function(a) {
			return (a.X_ALU_COM_ServiceType || '').toUpperCase().indexOf('IMS') >= 0;
		});
		var connUp = (cell.connection_status && cell.connection_status[0] && cell.connection_status[0].ConnectionStatus === 1);
		var simValid = (sim.Status || '').toLowerCase() === 'valid';
		var feat = d.odu_features || {};
		var smsTag = feat.sms_enabled ? _(' · SMS Enabled') : '';
		var voiceStatus;
		if (hasIms) {
			voiceStatus = _('Registered (IMS APN Active)') + smsTag;
		} else if (connUp && simValid && nrActive && !lteActive) {
			voiceStatus = _('Registered (5G SA VoNR / Vo5G') + smsTag + ')';
		} else if (connUp && simValid && nrActive && lteActive) {
			voiceStatus = _('Registered (5G NSA VoLTE / Vo5G') + smsTag + ')';
		} else if (connUp && simValid && lteActive) {
			voiceStatus = _('Registered (4G VoLTE') + smsTag + ')';
		} else if (connUp && simValid) {
			voiceStatus = _('Registered') + (feat.sms_enabled ? _(' (SMS Enabled)') : '');
		} else {
			voiceStatus = _('Not Registered');
		}
		var carrierStr = (d.carrier && d.carrier.Name) ? (d.carrier.Name + (d.carrier.Source ? ' (' + d.carrier.Source + ')' : '')) : '-';

		nodes.push(E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, _('ODU Overview & Hardware')),
			makeTable([
				[ _('Detected ODU URL'), (d.odu_url || '-') + ' (via ' + (local.upstream_dev || '-') + ' → ' + (local.upstream_gw || '-') + ')' ],
				[ _('Model / Vendor'), (dev.Vendor || 'Nokia') + ' ' + (dev.ModelName || '-') + ' (' + ((d.main && d.main.gwmodel) || dev.ProductClass || '-') + ')' ],
				[ _('Serial / HW / Lot'), (dev.SerialNumber || '-') + ' · HW ' + (dev.HardwareVersion || '-') + (dev.lot_number ? ' · Lot ' + dev.lot_number : '') ],
				[ _('MAC / ODU IP'), (dev.RootMacAddress || '-') + ' · ' + (dev.IPAddress || '-') ],
				[ _('Carrier / Operator'), carrierStr ],
				[ _('Firmware Version'), (dev.SoftwareVersion || '-') + (dev.AdditionalSoftwareVersion ? ' · ' + dev.AdditionalSoftwareVersion : '') ],
				[ _('Uptime'), fmtUptime(dev.UpTime) + ' (' + (dev.UpTime || 0) + 's)' ],
				[ _('CPU / Memory'), (dev.cpu_usageinfo ? dev.cpu_usageinfo.CPUUsage + '%' : '-') + ' · ' + (dev.mem_info ? Math.round(dev.mem_info.Total / 1024) + ' MB total (' + (dev.mem_info.Free / 1024).toFixed(1) + ' MB free)' : '-') ],
				[ _('SIM / IMEI / MSISDN'), (sim.Type || '-') + ' (' + (sim.Status || '-') + ') · IMEI ' + (net.IMEI || '-') + ' · ' + (sim.MSISDN || '-') ],
				[ _('IMSI / ICCID'), (sim.IMSI || '-') + ' · ' + (sim.ICCID || '-') ],
				[ _('APN / Service'), (apn.APN || '-') + ' (' + (apn.X_ALU_COM_ServiceType || '-') + ')' + (apn.X_ALU_COM_ConnectionState === 1 ? ' · Connected' : '') ],
				[ _('APN IPv4 / IPv6'), (apn.X_ALU_COM_IPAddressV4 || '-') + ' · ' + (apn.X_ALU_COM_IPAddressV6 || '-') ]
			])
		]));

		nodes.push(E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, _('Cellular Status (5G NR / 4G LTE / VoLTE / Vo5G / VoNR)')),
			makeTable([
				[ _('5G NR Status'), nrActive ? _('Active — Band %s (%s)').format(nr.Band, nr.Bandwidth || '-') : _('Inactive') ],
				[ _('5G Signal (RSRP / RSRQ / SINR)'), nrActive ? (nr.RSRPCurrent + ' dBm / ' + nr.RSRQCurrent + ' dB / ' + nr.SNRCurrent + ' dB (Level ' + (nr.RSRPStrengthIndexCurrent || 0) + '/5)') : '-' ],
				[ _('5G Cell (PCI / ARFCN / NCI)'), nrActive ? ((nr.PhysicalCellID || '-') + ' / ' + (nr.Downlink_NR_ARFCN || '-') + ' / ' + (nr.NCI || '-')) : '-' ],
				[ _('Carrier Aggregation'), caStr ],
				[ _('4G LTE Status'), lteActive ? _('Active — Band %s (%s)').format(lte.Band, lte.Bandwidth || '-') : _('Inactive (5G Standalone mode)') ],
				[ _('4G Signal (RSRP / RSRQ / SINR / RSSI)'), lteActive ? (lte.RSRPCurrent + ' dBm / ' + lte.RSRQCurrent + ' dB / ' + lte.SNRCurrent + ' dB / ' + lte.RSSICurrent + ' dBm') : '-' ],
				[ _('4G Cell (PCI / EARFCN)'), lteActive ? ((lte.PhysicalCellID || '-') + ' / ' + (lte.DownlinkEarfcn !== undefined ? lte.DownlinkEarfcn : '-')) : '-' ],
				[ _('VoLTE / Vo5G / VoNR & SMS'), voiceStatus ]
			])
		]));

		var du = d.data_usage || {};
		var monthRx = Number(du.MonthBytesReceived);
		var monthTx = Number(du.MonthBytesSent);
		var hasMonth = du.MonthBytesReceived !== undefined && du.MonthBytesReceived !== null &&
			du.MonthBytesSent !== undefined && du.MonthBytesSent !== null &&
			isFinite(monthRx) && isFinite(monthTx);
		var rx = hasMonth ? monthRx : Number(cstats.BytesReceived || 0);
		var tx = hasMonth ? monthTx : Number(cstats.BytesSent || 0);
		if (!isFinite(rx)) rx = 0;
		if (!isFinite(tx)) tx = 0;
		var monthSince = (du.MonthStartingDate || '').slice(0, 10);
		var usageLabel = hasMonth
			? (monthSince ? _('Cellular Data Usage (monthly, since %s)').format(monthSince) : _('Cellular Data Usage (monthly)'))
			: _('Cellular Data Usage (current session)');
		var usageRows = [
			[ usageLabel, _('↓ %s RX  |  ↑ %s TX  |  Total: %s').format(fmtBytes(rx), fmtBytes(tx), fmtBytes(rx + tx)) ]
		];
		if (hasMonth) {
			var srx = Number(du.SessionBytesReceived || 0);
			var stx = Number(du.SessionBytesSent || 0);
			if (!isFinite(srx)) srx = 0;
			if (!isFinite(stx)) stx = 0;
			usageRows.push([ _('Cellular Data Usage (current session)'), _('↓ %s RX  |  ↑ %s TX  |  Total: %s').format(fmtBytes(srx), fmtBytes(stx), fmtBytes(srx + stx)) ]);
		}
		usageRows.push(
			[ _('WAN Connection'), (wanConn.Name || '-') + ' — ' + (wanConn.ConnectionStatus || '-') + ' (' + (wanConn.ConnectionType || '-') + ')' + (cell.uplink_management && cell.uplink_management.WorkMode ? ' · ' + cell.uplink_management.WorkMode : '') ],
			[ _('WAN IPv4 / Gateway / DNS'), (wanConn.ExternalIPAddress || '-') + ' / ' + (wanConn.DefaultGateway || '-') + ' / ' + (wanConn.DNSServers || '-') ],
			[ _('WAN IPv6 / Prefix'), (wanConn.X_CT_COM_IPv6IPAddress || '-') + (wanConn.X_CT_COM_IPv6Prefix ? ' (' + wanConn.X_CT_COM_IPv6Prefix + ')' : '') ],
			[ _('WAN IPv6 Gateway / DNS'), (wanConn.X_CT_COM_DefaultIPv6Gateway || '-') + ' / ' + (wanConn.X_CT_COM_IPv6DNSServers || '-') ],
			[ _('WAN Packets / Errors / Drops'), (wanStats.EthernetPacketsReceived || 0) + ' RX / ' + (wanStats.EthernetPacketsSent || 0) + ' TX · Err: ' + ((wanStats.EthernetErrorsReceived || 0) + (wanStats.EthernetErrorsSent || 0)) + ' · Drop: ' + ((wanStats.EthernetDiscardPacketsReceived || 0) + (wanStats.EthernetDiscardPacketsSent || 0)) ]
		);
		nodes.push(E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, _('Data Usage & ODU WAN Status')),
			makeTable(usageRows)
		]));

		if (lanPorts.length) {
			var lanRows = [
				E('tr', { 'class': 'tr table-titles' }, [
					E('th', { 'class': 'th' }, _('Port')),
					E('th', { 'class': 'th' }, _('Status')),
					E('th', { 'class': 'th' }, _('Speed / Duplex')),
					E('th', { 'class': 'th' }, _('RX / TX Bytes')),
					E('th', { 'class': 'th' }, _('Packets (RX / TX)')),
					E('th', { 'class': 'th' }, _('Err / Drop'))
				])
			];
			lanPorts.forEach(function(p) {
				lanRows.push(E('tr', { 'class': 'tr' }, [
					E('td', { 'class': 'td' }, p.Name || '-'),
					E('td', { 'class': 'td' }, p.Status || '-'),
					E('td', { 'class': 'td' }, p.MaxBitRate ? (p.MaxBitRate + 'M ' + (p.DuplexMode || '')) : '-'),
					E('td', { 'class': 'td' }, fmtBytes(p.BytesReceived) + ' / ' + fmtBytes(p.BytesSent)),
					E('td', { 'class': 'td' }, (p.PacketsReceived || 0) + ' / ' + (p.PacketsSent || 0)),
					E('td', { 'class': 'td' }, ((p.ErrorsReceived || 0) + (p.ErrorsSent || 0)) + ' / ' + ((p.DiscardPacketsReceived || 0) + (p.DiscardPacketsSent || 0)))
				]));
			});
			nodes.push(E('div', { 'class': 'cbi-section' }, [
				E('h3', {}, _('ODU LAN Ports')),
				E('table', { 'class': 'table' }, lanRows)
			]));
		}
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
			E('td', { 'class': 'td' }, d.odu_url ? d.odu_url.replace('https://', '') : local.upstream_gw),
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
		return callOduStatus(false, false);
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
			return callOduStatus(!!force, false).then(function(res) {
				if (res && !res.cache_miss) {
					saveBrowserCache(res);
					renderData(body, res);
					ts.textContent = _('Updated: ') + new Date().toLocaleTimeString() + (res.from_cache ? _(' (RAM cache)') : '');
				}
				refreshBtn.disabled = false;
			}, function() {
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
				ui.showModal(_('Confirm ODU Reboot'), [
					E('p', {}, _('Reboot the connected ODU? Internet connectivity through the ODU will drop for ~2 minutes.')),
					E('div', { 'class': 'right' }, [
						E('button', { 'class': 'cbi-button', 'click': ui.hideModal }, _('Cancel')),
						' ',
						E('button', {
							'class': 'cbi-button cbi-button-negative',
							'click': function() {
								ui.hideModal();
								callOduReboot().then(function(r) {
									ui.addNotification(null, E('p', {}, r && r.ok ? _('ODU reboot command sent.') : _('Reboot failed: ') + (r && r.error)), r && r.ok ? 'info' : 'error');
								});
							}
						}, _('Reboot ODU'))
					])
				]);
			}
		}, _('⏻ Reboot ODU'));

		renderData(body, data || {});

		if (isCached)
			doRefresh(false);

		poll.add(function() {
			return doRefresh(true);
		}, 10);

		return E('div', { 'class': 'cbi-map' }, [
			E('div', { 'style': 'display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;margin-bottom:12px;' }, [
				E('h2', { 'style': 'margin:0;' }, _('Cellular Status — ODU Monitor')),
				E('div', {}, [ ts, refreshBtn, rebootBtn ])
			]),
			body
		]);
	},
	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
