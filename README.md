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
4. **Same-build artifacts:** flash `factory.ubi` and stage `owrt_Image` from the **same CI run**. Mixing a kernel from one build with a rootfs from another can break module loading or drivers.

---

## Features & Changes Included

### Packages ([aap321nk.config](aap321nk.config))
- **Core & LuCI:** `luci`, `luci-ssl` (HTTPS on `:443`), `ucode-mod-digest`, `curl`, `ip-full`, `dumpimage`, `openssl-util`, `ipq-wifi-glinet_gl-b3000`
- **Networking / VPN / QoS / SIP-Bridge Readiness:** `kmod-tun` (`/dev/net/tun`), `kmod-wireguard`, `sqm-scripts` + `luci-app-sqm` (`CAKE` QoS), `miniupnpd-nftables` + `luci-app-upnp`, `crun`, `kmod-ipsec` (`xfrm_user`), `kmod-ipsec4` (`esp4`), `kmod-ipsec6` (`esp6`), `kmod-xfrm-interface`, `kmod-veth`, `kmod-nfnetlink`, `kmod-nf-conntrack-netlink`, `kmod-sched-*`, `kmod-ifb`, `iptables-nft`, `ip6tables-nft`, `iptables-mod-conntrack-extra`, `iptables-mod-ipopt`, `ipset`
- **Traffic Monitoring & Utilities:** `nlbwmon` + `luci-app-nlbwmon`, `vnstat2` + `vnstati2` + `luci-app-vnstat2`, `watchcat` + `luci-app-watchcat`, `etherwake` + `luci-app-wol`, `tcpdump`, `iperf3`, `nano`
- **Performance & Wi-Fi:** `irqbalance` (enabled on first boot), `zram-swap` (compressed RAM swap), `wpad-mbedtls` (full 802.11k/v/r & DAWN support), `usteer` + `luci-app-usteer` (band steering)

### Custom Rootfs Overlay (`aap321nk-overlay/`)
- **First-Boot Defaults (`etc/uci-defaults/98-aap321nk-defaults`):**
  - Hostname: `Nokia-AAP321NK`, timezone `Asia/Kolkata` (`12h` clock), LAN IP `192.168.1.1`
  - Wi-Fi defaults: open SSID `Nokia-Beacon` on 2.4 GHz (`HE20`, `25 dBm`) and 5 GHz (`HE80`, `30 dBm`), country `CA` (regulatory workaround: `phy0` firmware omits 2.4 GHz rules for `IN`, and `AU`/`NZ` clamped 5 GHz to `23 dBm`; `CA` keeps channels 1-13 and 5 GHz ch149 at `30 dBm`), `802.11k` + `802.11v` (`bss_transition`)
  - Wi-Fi country fix (`usr/share/ucode/wifi/hostapd.uc`): match each radio's `config.path` so one radio cannot overwrite another radio's `country_code` before hostapd config generation
  - IPv6: `ra`/`dhcpv6`/`ndp` relay on `lan` + `wan6`, `masq6='1'` on `wan` (NAT66 for ONTs without DHCPv6-PD), `sourcefilter='0'` on `wan6`/`wwan6`
  - Enables `irqbalance` (`irqbalance.irqbalance.enabled='1'`), sets LuCI `NoCI` as default, and applies `uhttpd` keepalive limits
- **Handoff Ack Writer (`etc/init.d/handoff-ack`, `S00`):**
  - Baked into the image. On every Mainline boot it mounts the vendor `cfg` UBI volume (`mtd15`), atomically increments `/configs/handoff.ack`, syncs, unmounts, and detaches only if it attached the volume.
  - Restores the handoff ack writer automatically after a slot-A (`mtd18`) reflash; the separate `cfg` volume survives reflashes of the OpenWrt slot.
  - Failure to find, mount, or update `cfg` is logged to `/dev/kmsg` and exits `0`, so boot is never blocked; Stock OS's auto-disarm remains the safety net.
