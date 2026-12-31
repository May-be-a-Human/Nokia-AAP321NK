'use strict';
'require baseclass';
'require ui';
'require rpc';
'require poll';

var callSystemInfo = rpc.declare({
	object: 'system',
	method: 'info'
});

var callFileRead = rpc.declare({
	object: 'file',
	method: 'read',
	params: [ 'path' ]
});

var callSystemReboot = rpc.declare({
	object: 'system',
	method: 'reboot'
});

var callUciChanges = rpc.declare({
	object: 'uci',
	method: 'changes'
});

var SECTION_COLORS = [
	['#1ba1e2', '27, 161, 226'],
	['#00c853', '0, 200, 83'],
	['#aa00ff', '170, 0, 255'],
	['#ff9100', '255, 145, 0'],
	['#2979ff', '41, 121, 255'],
	['#ff4081', '255, 64, 129']
];

var lastCpuTotal = 0;
var lastCpuIdle = 0;

function iconSvg(kind) {
	var paths = {
		status: '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
		system: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
		network: '<circle cx="12" cy="5" r="2"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="19" r="2"/><path d="M12 7v5m0 0l-5.5 5.5M12 12l5.5 5.5"/>',
		cellular_status: '<path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><line x1="12" y1="20" x2="12.01" y2="20"/>',
		services: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
		vpn: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
		default: '<circle cx="12" cy="12" r="4"/>'
	};
	var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	svg.setAttribute('viewBox', '0 0 24 24');
	svg.setAttribute('width', '16');
	svg.setAttribute('height', '16');
	svg.setAttribute('fill', 'none');
	svg.setAttribute('stroke', 'currentColor');
	svg.setAttribute('stroke-width', '2');
	svg.setAttribute('stroke-linecap', 'round');
	svg.setAttribute('stroke-linejoin', 'round');
	svg.innerHTML = paths[kind] || paths.default;
	return svg;
}

function updateLayoutMetrics() {
	var root = document.documentElement;
	var dpr = window.devicePixelRatio || 1;
	var dpiScale = (dpr > 1.25 && window.innerWidth >= 1024) ? 0.94 : 1;
	root.style.setProperty('--nl-dpi-scale', String(dpiScale));

	var header = document.querySelector('.nl-header');
	if (header) {
		var h = Math.ceil(header.getBoundingClientRect().height);
		if (h > 0) root.style.setProperty('--nl-header-h', h + 'px');
	}
}

function updateSmartGrid() {
	var view = document.getElementById('view');
	if (!view) return;
	var sections = view.querySelectorAll(':scope > .cbi-section');
	if (sections.length >= 2) {
		view.classList.add('nl-smart-grid');
	} else {
		view.classList.remove('nl-smart-grid');
	}
}

function updateClock() {
	var el = document.getElementById('nl-clock');
	if (!el) return;
	try {
		el.textContent = new Date().toLocaleTimeString([], {
			hour: '2-digit',
			minute: '2-digit',
			hour12: true
		});
	} catch (e) {
		el.textContent = new Date().toLocaleTimeString();
	}
}

function setPillValue(id, text) {
	var el = document.querySelector('#' + id + ' .nl-pill-val');
	if (el) el.textContent = text;
}

function pollTelemetry() {
	var pInfo = callSystemInfo().then(function(info) {
		if (info && info.memory && info.memory.total > 0) {
			var used = info.memory.total - (info.memory.free || 0) - (info.memory.buffered || 0) - (info.memory.cached || 0);
			if (used < 0) used = info.memory.total - (info.memory.free || 0);
			var pct = Math.max(0, Math.min(100, Math.round((used / info.memory.total) * 100)));
			setPillValue('nl-pill-ram', pct + '%');
		}
	}).catch(function() {});

	var pCpu = callFileRead('/proc/stat').then(function(res) {
		var data = res && res.data ? res.data : '';
		var line = data.split('\n')[0] || '';
		var parts = line.trim().split(/\s+/);
		if (parts[0] === 'cpu' && parts.length >= 5) {
			var total = 0;
			for (var i = 1; i < parts.length; i++)
				total += parseInt(parts[i], 10) || 0;
			var idle = (parseInt(parts[4], 10) || 0) + (parseInt(parts[5], 10) || 0);
			if (lastCpuTotal > 0 && total > lastCpuTotal) {
				var dTotal = total - lastCpuTotal;
				var dIdle = idle - lastCpuIdle;
				var cpuPct = Math.max(0, Math.min(100, Math.round(((dTotal - dIdle) / dTotal) * 100)));
				setPillValue('nl-pill-cpu', cpuPct + '%');
			}
			lastCpuTotal = total;
			lastCpuIdle = idle;
		}
	}).catch(function() {});

	var pTemp = callFileRead('/sys/class/thermal/thermal_zone0/temp').then(function(res) {
		var raw = parseInt((res && res.data ? res.data : '').trim(), 10);
		if (!isNaN(raw)) {
			var c = raw > 1000 ? (raw / 1000) : raw;
			setPillValue('nl-pill-temp', Math.round(c) + '°C');
		}
	}).catch(function() {});

	var pUci = callUciChanges().then(function(res) {
		var btn = document.getElementById('nl-pill-uci');
		if (!btn) return;
		var hasChanges = res && res.changes && Object.keys(res.changes).length > 0;
		btn.style.display = hasChanges ? '' : 'none';
	}).catch(function() {});

	return Promise.all([pInfo, pCpu, pTemp, pUci]);
}

