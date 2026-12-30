#!/usr/bin/ucode
'use strict';

import { readfile, writefile, access, popen } from 'fs';
import { connect } from 'ubus';

const LEDS = [
	'red:lan',
	'green:power',
	'blue:wan',
	'white:power',
];

function set_led(name, val) {
	let base = '/sys/class/leds/' + name;
	if (!access(base, 'f'))
		return;
	try { writefile(base + '/trigger', 'none\n'); } catch (e) {}
	try { writefile(base + '/brightness', `${val}\n`); } catch (e) {}
}

function has_timer_trigger(name) {
	let trig = readfile('/sys/class/leds/' + name + '/trigger') || '';
	return index(trig, 'timer') >= 0;
}

function set_led_blink(name, delay_on, delay_off) {
	let base = '/sys/class/leds/' + name;
	if (!access(base, 'f'))
		return false;
	if (!has_timer_trigger(name))
		return false;
	try {
		writefile(base + '/trigger', 'timer\n');
		writefile(base + '/delay_on', `${delay_on}\n`);
		writefile(base + '/delay_off', `${delay_off}\n`);
		return true;
	} catch (e) {
		return false;
	}
}

function apply_color(color) {
	if (color == 'green') {
		set_led('red:lan', 0);
		set_led('green:power', 1);
		set_led('blue:wan', 0);
		set_led('white:power', 0);
	} else if (color == 'red') {
		set_led('red:lan', 1);
		set_led('green:power', 0);
		set_led('blue:wan', 0);
		set_led('white:power', 0);
	} else if (color == 'blink_red') {
		set_led('green:power', 0);
		set_led('blue:wan', 0);
		set_led('white:power', 0);
		if (!set_led_blink('red:lan', 500, 500))
			set_led('red:lan', 1);
	} else if (color == 'white') {
		set_led('red:lan', 0);
		set_led('green:power', 0);
		set_led('blue:wan', 0);
		set_led('white:power', 1);
	}
}

function cmd_ok(cmd) {
	let p = popen(cmd, 'r');
	if (!p)
		return false;
	p.read('all');
	return p.close() == 0;
}

function cmd_has_output(cmd) {
	let p = popen(cmd, 'r');
	if (!p)
		return false;
	let out = p.read('all') || '';
	p.close();
	return length(trim(out)) > 0;
}

function has_wan_input() {
	if (cmd_has_output('ip -4 route show default 2>/dev/null'))
		return true;

	let carrier = trim(readfile('/sys/class/net/wan/carrier') || '');
	if (carrier == '1')
		return true;

	if (cmd_has_output("ip -o link show 2>/dev/null | grep -E 'phy[0-9]+-sta[0-9]+.*state UP'"))
		return true;

	return false;
}

function has_internet() {
	return cmd_ok('ping -c 1 -W 2 1.1.1.1 >/dev/null 2>&1') ||
	       cmd_ok('ping -c 1 -W 2 8.8.8.8 >/dev/null 2>&1');
}

function check_odu_band_state() {
	let conn = connect();
	if (!conn)
		return 'green';

	let res = null;
	try {
		res = conn.call('luci.odu', 'status', { cached_only: true });
		if (!res || res.cache_miss)
			res = conn.call('luci.odu', 'status', { force: false });
	} catch (e) {
		res = null;
	}
	conn.disconnect();

	if (!res || !res.odu_detected)
		return 'green';
	if (res.error)
		return 'green';

	let nr = res.cellular?.cell_5G_stats_cfg?.[0]?.stat;
	if (nr && nr.Band == 'n78' && int(nr.RSRPCurrent ?? -32768) > -140)
		return 'green';

	return 'blink_red';
}

if (ARGV[0] == '--set' && ARGV[1]) {
	apply_color(ARGV[1]);
	exit(0);
}

let last_state = '';
let sw_blink_needed = !has_timer_trigger('red:lan');

while (true) {
	let state = 'white';
	if (has_wan_input())
		state = has_internet() ? check_odu_band_state() : 'red';

	if (state != last_state) {
		apply_color(state);
		last_state = state;
	}

	if (state == 'blink_red' && sw_blink_needed) {
		for (let i = 0; i < 15; i++) {
			set_led('red:lan', (i % 2));
			sleep(1000);
		}
	} else {
		sleep(15000);
	}
}