- **Vendor Wi-Fi BDF Installer (`etc/init.d/aap321nk-wifi-bdf`, `S09`):**
  - Runs **before** `S10boot` / `kmodloader` loads `ath11k_ahb`, so the driver probes with the vendor board data on the first boot of a fresh image (no extra reboot required).
  - Mounts the Stock slot's `wifi_fw` UBI volume read-only (squashfs via `ubiblock`, with UBIFS fallback) and installs:
    - **2.4 GHz:** `bdwlan.b24` → `/lib/firmware/ath11k/IPQ5018/hw1.0/board.bin`
    - **5 GHz:** `qcn6122/bdwlan.b60` → `/lib/firmware/ath11k/QCN6122/hw1.0/board.bin`
  - Stages both files as `board.bin.new`, verifies both with MD5, then commits; only after both commits succeed does it remove the generic `board-2.bin` files from both directories.
  - Saves the original generic files once in `/root/bdf-backup/` (`.originals-saved` marker) and never overwrites those backups.
  - Writes `/etc/aap321nk-wifi-bdf.done` only after a fully successful install. A reflash wipes the overlay, so the script runs again automatically on the next first boot.
  - Proprietary vendor BDFs are read from the unit's own Stock slot and are **not** redistributed in this repository.
- **Wi-Fi First-Boot Init (`etc/init.d/aap321nk-wifi-init`, `S98`):**
  - Waits up to 15 seconds for `phy0` and `phy1`, applies the first-boot wireless UCI settings, writes `/etc/aap321nk-wifi-defaults-done`, clears any prior reboot guard, and runs `wifi reload`.
  - If a radio is still missing, it allows at most **one** guarded reboot (`/etc/aap321nk-wifi-rebooted`). If radios are still absent on the next boot, it logs, marks defaults done, and continues booting without looping or blocking every boot for 20 seconds.
- **Cellular Status LuCI Tab (`luci.odu` / `luci.ont` / `luci.calls_sms`):**
  - Upstream Nokia FWA ODU (`ODU Overview`), GPON/ONT (`GPON/ONT` for NetLink/JioFiber/DASAN), `Calls & SMS` (auto-detects SIP bridge, shows `SIP Bridge is not configured.` when absent), and `Settings` page, plus LuCI logout confirmation modal (`menu-bootstrap.js`).
  - Live `luci.odu status` polls reuse the cached ODU URL and static metadata, preventing ODU Overview `CPU / Memory` readings from timing out during 10-second refreshes.
- **Default LuCI Theme (`NoCI` / `/luci-static/nokialumia`):**
  - Ships `NoCI` as the default theme on first boot with adaptive **Nokia + OpenWrt** logos above the login card.
  - Includes `www/luci-static/resources/menu-nokialumia.js` (NokiaLumia menu/theme enhancements) and `usr/share/rpcd/acl.d/luci-theme-nokialumia.json` granting read-only access to CPU/memory/thermal telemetry for the theme header pills.
- **LED Status Daemon (`usr/bin/led-status.uc`):**
  - Solid Green (Internet up + 5G `n78` or ONT), Blinking Red (Internet up + 4G/non-`n78` ODU), Solid Red (WAN up, Internet down), Solid White (no WAN).
- **Auto-Mount `user_data` (`etc/init.d/mount-userdata`) & Safety Guard (`97-sysupgrade-guard`):**
  - Automatically mounts `user_data` (`145.6 MiB` UBIFS) at `/opt` on every boot and blocks accidental `sysupgrade` / `firstboot` / `jffs2reset` inside Mainline OpenWrt.

---

## Handoff, Ack, and First-Boot Flow

The unit still **cold-boots Stock OS first**. The Stock-side handoff hook stages `owrt_Image` + DTB and hands the CPU to Mainline; this image does not change U-Boot, `BOOTCONFIG`, or the active boot slot.

### How the handoff ack works