function bindHeaderControls() {
	var root = document.documentElement;
	var sidebarBtn = document.getElementById('nl-sidebar-toggle');
	var backdrop = document.getElementById('nl-sidebar-backdrop');

	if (sidebarBtn && !sidebarBtn.__nlBound) {
		sidebarBtn.__nlBound = true;
		sidebarBtn.addEventListener('click', function() {
			if (window.innerWidth <= 854) {
				root.classList.toggle('nl-sidebar-mobile-open');
			} else {
				var collapsed = root.classList.toggle('nl-sidebar-collapsed');
				try { localStorage.setItem('nokialumia-sidebar', collapsed ? 'collapsed' : 'open'); } catch (e) {}
			}
		});
	}

	if (backdrop && !backdrop.__nlBound) {
		backdrop.__nlBound = true;
		backdrop.addEventListener('click', function() {
			root.classList.remove('nl-sidebar-mobile-open');
		});
	}

	var themeBtn = document.getElementById('nl-theme-toggle');
	if (themeBtn && !themeBtn.__nlBound) {
		themeBtn.__nlBound = true;
		themeBtn.addEventListener('click', function() {
			var isDark = root.getAttribute('data-darkmode') === 'true';
			var next = isDark ? 'false' : 'true';
			root.setAttribute('data-darkmode', next);
			try { localStorage.setItem('nokialumia-theme', next === 'true' ? 'dark' : 'light'); } catch (e) {}
		});
	}

	var pollBtn = document.getElementById('nl-pill-poll');
	if (pollBtn && !pollBtn.__nlBound) {
		pollBtn.__nlBound = true;
		pollBtn.addEventListener('click', function() {
			if (poll.active()) {
				poll.stop();
				pollBtn.classList.remove('active');
			} else {
				poll.start();
				pollBtn.classList.add('active');
				pollTelemetry();
			}
		});
	}

	var uciBtn = document.getElementById('nl-pill-uci');
	if (uciBtn && !uciBtn.__nlBound) {
		uciBtn.__nlBound = true;
		uciBtn.addEventListener('click', function() {
			var ind = document.querySelector('#indicators [data-indicator="uci-changes"]');
			if (ind) ind.click();
		});
	}

	var rebootBtn = document.getElementById('nl-pill-reboot');
	if (rebootBtn && !rebootBtn.__nlBound) {
		rebootBtn.__nlBound = true;
		rebootBtn.addEventListener('click', function() {
			ui.showModal(_('Confirm Reboot'), [
				E('p', {}, _('Reboot the router now?')),
				E('div', { 'class': 'right' }, [
					E('button', { 'class': 'btn cbi-button', 'click': ui.hideModal }, _('Cancel')),
					' ',
					E('button', {
						'class': 'btn cbi-button cbi-button-negative',
						'click': function() {
							ui.hideModal();
							callSystemReboot();
						}
					}, _('Reboot'))
				])
			]);
		});
	}

	var logoutBtn = document.getElementById('nl-pill-logout');
	if (logoutBtn && !logoutBtn.__nlBound) {
		logoutBtn.__nlBound = true;
		logoutBtn.addEventListener('click', function() {
			ui.showModal(_('Confirm Logout'), [
				E('p', {}, _('Are you sure you want to log out of the LuCI web interface?')),
				E('div', { 'class': 'right' }, [
					E('button', { 'class': 'btn cbi-button', 'click': ui.hideModal }, _('Cancel')),
					' ',
					E('button', {
						'class': 'btn cbi-button cbi-button-negative',
						'click': function() {
							ui.hideModal();
							window.location.href = L.url('admin/logout');
						}
					}, _('Log out'))
				])
			]);
		});
	}
}

