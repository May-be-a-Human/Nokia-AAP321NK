# OpenWrt for Airtel / Nokia AAP321NK (Beacon 3.2)

Custom OpenWrt (`qualcommax/ipq50xx`, `aarch64`, Linux `6.18.52`) build configuration and rootfs overlay for the **Airtel / Nokia AAP321NK** (Qualcomm `IPQ5018`), designed for use with the cold-boot TrustZone handoff method:

- **Handoff Repository:** [May-be-a-Human/AAP321NK-R3.0-Handoff](https://github.com/May-be-a-Human/AAP321NK-R3.0-Handoff)

---

## Compatibility

- **Supported Device:** Airtel / Nokia `AAP321NK` (`beacon3_2`, Qualcomm `IPQ5018` + `QCN6122`, dual-core Cortex-A53, 512 MB RAM, 256 MB NAND).
- **Verified Stock Firmware Base:** Nokia `OpenWrt 19.07-SNAPSHOT` (`Linux 5.4.213 armv7l`, e.g., `HJL.L91p01` / `HJL.K95p02` / `JJM.I34`).
- **Dual-Slot Layout (`mtd18` vs `mtd19`):**
  - Stock OS and Mainline OpenWrt **swap** the `rootfs` / `rootfs_1` label strings, so always verify by **MTD number**, not label name:

| MTD | Size | Actual Content (`AAP321NK_R_3.0`) | Stock OS Label | OpenWrt Label |
|---|---|---|---|---|
| **`mtd18`** | `100 MiB` (`0x06400000`) | **Mainline OpenWrt** (slot A) | `rootfs_1` | `rootfs` |
| **`mtd19`** | `100 MiB` (`0x06400000`) | **Stock OS R3.0** (active slot B) | `rootfs` | `rootfs_1` |

  - Flash OpenWrt **only** to `mtd18` (from Stock OS) using `kit/owrt_mem.slotA.dtb` (`ubi.mtd=rootfs`). **Never** overwrite `mtd19` (Stock OS).

---

## Prerequisites

1. **Persistent root SSH access** on your Stock Nokia `AAP321NK` OS.
2. **Slot verification** (`cat /proc/mtd` and `/sys/class/ubi/ubi*/mtd_num`) so you flash `factory.ubi` only onto the **inactive** slot and use the matching handoff DTB (`ubi.mtd=rootfs_1` vs `ubi.mtd=rootfs`).
3. **GitHub Actions** (using [.github/workflows/build-aap321nk.yml](.github/workflows/build-aap321nk.yml)) or an Ubuntu/Debian Linux build environment to compile the image.

---

## Features & Changes Included

### Packages ([aap321nk.config](aap321nk.config))
- **Core & LuCI:** `luci`, `luci-ssl` (HTTPS on `:443`), `ucode-mod-digest`, `curl`, `ip-full`, `dumpimage`, `openssl-util`, `ipq-wifi-glinet_gl-b3000`
- **Networking / VPN / QoS / SIP-Bridge Readiness:** `kmod-tun` (`/dev/net/tun`), `kmod-wireguard`, `sqm-scripts` + `luci-app-sqm` (`CAKE` QoS), `miniupnpd-nftables` + `luci-app-upnp`, `crun`, `kmod-ipsec` (`xfrm_user`), `kmod-ipsec4` (`esp4`), `kmod-ipsec6` (`esp6`), `kmod-xfrm-interface`, `kmod-veth`, `kmod-nfnetlink`, `kmod-nf-conntrack-netlink`, `kmod-sched-*`, `kmod-ifb`, `iptables-nft`, `ip6tables-nft`, `iptables-mod-conntrack-extra`, `iptables-mod-ipopt`, `ipset`
- **Traffic Monitoring & Utilities:** `nlbwmon` + `luci-app-nlbwmon`, `vnstat2` + `vnstati2` + `luci-app-vnstat2`, `watchcat` + `luci-app-watchcat`, `etherwake` + `luci-app-wol`, `tcpdump`, `iperf3`, `nano`
- **Performance & Wi-Fi:** `irqbalance` (dual-core IRQ balancing), `zram-swap` (compressed RAM swap), `wpad-mbedtls` (full 802.11k/v/r & DAWN support), `usteer` + `luci-app-usteer` (band steering)

### Custom Rootfs Overlay (`aap321nk-overlay/`)
- **First-Boot Defaults (`etc/uci-defaults/98-aap321nk-defaults`):**
  - Hostname: `Nokia-AAP321NK`, timezone `Asia/Kolkata` (`12h` clock), LAN IP `192.168.1.1`
  - Wi-Fi defaults: open SSID `Nokia-Beacon` on 2.4 GHz (`HE20`, `25 dBm`) and 5 GHz (`HE80`, `30 dBm`), country `CA` (regulatory workaround: `phy0` firmware omits 2.4 GHz rules for `IN`, and `AU`/`NZ` clamped 5 GHz to `23 dBm`; `CA` keeps channels 1-13 and 5 GHz ch149 at `30 dBm`), `802.11k` + `802.11v` (`bss_transition`)
  - Wi-Fi country fix (`usr/share/ucode/wifi/hostapd.uc`): match each radio's `config.path` so one radio cannot overwrite another radio's `country_code` before hostapd config generation
  - IPv6: `ra`/`dhcpv6`/`ndp` relay on `lan` + `wan6`, `masq6='1'` on `wan` (NAT66 for ONTs without DHCPv6-PD), `sourcefilter='0'` on `wan6`/`wwan6`
- **Cellular Status LuCI Tab (`luci.odu` / `luci.ont` / `luci.calls_sms`):**
  - Upstream Nokia FWA ODU (`ODU Overview`), GPON/ONT (`GPON/ONT` for NetLink/JioFiber/DASAN), `Calls & SMS` (auto-detects SIP bridge, shows `SIP Bridge is not configured.` when absent), and `Settings` page, plus LuCI logout confirmation modal (`menu-bootstrap.js`).
  - Live `luci.odu status` polls reuse the cached ODU URL and static metadata, preventing ODU Overview `CPU / Memory` readings from timing out during 10-second refreshes.
- **Default LuCI Theme (`NoCI` / `/luci-static/nokialumia`):**
  - Ships `NoCI` as the default theme on first boot with adaptive **Nokia + OpenWrt** logos above the login card.
- **LED Status Daemon (`usr/bin/led-status.uc`):**
  - Solid Green (Internet up + 5G `n78` or ONT), Blinking Red (Internet up + 4G/non-`n78` ODU), Solid Red (WAN up, Internet down), Solid White (no WAN).
- **Auto-Mount `user_data` (`etc/init.d/mount-userdata`) & Safety Guard (`97-sysupgrade-guard`):**
  - Automatically mounts `user_data` (`145.6 MiB` UBIFS) at `/opt` on every boot and blocks accidental `sysupgrade` / `firstboot` / `jffs2reset` inside Mainline OpenWrt.

---

## Build & Installation Instructions

### 1. Build
- Download the `AAP321NK-OpenWRT-v1.1` artifact (built with `ccache` + `dl/` caching in CI) containing `targets/openwrt-qualcommax-ipq50xx-airtel_aap321nk-squashfs-factory.ubi`, `owrt_Image`, `packages/`, and `SHA256SUMS`.

### 2. Flash & Boot via Handoff
Follow [AAP321NK-R3.0-Handoff](https://github.com/May-be-a-Human/AAP321NK-R3.0-Handoff):
1. From **Stock OS**, back up your inactive `rootfs` / `rootfs_1` partition first.
2. Flash `openwrt-qualcommax-ipq50xx-airtel_aap321nk-squashfs-factory.ubi` to the **inactive** slot (`ubiformat /dev/mtd<X> -f /tmp/factory.ubi -y`).
3. Copy `owrt_Image` and the matching handoff kit (`idu_tool`, matching `owrt_mem.dtb`, `desc_blob.bin`, `pty_owrt2.ko`, `handoff.sh`) to `/opt/iduhandoff/`.
4. Test boot with `fire-once.sh`.
5. Once in **Mainline OpenWrt**, run `mainline/install.sh` (installs `handoff-ack`), then remove `handoff.off` on `cfg` to arm cold-boot autoboot.

### 3. Post-Boot Wi-Fi Board Data (BDF) Note
- Proprietary Qualcomm vendor BDFs are **not** redistributed in this repository.
- After booting into Mainline OpenWrt, extract the vendor BDFs from your Stock slot's `wifi_fw` UBI volume into `/lib/firmware/ath11k/`:
  - **2.4 GHz:** `bdwlan.bin` → `/lib/firmware/ath11k/IPQ5018/hw1.0/board.bin` (remove `IPQ5018/hw1.0/board-2.bin` if present)
  - **5 GHz:** `qcn6122/bdwlan.b60` → `/lib/firmware/ath11k/QCN6122/hw1.0/board.bin` (remove `QCN6122/hw1.0/board-2.bin` if present)
- Reboot once so `ath11k` probes both radios with full TX power (`25 dBm` on 2.4 GHz, `30 dBm` on 5 GHz).

> **CRITICAL WARNING:**
> 1. **Never** run `sysupgrade` or a factory reset from inside Mainline OpenWrt on the `AAP321NK`.
> 2. **Never overwrite `mtd19` (Stock OS)**—always verify by **MTD number** (`mtd18` = OpenWrt, `mtd19` = Stock OS), not by the swapped `rootfs`/`rootfs_1` label. **ABORT/PAUSE immediately if anything is not 100% verified/confirmed**, as overwriting `mtd19` prevents cold-boot handoff and requires 3.3V UART serial recovery.

---

## Disclaimer

This firmware configuration and scripts are provided **"AS IS"**, without warranty of any kind. Modifying ISP-supplied hardware, flashing custom firmware, or altering boot configurations carries a risk of bricking your device or voiding your warranty. You are solely responsible for verifying your partition layout, maintaining backups, and complying with applicable laws and ISP terms of service.

## License

Licensed under **GPL-2.0** — see [COPYING](COPYING) and [LICENSE](LICENSE).