1. When armed (`/configs/handoff.off` absent), Stock's hook (`stock/handoff.sh` from the handoff repo) records `/configs/handoff.fired` and fires `idu_guard`.
2. Mainline boots and `S00handoff-ack` increments `/configs/handoff.ack` on the persistent `cfg` UBI volume (`mtd15`).
3. On the next Stock boot, `handoff.sh` compares `handoff.ack` with `handoff.ack_seen`:
   - **`ack > seen`** → logs `OK: last hand-off reached mainline (...) - re-arming`, clears `handoff.fired`, and the next cold boot hands off again.
   - **`ack == seen`** → logs `AUTO-DISARM: last hand-off never reached mainline (...)`, writes `/configs/handoff.off`, and stays in Stock OS. This is the boot-loop safety net for a hung TrustZone handoff, watchdog reset, or a broken Mainline image.
4. Because `handoff-ack` is now inside the OpenWrt image overlay, flashing a new `factory.ubi` to `mtd18` no longer loses the ack writer: the first Mainline boot of the new image restores it and increments the ack automatically.
5. **Older images** (built before this change) still need `mainline/install.sh` from the handoff repo run once in Mainline. For new images, that step is optional for the ack; `mainline/install.sh` is still useful if you want to install a per-unit `identity/odcpe.conf`.

### First-boot sequence (fresh overlay / after reflash)

| Stage | What happens | Expected result |
|---|---|---|
| Preinit | Mounts the slot-A squashfs rootfs and UBIFS overlay (`rootfs_data`) | Fresh overlay; prior runtime config is reset |
| `S00handoff-ack` | Attaches/mounts `cfg`, bumps `handoff.ack`, cleans up | `/configs/handoff.ack` increases by 1; `dmesg` shows `handoff-ack: bumped to <n>` |
| `S09aap321nk-wifi-bdf` | Extracts vendor BDFs from Stock `wifi_fw` read-only and installs them | `dmesg` shows `aap321nk-wifi-bdf: vendor BDFs installed`; both `board.bin` exist; both `board-2.bin` are absent; `/etc/aap321nk-wifi-bdf.done` exists |
| `S10boot` | `kmodloader` loads `ath11k_ahb` using the vendor BDFs; `98-aap321nk-defaults` applies defaults | Radios probe with full vendor board data; wireless defaults, IPv6, LuCI theme, and `irqbalance` enabled are written |
| `S19wpad` / `S90irqbalance` | Starts Wi-Fi and IRQ balancing | APs and service start with the first-boot config |
| `S98aap321nk-wifi-init` | Waits for `phy0`/`phy1`, applies wireless settings, reloads | `/etc/aap321nk-wifi-defaults-done` exists; no reboot guard marker remains |
| Failure fallback | Missing vendor files, mount/copy/MD5 failure, or missing radios | See fallback behavior below; boot still completes |

### Verifying the first boot (Mainline side)

```sh
dmesg | grep -E 'handoff-ack|aap321nk-wifi-bdf|aap321nk-wifi-init'
ls -l /etc/aap321nk-wifi-bdf.done /etc/aap321nk-wifi-defaults-done
ls -l /lib/firmware/ath11k/IPQ5018/hw1.0/board.bin \
      /lib/firmware/ath11k/QCN6122/hw1.0/board.bin
ls /lib/firmware/ath11k/IPQ5018/hw1.0/board-2.bin \
   /lib/firmware/ath11k/QCN6122/hw1.0/board-2.bin 2>&1
iwinfo phy0-ap0 info | grep -E 'SSID|Channel|HT Mode|Tx-Power'
iwinfo phy1-ap0 info | grep -E 'SSID|Channel|HT Mode|Tx-Power'
```

Expected results:

