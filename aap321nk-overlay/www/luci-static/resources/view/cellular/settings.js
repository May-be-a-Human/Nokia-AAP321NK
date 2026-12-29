'use strict';
'require view';
'require form';

return view.extend({
	render: function() {
		var m, s, o;

		m = new form.Map('odu', _('Cellular ODU & GPON/ONT Settings'),
			_('Configure discovery, authentication, and fallback settings for upstream Cellular ODU and GPON/ONT devices.'));

		s = m.section(form.NamedSection, 'settings', 'odu', _('Cellular ODU Connection'));
		s.anonymous = true;

		o = s.option(form.ListValue, 'mode', _('Discovery Mode'));
		o.value('auto', _('Auto-detect from active WAN/WWAN route'));
		o.value('manual', _('Manual ODU URL'));
		o.default = 'auto';

		o = s.option(form.Value, 'url', _('Manual ODU URL'));
		o.placeholder = 'https://10.100.200.1';
		o.depends('mode', 'manual');

		o = s.option(form.Value, 'username', _('ODU Username'));
		o.default = 'admin';

		o = s.option(form.Value, 'password', _('ODU Password'));
		o.password = true;

		o = s.option(form.Value, 'poll_interval', _('Refresh Interval (seconds)'));
		o.datatype = 'uinteger';
		o.default = '10';

		o = s.option(form.Value, 'fallback_url', _('Fallback ODU IP / URL'),
			_('Used automatically if all 3 auto-detect trials fail. Bare IPs automatically use https://.'));
		o.placeholder = '10.100.200.1 or https://10.100.200.1';

		o = s.option(form.Value, 'fallback_username', _('Fallback ODU Username'));
		o.default = 'admin';

		o = s.option(form.Value, 'fallback_password', _('Fallback ODU Password'));
		o.password = true;

		s = m.section(form.NamedSection, 'ont', 'ont', _('GPON / ONT Connection (NetLink / JioFiber / DASAN)'));
		s.anonymous = true;

		o = s.option(form.ListValue, 'mode', _('Discovery Mode'));
		o.value('auto', _('Auto-detect from active WAN route (3 trials)'));
		o.value('manual', _('Manual ONT URL'));
		o.default = 'auto';

		o = s.option(form.ListValue, 'ont_type', _('ONT Vendor / Firmware'));
		o.value('auto', _('Auto-detect (NetLink / JioFiber / DASAN)'));
		o.value('netlink', _('NetLink ONT (Boa / .asp)'));
		o.value('jiofiber', _('JioFiber ONT (platform.cgi)'));
		o.value('dasan', _('DASAN GPON ONT'));
		o.default = 'auto';

		o = s.option(form.Value, 'url', _('Manual ONT URL'));
		o.placeholder = 'http://192.168.1.1';
		o.depends('mode', 'manual');

		o = s.option(form.Value, 'username', _('ONT Username'));
		o.default = 'admin';

		o = s.option(form.Value, 'password', _('ONT Password'));
		o.password = true;

		o = s.option(form.Value, 'poll_interval', _('Refresh Interval (seconds)'));
		o.datatype = 'uinteger';
		o.default = '10';

		o = s.option(form.Value, 'fallback_url', _('Fallback ONT IP / URL'),
			_('Used automatically if all 3 auto-detect trials fail. Bare IPs automatically use http://.'));
		o.placeholder = '192.168.29.1 or http://192.168.1.1';

		o = s.option(form.Value, 'fallback_username', _('Fallback ONT Username'));
		o.default = 'admin';

		o = s.option(form.Value, 'fallback_password', _('Fallback ONT Password'));
		o.password = true;

		return m.render();
	}
});
