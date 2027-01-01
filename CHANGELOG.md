# Changelog

All notable changes to this project are documented in this file.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## 1.0.0 - 2027-01-01

First published version.

### Added
- Processor and temperature with a 24-hour graph, memory and disk with used and free space.
- Fan speed, load, power supply (low voltage), swap, network speed and IP address.
- Database size with a 7-day graph.
- Drive health: wear, temperature and data written.
- Last and next automatic backup, with a warning when a backup failed or is overdue.
- Updates for the firmware, Core, OS and add-ons.
- Status badge that shows the most severe problem.
- Buttons to run a backup, restart Home Assistant and reboot the Raspberry Pi. They ask first and are locked while a backup is running.
- Entities are found automatically and can be chosen by hand.
- Visual editor for the title, picture, language, visible items, limits and entities.
- English and German, light and dark themes.
- The same card as YAML for `button-card` and `mini-graph-card` (`button-card/pi5-system-card.yaml`).
- Example sensors for the drive temperature and data written (`examples/drive-sensors.yaml`).
- MIT license.

[Unreleased]: https://github.com/stefan6682/ha-pi-system-card/commits/main
