# Pi System Card

A Home Assistant card that monitors the Raspberry Pi it runs on: processor, temperature, memory, disk, network, drive health, backups and updates. It finds its sensors by itself and has a visual editor. English and German, light and dark themes, no dependencies.

<p>
  <img src="images/card-dark.png" alt="Pi System Card in a dark theme, everything healthy (demo data)" width="400">
  <img src="images/card-light.png" alt="Pi System Card in a light theme with low voltage, a high temperature and a failed backup (demo data)" width="400">
</p>

- **Status badge:** shows the most severe problem, for example low voltage, a high temperature or a failed backup. Tap it to open the cause.
- **Graphs:** 24 hours for the processor and temperature, 7 days for the database. Point at a graph to see the value at that time. Next to the current values are the highest temperature in 24 hours and the change of the database size in 7 days.
- **Buttons:** run a backup, restart Home Assistant or reboot the Pi. Each one asks first, and all are locked while a backup is running. Only administrators see them.

In compact mode, the card only shows the main values until you tap **Details**:

<img src="images/compact.png" alt="Pi System Card in compact mode (demo data)" width="400">

There is also a [version for button-card](#button-card-version).

## Installation

### HACS

[![Open your Home Assistant instance and open this repository in HACS.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=stefan6682&repository=ha-pi-system-card&category=plugin)

Click the button, or add the repository by hand:

1. In HACS, open *⋮ → Custom repositories*, add `https://github.com/stefan6682/ha-pi-system-card` with the type **Dashboard**.
2. Download **Pi System Card** and reload the browser.

### Manual

1. Copy `pi-system-card.js` to `<config>/www/pi-system-card.js`.
2. Go to *Settings → Dashboards → ⋮ → Resources* and add `/local/pi-system-card.js` as a **JavaScript module**.
3. Hard-reload the browser.

Then add the card to a dashboard. This is all it needs:

```yaml
type: custom:pi-system-card
```

## Sensors

Most sensors already exist in Home Assistant but are disabled. Tiles without a sensor are hidden and appear once you enable it, at the latest after a minute.

| Tile | Where the sensor comes from |
|---|---|
| Processor, temperature, memory, disk, load, swap, uptime | [System Monitor](https://www.home-assistant.io/integrations/systemmonitor/): enable the sensors under *Settings → Devices & services → Entities* (filter: disabled) |
| Fan | System Monitor: *Fan speed*, if it exists. Otherwise [`examples/fan-sensor.yaml`](examples/fan-sensor.yaml) for the fan of a Pi 5 |
| Network and IP address | System Monitor: *Network throughput in / out* and *IPv4 address* of `eth0`, `end0` or `wlan0` |
| Power supply | [Raspberry Pi Power Supply Checker](https://www.home-assistant.io/integrations/rpi_power/) |
| Drive health: wear | *Disk lifetime* of the **Home Assistant Host** device (Supervisor). Only NVMe and eMMC drives report it |
| Drive health: temperature (NVMe) and data written | [`examples/drive-sensors.yaml`](examples/drive-sensors.yaml), to be added to `configuration.yaml` |
| Database | Any sensor for the database size whose ID ends in `db_size` or `database_size`, or one chosen in the editor. Excluded from the recorder? See [Database chart](#database-chart) |
| Backup | Built in, as soon as automatic backups are set up |
| Updates | Built in. The firmware needs an entity like `update.raspberry_pi_5_firmware` |

The graphs use the statistics of a sensor. Sensors without a `state_class` use their history instead. Without graphs (`show_graphs: false`), the highest temperature and the change of the database are hidden too.

### Database chart

A sensor that is excluded from the recorder has no chart. The recorder cannot record a sensor less often, but a copy that changes only once an hour can be recorded at almost no cost: [`examples/database-hourly.yaml`](examples/database-hourly.yaml). The card finds this copy by itself. The change in 7 days appears once there is data for at least 6 days.

## Options

All options can be set in the visual editor. For every entity field it shows which sensor the card has found.

<img src="images/editor.png" alt="Sections of the visual editor (simplified form fields from the demo)" width="400">

| Option | Default | Description |
|---|---|---|
| `title` | | Title of the card. Empty: name of the model |
| `compact` | `false` | Show only the processor, temperature, memory and disk. The rest opens with a tap |
| `model` | `auto` | Drawing of the Raspberry Pi: `pi5`, `pi4`, `pi3` or `zero2`. `auto` takes the model from the firmware entity, otherwise it is a Pi 5 |
| `image` | | Own picture instead of the drawing, e.g. `/local/pi5.png` |
| `language` | `auto` | `auto`, `en` or `de` |
| `show_picture`, `show_graphs`, `show_fan`, `show_load`, `show_power`, `show_swap`, `show_network`, `show_database`, `show_drive`, `show_backup`, `show_backup_button`, `show_updates`, `show_restart_buttons` | `true` | Show or hide an item |

### Models

<img src="images/models.png" alt="The drawings of the Raspberry Pi 5, 4, 3 and Zero 2 W in the card (demo data)" width="800">

### Limits

A value turns yellow at `_warn` and red at `_crit`.

| Option | Yellow | Red |
|---|---|---|
| `temperature_warn`, `temperature_crit` (°C) | 60 | 75 |
| `cpu_warn`, `cpu_crit` (%) | 70 | 90 |
| `memory_warn`, `memory_crit` (%) | 70 | 90 |
| `disk_warn`, `disk_crit` (%) | 75 | 90 |
| `swap_warn`, `swap_crit` (%) | 50 | 80 |
| `drive_wear_warn`, `drive_wear_crit` (%) | 80 | 95 |
| `drive_temperature_warn`, `drive_temperature_crit` (°C) | 65 | 75 |

Temperature limits are always in °C, also for sensors in °F. The load is compared with `cores` (default 4): yellow from 70 %, red from 100 % of the cores. Swap and load do not change the status badge.

A backup is late one day after it was due and overdue after about two missed backups, based on your own schedule.

### Entities

Only needed when the card does not find a sensor or picks the wrong one:

`cpu_entity`, `temperature_entity`, `memory_percent_entity`, `memory_used_entity`, `memory_free_entity`, `disk_percent_entity`, `disk_used_entity`, `disk_free_entity`, `swap_percent_entity`, `swap_used_entity`, `load_1m_entity`, `load_5m_entity`, `load_15m_entity`, `fan_entity`, `power_entity`, `boot_entity`, `network_in_entity`, `network_out_entity`, `ip_entity`, `database_entity`, `drive_wear_entity`, `drive_temperature_entity`, `drive_written_entity`, `backup_last_entity`, `backup_attempt_entity`, `backup_next_entity`, `backup_state_entity`, `firmware_entity`, `core_entity`, `os_entity`

```yaml
type: custom:pi-system-card
title: Home server
compact: true
temperature_warn: 65
show_swap: false
database_entity: sensor.my_database
```

### Colours

The card uses the theme colours `success-color`, `warning-color` and `error-color`. The theme variables `pi-system-graph-color` and `pi-system-tile-color` change the database graph and the background of the tiles.

## button-card version

[`button-card/pi5-system-card.yaml`](button-card/pi5-system-card.yaml) is the same card built with [button-card](https://github.com/custom-cards/button-card) and [mini-graph-card](https://github.com/kalkih/mini-graph-card), in English only. It is useful if you already use these cards or want to change the layout in YAML. Install both cards, then paste the file under *Add card → Manual*. Limits and some entity names are at the top of the file; the other entity names are in the tiles.

## Demo

`powershell -ExecutionPolicy Bypass -File demo/serve.ps1 -Port 8769`, then open `http://127.0.0.1:8769/demo/`. The demo uses simulated data and loads its icons from jsDelivr. `demo/readme-image.ps1` renders the pictures in this file.

## Changelog

See [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE)