- Both `.done` markers exist. `/etc/aap321nk-wifi-rebooted` is absent on a healthy first boot.
- Both vendor `board.bin` files exist and both `board-2.bin` paths report `No such file or directory`.
- In `iwinfo`, SSID `Nokia-Beacon` is active on 2.4 GHz (`HE20`, configured `25 dBm`) and 5 GHz (`HE80`, configured `30 dBm`). The vendor BDF removes the generic `22 dBm` 5 GHz cap; `25 dBm` on 2.4 GHz is the configured value below the vendor `30 dBm` capability. Confirm BDF activation by the `board.bin` files and missing `board-2.bin`, not by the 2.4 GHz number alone.
- The default SSID is **open** (`encryption='none'`). Set WPA2/WPA3 encryption before normal use.

### Wi-Fi BDF and fallback behavior

- **Source:** vendor files come only from the Stock slot's `wifi_fw` UBI volume on the unit. The script finds `wifi_fw` by scanning both `rootfs_1` and `rootfs` partitions and matching volume names, so it tolerates any slot label ordering.
- **Read-only stock access:** the stock slot is mounted read-only; the script never writes to the Stock slot (`mtd19`) or to the radio calibration (`ART`). Installed BDFs, backups, and markers live in the Mainline overlay on slot A.
- **Cleanup:** the temporary `ubiblock`, mount, and any UBI device the script attached are always removed, including on failure paths. `ubiblock` create/remove both use the UBI volume node (`/dev/ubiX_Y`), as required by `mtd-utils`.
- **Retryable failure:** if `wifi_fw` is missing/damaged, the vendor files are missing, or staging/MD5 verification fails, the script leaves the generic `board-2.bin` files in place, does not write the completion marker, logs the reason to `/dev/kmsg`, and exits `0`. It retries on the next boot. The unit still boots with generic Wi-Fi limits rather than failing to boot.
- **One guarded radio retry:** if `phy0`/`phy1` do not appear within 15 seconds at `S98`, `aap321nk-wifi-init` writes `/etc/aap321nk-wifi-rebooted`, syncs, and schedules one reboot after 5 seconds. On the next boot, if radios are still missing, it marks defaults done and continues without rebooting again. Because `handoff-ack` is baked into the image, this guarded reboot no longer depends on an overlay ack script surviving a previous slot-A reflash.
- **Manual fallback:** if you bypass the image script, the manual BDF procedure remains available in the handoff/recovery docs; on a normal image build, no manual BDF copy or second reboot should be required.

---

## Build & Installation Instructions

### 1. Build (GitHub Actions)