return baseclass.extend({
	__init__: function() {
		updateLayoutMetrics();
		updateClock();
		bindHeaderControls();
		window.addEventListener('resize', updateLayoutMetrics);
		setInterval(updateClock, 15000);

		poll.add(pollTelemetry, 5);
		pollTelemetry();

		var viewEl = document.getElementById('view');
		if (viewEl) {
			updateSmartGrid();
			new MutationObserver(updateSmartGrid).observe(viewEl, { childList: true });
		}

		ui.menu.load().then(L.bind(this.render, this));
	},

	render: function(tree) {
		var sideNav = document.getElementById('nl-side-nav');
		var subNav = document.getElementById('nl-subnav');
		var tabMenu = document.getElementById('tabmenu');
		var modeMenu = document.getElementById('modemenu');

		var modes = ui.menu.getChildren(tree);
		var activeMode = modes.find(function(m) {
			return L.env.requestpath.length ? m.name === L.env.requestpath[0] : true;
		}) || modes[0];

		if (modeMenu && modes.length > 1) {
			modeMenu.innerHTML = '';
			modes.forEach(function(m) {
				var active = activeMode && m.name === activeMode.name;
				modeMenu.appendChild(E('li', { 'class': active ? 'active' : '' }, [
					E('a', { 'href': L.url(m.name) }, [ _(m.title) ])
				]));
			});
			modeMenu.style.display = '';
		}

		if (!activeMode || !sideNav) return;

		var sections = ui.menu.getChildren(activeMode);
		var activeSectionName = (L.env.dispatchpath.length >= 2) ? L.env.dispatchpath[1] : (sections[0] && sections[0].name);
		var activeSection = null;

		sideNav.innerHTML = '';
		sections.forEach(function(sec, idx) {
			var palette = SECTION_COLORS[idx % SECTION_COLORS.length];
			var isActive = (sec.name === activeSectionName);
			if (isActive) {
				activeSection = sec;
				document.documentElement.style.setProperty('--nl-section-color', palette[0]);
				document.documentElement.style.setProperty('--nl-section-rgb', palette[1]);
			}

			var children = ui.menu.getChildren(sec);
			var targetUrl = children.length ? L.url(activeMode.name, sec.name, children[0].name) : L.url(activeMode.name, sec.name);
			var a = E('a', {
				'class': 'nl-side-link' + (isActive ? ' active' : ''),
				'href': targetUrl,
				'style': '--item-color:' + palette[0] + ';--item-rgb:' + palette[1] + ';'
			}, [
				E('span', { 'class': 'nl-side-icon' }, [ iconSvg(sec.name) ]),
				E('span', { 'class': 'nl-side-label' }, [ _(sec.title) ])
			]);
			sideNav.appendChild(E('li', {}, [ a ]));
		});

		if (subNav && activeSection) {
			var subs = ui.menu.getChildren(activeSection);
			var activeSubName = (L.env.dispatchpath.length >= 3) ? L.env.dispatchpath[2] : (subs[0] && subs[0].name);
			var activeSub = null;

			if (subs.length > 0) {
				var ul = E('ul', { 'class': 'nl-subnav-list' });
				subs.forEach(function(sub) {
					var isSubActive = (sub.name === activeSubName);
					if (isSubActive) activeSub = sub;
					ul.appendChild(E('li', {}, [
						E('a', {
							'class': 'nl-subnav-link' + (isSubActive ? ' active' : ''),
							'href': L.url(activeMode.name, activeSection.name, sub.name)
						}, [
							E('span', { 'class': 'nl-subnav-icon' }, [ iconSvg('default') ]),
							_(sub.title)
						])
					]));
				});
				subNav.innerHTML = '';
				subNav.appendChild(ul);
				subNav.style.display = '';
			} else {
				subNav.style.display = 'none';
			}

			if (tabMenu && activeSub) {
				var tabs = ui.menu.getChildren(activeSub);
				if (tabs.length > 0) {
					var activeTabName = (L.env.dispatchpath.length >= 4) ? L.env.dispatchpath[3] : tabs[0].name;
					var tul = E('ul', { 'class': 'tabs' });
					tabs.forEach(function(t) {
						var isTActive = (t.name === activeTabName);
						tul.appendChild(E('li', { 'class': 'tabmenu-item-' + t.name + (isTActive ? ' active' : '') }, [
							E('a', { 'href': L.url(activeMode.name, activeSection.name, activeSub.name, t.name) }, [ _(t.title) ])
						]));
					});
					tabMenu.innerHTML = '';
					tabMenu.appendChild(tul);
					tabMenu.style.display = '';
				}
			}
		}

		updateLayoutMetrics();
	}
});