1. Open **Actions → Build AAP321NK OpenWrt (kmod-tun + Router Basics) → Run workflow** (`workflow_dispatch`) and select branch **`AAP321NK`** (this is how the verified `AAP321NK` branch is built; the workflow's automatic push trigger currently targets `aap321nk-tun-build`).
2. The workflow compiles with `ccache` + `dl/` caching and uploads the **`AAP321NK-OpenWRT-v1.1`** Actions artifact. It does **not** create or publish a GitHub Release.
3. Download and extract the artifact. It contains:
   - `targets/openwrt-qualcommax-ipq50xx-airtel_aap321nk-squashfs-factory.ubi`
   - `owrt_Image` (extracted arm64 kernel)
   - `packages/`
   - `SHA256SUMS`

Do not flash until the workflow succeeds, and always use `factory.ubi` + `owrt_Image` from the same run.

### 2. Flash (Stock OS only) and stage the handoff kit

Follow the [AAP321NK-R3.0-Handoff](https://github.com/May-be-a-Human/AAP321NK-R3.0-Handoff) runbook for full details and serial-console recovery steps. The image-specific sequence is:

1. **Verify and back up from Stock OS:** confirm `mtd18` is the inactive slot and `mtd19` is the running Stock OS, then back up the target slot and `cfg` before flashing. Check that no UBI device is attached to `mtd18` (`ubidetach -m 18` if needed).
2. **Flash only `mtd18`:**
   ```sh
   ubiformat /dev/mtd18 -f /tmp/factory.ubi -y
   ```
   Never flash `factory.ubi` to `mtd19`.
3. **Update the staged kernel:** replace the handoff kit's `kit/owrt_Image` with the artifact's `owrt_Image` from this same build (or copy it to `/opt/iduhandoff/owrt_Image` on the unit and verify its SHA-256 against `SHA256SUMS`).
   - Keep the slot-A DTB `kit/owrt_mem.slotA.dtb` (MD5 `2a24e6293995ad92ec5e603e4a326ea6`, `ubi.mtd=rootfs`).
   - Keep `/opt/iduhandoff/slot` set to `A`.
4. **Install/refresh the Stock-side hook (fresh setups):** from the handoff repo, run `stock/install.sh /tmp A` from Stock OS. It stages the kit and leaves the handoff disarmed with `/configs/handoff.off`. On an already-installed unit, updating `/opt/iduhandoff/owrt_Image` and verifying the slot/DTB is sufficient.

### 3. First Mainline boot, verify, and arm

1. From Stock OS, fire once manually (while disarmed):
   ```sh
   sh /tmp/stock/fire-once.sh
   ```
   The new image boots Mainline and its baked-in `S00handoff-ack` increments `/configs/handoff.ack` automatically. No `mainline/install.sh` is required for the ack on this image.
2. On Mainline, run the verification commands in **Verifying the first boot** above and confirm `handoff.ack` incremented, the BDF markers/files exist, and both radios are up with the expected SSID/modes.
3. Cold-boot back to Stock OS while still disarmed, then arm the handoff:
   ```sh
   rm /configs/handoff.off && sync
   ```
4. Cold-cut power and let the unit run untouched. On the next Stock visit, check:
   ```sh
   tail -n 5 /configs/handoff.log
   cat /configs/handoff.ack /configs/handoff.ack_seen
   ```
   Expect `OK: last hand-off reached mainline (ack <n> > seen <older>) - re-arming`.
5. Perform **two cold cycles** to confirm the handoff loop is self-sustaining without manual steps.
6. **Optional per-unit identity:** `factory.ubi` ships no unit identity. Install your own `identity/odcpe.conf` on the `cfg` volume (`/mnt/cfg/odcpe.conf`, mode `0600`) or via `mainline/install.sh` after boot. Never bake per-unit identity, credentials, or backups into a public image.

---

## Critical Warnings

> 1. **Never** run `sysupgrade` or a factory reset from inside Mainline OpenWrt on the `AAP321NK`; the image includes `97-sysupgrade-guard` to block accidental `sysupgrade` / `firstboot` / `jffs2reset`. Upgrades use the cold-boot handoff/reflash path.
> 2. **Never overwrite `mtd19` (Stock OS)**—always verify by **MTD number** (`mtd18` = OpenWrt, `mtd19` = Stock OS), not by the swapped `rootfs`/`rootfs_1` label. **ABORT/PAUSE immediately if anything is not 100% verified/confirmed**, as overwriting `mtd19` prevents cold-boot handoff and requires 3.3V UART serial recovery.
> 3. Reflashing `mtd18` erases the Mainline `rootfs_data` overlay: root password, wireless settings, and runtime configs reset. Back up personal configs before flashing; per-unit data on `cfg` and `user_data` is separate.
> 4. Keep `factory.ubi` and `owrt_Image` from the same CI build. Do not publish or commit private backups, identity files, credentials, SMS data, or per-unit logs.

---

## Disclaimer

This firmware configuration and scripts are provided **"AS IS"**, without warranty of any kind. Modifying ISP-supplied hardware, flashing custom firmware, or altering boot configurations carries a risk of bricking your device or voiding your warranty. You are solely responsible for verifying your partition layout, maintaining backups, and complying with applicable laws and ISP terms of service.

## License

Licensed under **GPL-2.0** — see [COPYING](COPYING) and [LICENSE](LICENSE).
