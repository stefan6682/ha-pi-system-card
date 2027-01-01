/*
 * Pi System Card for Home Assistant
 * System monitor for a Raspberry Pi: processor, temperature, memory, disk, network,
 * drive health, backups and updates. No build step, no dependencies.
 */

const CARD_VERSION = "1.2.1";
const CARD_TAG = "pi-system-card";
const EDITOR_TAG = "pi-system-card-editor";

const DEFAULTS = {
  title: "", // empty: name of the model
  model: "auto", // auto | pi5 | pi4 | pi3 | zero2
  compact: false, // only the main tiles, the rest opens with a tap
  language: "auto", // auto | en | de
  image: "", // own picture, e.g. /local/pi5.png
  // visible items
  show_picture: true,
  show_graphs: true,
  show_fan: true,
  show_load: true,
  show_power: true,
  show_swap: true,
  show_network: true,
  show_database: true,
  show_drive: true,
  show_backup: true,
  show_backup_button: true,
  show_updates: true,
  show_restart_buttons: true,
  // limits for yellow (warn) and red (crit)
  cpu_warn: 70,
  cpu_crit: 90,
  temperature_warn: 60, // always in °C
  temperature_crit: 75,
  memory_warn: 70,
  memory_crit: 90,
  disk_warn: 75,
  disk_crit: 90,
  swap_warn: 50,
  swap_crit: 80,
  drive_wear_warn: 80,
  drive_wear_crit: 95,
  drive_temperature_warn: 65, // always in °C
  drive_temperature_crit: 75,
  cores: 4, // a load equal to the number of cores means fully busy
};

/* ------------------------------------------------------------ entities */

/** Entity IDs of System Monitor, with or without the device name in front. */
const sm = (name) => new RegExp(`^sensor\\.(system_monitor_)?${name}$`);
const bk = (name) => new RegExp(`^sensor\\.backup_(backup_)?${name}$`);

/**
 * How each entity is found when it is not configured: integration and translation key
 * (these do not depend on the language or a changed entity ID), then the entity ID.
 */
const DETECT = {
  cpu: ["systemmonitor", "processor_use", sm("processor_use")],
  temperature: ["systemmonitor", "processor_temperature", sm("processor_temperature")],
  memory_percent: ["systemmonitor", "memory_use_percent", sm("memory_(use_percent|usage)")],
  memory_used: ["systemmonitor", "memory_use", sm("memory_use")],
  memory_free: ["systemmonitor", "memory_free", sm("memory_free")],
  disk_percent: ["systemmonitor", "disk_use_percent", sm("disk_(use_percent|usage)(_.*)?")],
  disk_used: ["systemmonitor", "disk_use", sm("disk_use(_(?!percent).*)?")],
  disk_free: ["systemmonitor", "disk_free", sm("disk_free(_.*)?")],
  boot: ["systemmonitor", "last_boot", sm("(last_boot|uptime)")],
  fan: ["systemmonitor", "fan_speed", /^sensor\.(system_monitor|pi|rpi|raspberry|cpu|pwmfan).*fan_speed$/],
  load_1m: ["systemmonitor", "load_1m", sm("load_1_?m(in)?")],
  load_5m: ["systemmonitor", "load_5m", sm("load_5_?m(in)?")],
  load_15m: ["systemmonitor", "load_15m", sm("load_15_?m(in)?")],
  power: ["rpi_power", null, /^binary_sensor\.rpi_power_status$/],
  swap_percent: ["systemmonitor", "swap_use_percent", sm("swap_(use_percent|usage)")],
  swap_used: ["systemmonitor", "swap_use", sm("swap_use")],
  network_in: ["systemmonitor", "throughput_network_in", sm("network_throughput_in_.*")],
  network_out: ["systemmonitor", "throughput_network_out", sm("network_throughput_out_.*")],
  ip: ["systemmonitor", "ipv4_address", /^sensor\.((system_monitor_)?ipv4_address_.*|local_ip)$/],
  database: [null, null, /^sensor\.(.*(db|database)_size|database_size_hourly)$/],
  drive_wear: ["hassio", "disk_life_time", /^sensor\..*disk_life_?time$/],
  drive_temperature: [null, null, /^sensor\.(drive_temperature|.*nvme.*temperature)$/],
  drive_written: [null, null, /^sensor\.drive_data_written$/],
  backup_last: ["backup", "last_successful_automatic_backup", bk("last_successful_automatic_backup")],
  backup_attempt: ["backup", "last_attempted_automatic_backup", bk("last_attempted_automatic_backup")],
  backup_next: ["backup", "next_scheduled_automatic_backup", bk("next_scheduled_automatic_backup")],
  backup_state: ["backup", "backup_manager_state", bk("manager_state")],
  firmware: [null, null, /^update\.raspberry_pi.*firmware$/],
  core: [null, null, /^update\.home_assistant_core_update$/],
  os: [null, null, /^update\.home_assistant_operating_system_update$/],
};
const ENTITY_KEYS = Object.keys(DETECT);
for (const k of ENTITY_KEYS) DEFAULTS[`${k}_entity`] = ""; // empty: found automatically

const DOMAIN = { power: "binary_sensor", firmware: "update", core: "update", os: "update" };
const LAN = /_(eth|end|wlan|enp|wlp)\w*$/;
const INTERNAL = /_(docker|hassio|veth|lo$|lo_|br_)/;

const HOURLY = "sensor.database_size_hourly"; // examples/database-hourly.yaml

/** Entity ID for every key: the configured one, otherwise the detected one, or "". */
function resolveEntities(hass, config) {
  const states = Object.keys(hass.states);
  const found = {};
  for (const key of ENTITY_KEYS) {
    if (config[`${key}_entity`]) {
      found[key] = config[`${key}_entity`];
      continue;
    }
    const [platform, translation, pattern] = DETECT[key];
    const prefix = `${DOMAIN[key] ?? "sensor"}.`;
    const byRegistry = platform ? states.filter((id) => {
      const e = id.startsWith(prefix) && hass.entities?.[id];
      return e && e.platform === platform && (!translation || e.translation_key === translation);
    }) : [];
    let hits = byRegistry.length ? byRegistry : states.filter((id) => pattern.test(id));
    if (["network_in", "network_out", "ip"].includes(key)) {
      hits = hits.filter((id) => !INTERNAL.test(id));
      const lan = hits.filter((id) => LAN.test(id));
      if (lan.length) hits = lan;
    }
    // the hourly copy has a chart, its original may be excluded from the recorder
    if (key === "database" && hits.includes(HOURLY)) hits = [HOURLY];
    // several disks: the shortest ID is the main one
    found[key] = hits.sort((a, b) => a.length - b.length || a.localeCompare(b))[0] ?? "";
  }
  return found;
}

/** Update entities of the add-ons: everything of the Supervisor except Core, OS and Supervisor itself. */
const addonUpdates = (hass, found) => Object.keys(hass.states).filter((id) =>
  id.startsWith("update.") && hass.entities?.[id]?.platform === "hassio" &&
  id !== found.core && id !== found.os && !/^update\.home_assistant_(core|operating_system|supervisor)_update$/.test(id));

/* ---------------------------------------------------------------- texts */

const TEXT = {
  en: {
    cpu: "Processor", temperature: "Temperature", memory: "Memory", disk: "Disk", fan: "Fan", load: "Load 1/5/15", power: "Power supply", swap: "Swap",
    network: "Network", database: "Database, 7 days", drive: "Drive health", backup: "Backup", firmware: "Firmware", core: "Core", os: "OS", addons: "Add-ons",
    off: "Off", ok: "OK", tooLow: "Too low", current: "Current", update: "Update", fresh: (n) => `${n} new`,
    peakTitle: "Highest value in 24 hours", growthTitle: "Change in 7 days",
    usage: (used, free) => [used && `${used} used`, free && `${free} free`].filter(Boolean).join(", "),
    up: (d, h, m) => (d ? `Up ${d} d ${h} h` : `Up ${h} h ${m} min`), since: (s) => `Since ${s}`,
    worn: (n) => `${n} % worn`, written: (s) => `${s} written`, noWear: "Wear not reported",
    ago: (m, h, d) => (m < 60 ? `${m} min ago` : h < 48 ? `${h} h ago` : `${d} days ago`), never: "never",
    next: (s) => `Next ${s}`, noNext: "None scheduled", running: "Running now", failed: (s) => `Failed, last good ${s}`,
    runBackup: "Run now", busy: "Running", restart: "Restart HA", reboot: "Reboot Pi", locked: "Locked while a backup is running",
    healthy: "Healthy", noData: "No data",
    empty: "No sensors found. Add the System Monitor integration and enable its sensors, or choose the entities in the card editor.",
    status: {
      power: ["", "Low voltage"], temperature: ["Warm", "Hot"], cpu: ["CPU busy", "CPU full"], memory: ["Memory high", "Memory full"], disk: ["Disk filling", "Disk full"],
      wear: ["Drive wearing", "Drive worn"], driveTemp: ["Drive warm", "Drive hot"], backup: ["Backup late", "Backup overdue"], backupFailed: "Backup failed",
    },
    ask: {
      backup: ["Start a backup now?", "Start"],
      restart: ["Restart Home Assistant? It will be unavailable for a few minutes.", "Restart"],
      reboot: ["Reboot the whole Raspberry Pi? Home Assistant and all add-ons will stop until it is back.", "Reboot"],
      cancel: "Cancel",
    },
    more: "Details", less: "Less", auto: "Automatic", titleHelp: "Empty: name of the model",
    foundAs: (id) => `Empty: found automatically (${id})`, notFound: "Empty: nothing found automatically",
    sections: { general: "Title, picture & language", items: "Visible items", limits: "Limits (yellow / red)", system: "Entities: system", storage: "Entities: network, database & drive", service: "Entities: backup & updates" },
    labels: {
      title: "Title", model: "Raspberry Pi model", compact: "Compact (open the rest with a tap)", language: "Language", image: "Own picture (path or URL)",
      show_picture: "Picture", show_graphs: "Graphs", show_fan: "Fan", show_load: "Load", show_power: "Power supply", show_swap: "Swap", show_network: "Network",
      show_database: "Database", show_drive: "Drive health", show_backup: "Backup", show_backup_button: "Button: run backup", show_updates: "Updates", show_restart_buttons: "Buttons: restart & reboot",
      cpu_warn: "Processor, yellow", cpu_crit: "Processor, red", temperature_warn: "Temperature, yellow", temperature_crit: "Temperature, red", memory_warn: "Memory, yellow", memory_crit: "Memory, red",
      disk_warn: "Disk, yellow", disk_crit: "Disk, red", swap_warn: "Swap, yellow", swap_crit: "Swap, red", drive_wear_warn: "Drive wear, yellow", drive_wear_crit: "Drive wear, red",
      drive_temperature_warn: "Drive temperature, yellow", drive_temperature_crit: "Drive temperature, red", cores: "Processor cores",
      cpu_entity: "Processor use", temperature_entity: "Processor temperature", memory_percent_entity: "Memory, percent", memory_used_entity: "Memory, used", memory_free_entity: "Memory, free",
      disk_percent_entity: "Disk, percent", disk_used_entity: "Disk, used", disk_free_entity: "Disk, free", boot_entity: "Last boot", fan_entity: "Fan speed",
      load_1m_entity: "Load, 1 min", load_5m_entity: "Load, 5 min", load_15m_entity: "Load, 15 min", power_entity: "Power supply problem", swap_percent_entity: "Swap, percent", swap_used_entity: "Swap, used",
      network_in_entity: "Download speed", network_out_entity: "Upload speed", ip_entity: "IP address", database_entity: "Database size",
      drive_wear_entity: "Drive wear (% used)", drive_temperature_entity: "Drive temperature", drive_written_entity: "Drive data written",
      backup_last_entity: "Last successful backup", backup_attempt_entity: "Last attempted backup", backup_next_entity: "Next backup", backup_state_entity: "Backup manager state",
      firmware_entity: "Firmware update", core_entity: "Core update", os_entity: "OS update",
    },
  },
  de: {
    cpu: "Prozessor", temperature: "Temperatur", memory: "Arbeitsspeicher", disk: "Speicher", fan: "Lüfter", load: "Last 1/5/15", power: "Netzteil", swap: "Swap",
    network: "Netzwerk", database: "Datenbank, 7 Tage", drive: "Laufwerk", backup: "Backup", firmware: "Firmware", core: "Core", os: "OS", addons: "Add-ons",
    off: "Aus", ok: "OK", tooLow: "Zu niedrig", current: "Aktuell", update: "Update", fresh: (n) => `${n} neu`,
    peakTitle: "Höchster Wert in 24 Stunden", growthTitle: "Änderung in 7 Tagen",
    usage: (used, free) => [used && `${used} belegt`, free && `${free} frei`].filter(Boolean).join(", "),
    up: (d, h, m) => (d ? `Läuft ${d} T ${h} Std.` : `Läuft ${h} Std. ${m} Min.`), since: (s) => `Seit ${s}`,
    worn: (n) => `${n} % abgenutzt`, written: (s) => `${s} geschrieben`, noWear: "Abnutzung nicht gemeldet",
    ago: (m, h, d) => (m < 60 ? `vor ${m} Min.` : h < 48 ? `vor ${h} Std.` : `vor ${d} Tagen`), never: "nie",
    next: (s) => `Am ${s}`, noNext: "Keins geplant", running: "Läuft gerade", failed: (s) => `Fehlgeschlagen, letztes ${s}`,
    runBackup: "Starten", busy: "Läuft", restart: "HA neu starten", reboot: "Pi neu starten", locked: "Gesperrt, solange ein Backup läuft",
    healthy: "Alles gut", noData: "Keine Daten",
    empty: "Keine Sensoren gefunden. Füge die Integration Systemmonitor hinzu und aktiviere ihre Sensoren, oder wähle die Entitäten im Karten-Editor.",
    status: {
      power: ["", "Unterspannung"], temperature: ["Warm", "Heiß"], cpu: ["CPU hoch", "CPU voll"], memory: ["RAM hoch", "RAM voll"], disk: ["Speicher knapp", "Speicher voll"],
      wear: ["SSD altert", "SSD verschlissen"], driveTemp: ["SSD warm", "SSD heiß"], backup: ["Backup spät", "Backup fehlt"], backupFailed: "Backup-Fehler",
    },
    ask: {
      backup: ["Jetzt ein Backup starten?", "Starten"],
      restart: ["Home Assistant neu starten? Es ist dann einige Minuten nicht erreichbar.", "Neu starten"],
      reboot: ["Den ganzen Raspberry Pi neu starten? Home Assistant und alle Add-ons sind bis dahin gestoppt.", "Neu starten"],
      cancel: "Abbrechen",
    },
    more: "Details", less: "Weniger", auto: "Automatisch", titleHelp: "Leer: Name des Modells",
    foundAs: (id) => `Leer: automatisch gefunden (${id})`, notFound: "Leer: nichts automatisch gefunden",
    sections: { general: "Titel, Bild & Sprache", items: "Sichtbare Elemente", limits: "Grenzwerte (gelb / rot)", system: "Entitäten: System", storage: "Entitäten: Netzwerk, Datenbank & Laufwerk", service: "Entitäten: Backup & Updates" },
    labels: {
      title: "Titel", model: "Raspberry-Pi-Modell", compact: "Kompakt (Rest per Tipp öffnen)", language: "Sprache", image: "Eigenes Bild (Pfad oder URL)",
      show_picture: "Bild", show_graphs: "Diagramme", show_fan: "Lüfter", show_load: "Last", show_power: "Netzteil", show_swap: "Swap", show_network: "Netzwerk",
      show_database: "Datenbank", show_drive: "Laufwerk", show_backup: "Backup", show_backup_button: "Taste: Backup starten", show_updates: "Updates", show_restart_buttons: "Tasten: Neustart",
      cpu_warn: "Prozessor, gelb", cpu_crit: "Prozessor, rot", temperature_warn: "Temperatur, gelb", temperature_crit: "Temperatur, rot", memory_warn: "Arbeitsspeicher, gelb", memory_crit: "Arbeitsspeicher, rot",
      disk_warn: "Speicher, gelb", disk_crit: "Speicher, rot", swap_warn: "Swap, gelb", swap_crit: "Swap, rot", drive_wear_warn: "Abnutzung, gelb", drive_wear_crit: "Abnutzung, rot",
      drive_temperature_warn: "Laufwerkstemperatur, gelb", drive_temperature_crit: "Laufwerkstemperatur, rot", cores: "Prozessorkerne",
      cpu_entity: "Prozessorauslastung", temperature_entity: "Prozessortemperatur", memory_percent_entity: "Arbeitsspeicher, Prozent", memory_used_entity: "Arbeitsspeicher, belegt", memory_free_entity: "Arbeitsspeicher, frei",
      disk_percent_entity: "Speicher, Prozent", disk_used_entity: "Speicher, belegt", disk_free_entity: "Speicher, frei", boot_entity: "Letzter Start", fan_entity: "Lüfterdrehzahl",
      load_1m_entity: "Last, 1 Min.", load_5m_entity: "Last, 5 Min.", load_15m_entity: "Last, 15 Min.", power_entity: "Netzteil-Problem", swap_percent_entity: "Swap, Prozent", swap_used_entity: "Swap, belegt",
      network_in_entity: "Download", network_out_entity: "Upload", ip_entity: "IP-Adresse", database_entity: "Datenbankgröße",
      drive_wear_entity: "Abnutzung (% verbraucht)", drive_temperature_entity: "Laufwerkstemperatur", drive_written_entity: "Geschriebene Daten",
      backup_last_entity: "Letztes erfolgreiches Backup", backup_attempt_entity: "Letzter Backup-Versuch", backup_next_entity: "Nächstes Backup", backup_state_entity: "Status des Backup-Managers",
      firmware_entity: "Firmware-Update", core_entity: "Core-Update", os_entity: "OS-Update",
    },
  },
};

const langOf = (hass, override) => {
  const code = override && override !== "auto" ? override : hass?.locale?.language || hass?.language || "en";
  return code.toLowerCase().startsWith("de") ? "de" : "en";
};

/* -------------------------------------------------------------- helpers */

const el = (tag, cls, ...children) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  n.append(...children.filter((c) => c != null));
  return n;
};

const icon = (name) => {
  const i = document.createElement("ha-icon");
  i.setAttribute("icon", `mdi:${name}`);
  return i;
};

/** Numeric state, or null when missing / unavailable. */
const num = (st) => {
  const v = st ? parseFloat(st.state) : NaN;
  return isFinite(v) ? v : null;
};
const unitOf = (st, fallback = "") => st?.attributes?.unit_of_measurement ?? fallback;
const time = (st) => {
  const t = st ? Date.parse(st.state) : NaN;
  return isNaN(t) ? null : t;
};
const celsius = (v, unit) => (v != null && unit === "°F" ? (v - 32) / 1.8 : v);

/** 0 = fine, 1 = warn, 2 = critical */
const level = (v, warn, crit) => (v == null ? 0 : v >= crit ? 2 : v >= warn ? 1 : 0);
const LEVELS = ["good", "warn", "crit"];

const SIZES = [["B", "kB", "MB", "GB", "TB", "PB"], ["B", "KiB", "MiB", "GiB", "TiB", "PiB"]];

/** Value and unit of a data size in the largest fitting unit, e.g. 3380 MiB -> 3.3 GiB. */
function fitSize(v, unit) {
  const units = SIZES.find((s) => s.indexOf(unit) > 0) ?? (unit === "B" ? SIZES[1] : null);
  if (!units) return [v, unit];
  const step = units === SIZES[1] ? 1024 : 1000;
  let i = units.indexOf(unit);
  while (v >= step && i < units.length - 1) {
    v /= step;
    i++;
  }
  return [v, units[i]];
}

const DAY = 864e5;

/** State of the automatic backups. "Late" is judged against the user's own schedule. */
function backupStatus(last, attempt, next, state, now = Date.now()) {
  if (state === "create_backup") return { running: true, level: 0 };
  if (attempt != null && (last == null || attempt > last)) return { failed: true, level: 2 };
  if (last == null) return { unknown: true, level: 0 };
  const every = next != null && attempt != null && next > attempt ? Math.max(1, (next - attempt) / DAY) : 7;
  const age = (now - last) / DAY;
  return { level: age > every * 2 + 1 ? 2 : age > every + 1 ? 1 : 0 };
}

/* -------------------------------------------------------------- picture */

const box = (x, y, w, h, fill, rx = 1) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`;
const METAL = "#b9bfc4";
const CHIP = "#1b1d1f";
const FLEX = "#e8e4d8"; // connectors for flat cables
const BLACK = "#26292c";
const BLUE = "#2f7fd6";

const pins = (x, y) => `${box(x, y, 102, 11, "#17191b", 0)}<g stroke="#e3c558" stroke-width="2.4" stroke-dasharray="2.4 2.6"><path d="M${x + 2} ${y + 3.2}h99"/><path d="M${x + 2} ${y + 7.8}h99"/></g>`;
const holes = (...at) => `<g fill="none" stroke="#d9c26a" stroke-width="2">${at.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.2"/>`).join("")}</g>`;
const soc = (x, y, s) => box(x, y, s, s, "#c9ced2", 2) + box(x + 4, y + 4, s - 8, s - 8, "#dfe3e6", 1.5);
const usb = (y, colour) => box(140, y, 40, 29, "#c3c8cc", 1.5) + box(175, y + 4, 5, 21, colour);
const lan = (y) => box(134, y, 46, 32, "#aeb4b9", 1.5) + box(175, y + 5, 5, 22, BLACK);
const board = (...parts) => `<svg viewBox="0 0 184 120">${box(2, 4, 170, 112, "#1f7a45", 7)}${holes([9, 11], [125, 11], [9, 109], [125, 109])}${pins(16, 6)}${parts.join("")}</svg>`;

/** Simplified drawings, seen from above with the GPIO pins at the top. */
const MODELS = {
  pi5: {
    name: "Raspberry Pi 5",
    picture: board(
      soc(40, 36, 36), box(84, 34, 22, 28, CHIP), box(108, 68, 22, 22, CHIP), box(18, 28, 15, 17, METAL), box(4, 50, 6, 26, FLEX, 0), box(18, 58, 10, 10, CHIP, 0),
      box(88, 88, 5, 27, FLEX, 0), box(98, 88, 5, 27, FLEX, 0), box(16, 102, 18, 16, METAL, 2), box(44, 104, 14, 14, METAL), box(68, 104, 14, 14, METAL),
      usb(8, BLACK), usb(43, BLUE), lan(79),
    ),
  },
  pi4: {
    name: "Raspberry Pi 4",
    picture: board(
      soc(44, 38, 32), box(84, 38, 22, 30, CHIP), box(112, 50, 14, 14, CHIP), box(17, 24, 22, 18, METAL, 2), box(4, 46, 6, 34, FLEX, 0), box(22, 82, 11, 11, CHIP, 0),
      box(92, 78, 6, 37, FLEX, 0), box(15, 102, 18, 16, METAL, 2), box(47, 104, 14, 14, METAL), box(74, 104, 14, 14, METAL), box(103, 92, 14, 24, BLACK), box(106, 114, 8, 5, BLACK),
      lan(8), usb(46, BLUE), usb(82, BLACK),
    ),
  },
  pi3: {
    name: "Raspberry Pi 3",
    picture: board(
      soc(42, 40, 30), box(106, 66, 18, 18, CHIP), box(17, 24, 22, 18, METAL, 2), box(4, 46, 6, 34, FLEX, 0), box(22, 84, 10, 10, CHIP, 0), box(84, 40, 10, 10, CHIP, 0),
      box(89, 78, 6, 37, FLEX, 0), box(15, 106, 16, 12, METAL), box(50, 96, 30, 22, METAL), box(102, 92, 14, 24, BLACK), box(105, 114, 8, 5, BLACK),
      usb(8, BLACK), usb(43, BLACK), lan(79),
    ),
  },
  zero2: {
    name: "Raspberry Pi Zero 2 W",
    picture: `<svg viewBox="0 0 184 88">${box(4, 4, 176, 80, "#1f7a45", 9)}${holes([13, 13], [171, 13], [13, 75], [171, 75])}${pins(41, 7)}${[
      box(4, 30, 30, 32, METAL), box(58, 28, 34, 34, CHIP, 2), box(104, 30, 26, 22, METAL, 2), box(172, 28, 7, 34, FLEX, 0),
      box(28, 70, 26, 16, METAL), box(104, 74, 17, 12, METAL), box(138, 74, 17, 12, METAL),
    ].join("")}</svg>`,
  },
};

/** The configured model, or the one in the name of the firmware entity (update.raspberry_pi_5_firmware). */
function modelOf(config, ids) {
  if (MODELS[config.model]) return config.model;
  const n = /raspberry_pi_(\d)/.exec(ids.firmware)?.[1];
  return MODELS[`pi${n}`] ? `pi${n}` : "pi5";
}

/* ----------------------------------------------------------------- card */

const REFRESH_MS = 5 * 60e3; // graphs
const TICK_MS = 60e3; // uptime, age of the backup, newly added entities

/** Graphs: time range, number of points and the period of the statistics. */
const GRAPHS = {
  cpu: { hours: 24, points: 96, period: "5minute" },
  temperature: { hours: 24, points: 96, period: "5minute" },
  database: { hours: 168, points: 84, period: "hour" },
};

const MAIN = ["cpu", "temperature", "memory", "disk"]; // always visible in the compact mode

const ACTIONS = {
  backup: ["backup", "create_automatic"],
  restart: ["homeassistant", "restart"],
  reboot: ["hassio", "host_reboot"],
};

class PiSystemCard extends HTMLElement {
  static getStubConfig() {
    return {};
  }

  static getConfigElement() {
    return document.createElement(EDITOR_TAG);
  }

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._data = {}; // graph -> { id, start, values }
  }

  setConfig(config) {
    if (!config || typeof config !== "object") throw new Error("Invalid configuration");
    this._config = { ...DEFAULTS, ...config };
    this._layoutKey = null;
    this._registry = null;
    if (this._hass) this.hass = this._hass;
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    if (!this._registry || this._registry !== (hass.entities ?? true)) this._resolve();
    const seen = this._watched.map((id) => hass.states[id]);
    const layout = this._layout();
    if (layout !== this._layoutKey) {
      this._layoutKey = layout;
      this._build();
      if (this.isConnected) this._fetch();
    } else if (this._seen && seen.length === this._seen.length && seen.every((s, i) => s === this._seen[i])) return;
    this._seen = seen;
    this._update();
  }

  connectedCallback() {
    clearInterval(this._refresh);
    clearInterval(this._tick);
    this._refresh = setInterval(() => this._fetch(), REFRESH_MS);
    this._tick = setInterval(() => {
      if (!this._hass || !this._config) return;
      this._registry = null;
      this._seen = null;
      this.hass = this._hass;
    }, TICK_MS);
    if (this._layoutKey) this._fetch();
  }

  disconnectedCallback() {
    clearInterval(this._refresh);
    clearInterval(this._tick);
  }

  getCardSize() {
    return 4 + Math.ceil((this._tiles?.length ?? 16) * 0.7);
  }

  getGridOptions() {
    return { columns: 12, min_columns: 6, rows: "auto" };
  }

  get _t() {
    return TEXT[this._lang];
  }

  _resolve() {
    this._registry = this._hass.entities ?? true;
    this._ids = resolveEntities(this._hass, this._config);
    this._addons = addonUpdates(this._hass, this._ids);
    this._watched = [...Object.values(this._ids).filter(Boolean), ...this._addons];
  }

  _state(key) {
    return this._hass.states[this._ids[key]];
  }

  _fmt(v, digits = 0) {
    return v.toLocaleString(this._lang === "de" ? "de-DE" : "en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  }

  /** Data size of an entity as text, or "" when it has no value. */
  _size(key) {
    const st = this._state(key);
    const v = num(st);
    if (v == null) return "";
    const [size, unit] = fitSize(v, unitOf(st));
    return `${this._fmt(size, size >= 100 || unit === "B" ? 0 : 1)} ${unit}`.trim();
  }

  _date(ms, weekday) {
    return new Date(ms).toLocaleString(this._lang === "de" ? "de-DE" : "en-GB", { ...(weekday ? { weekday: "short" } : {}), day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  }

  get _backupRunning() {
    return this._state("backup_state")?.state === "create_backup";
  }

  /** Buttons are only for administrators, and only when Home Assistant has the action. */
  _can(action) {
    const [domain, service] = ACTIONS[action];
    return this._hass.user?.is_admin !== false && !!this._hass.services?.[domain]?.[service];
  }

  /* ------------------------------------------------------------- structure */

  /** Chooses the tiles that are switched on and have an entity. Returns a key that changes with the layout. */
  _layout() {
    const c = this._config;
    const ids = this._ids;
    const has = (...keys) => keys.some((k) => ids[k]);
    this._lang = langOf(this._hass, c.language);
    const backupButton = c.show_backup_button && this._can("backup");
    const all = [
      has("cpu") && "cpu",
      has("temperature") && "temperature",
      has("memory_percent") && "memory",
      has("disk_percent") && "disk",
      c.show_fan && has("fan") && "fan",
      c.show_load && has("load_1m", "load_5m", "load_15m") && "load",
      c.show_power && has("power") && "power",
      c.show_swap && has("swap_percent", "swap_used") && "swap",
      c.show_network && has("network_in", "network_out", "ip") && "network",
      c.show_database && has("database") && "database",
      c.show_drive && has("drive_wear", "drive_temperature", "drive_written") && "drive",
      c.show_backup && has("backup_last") && "backup",
      c.show_updates && has("firmware") && "firmware",
      c.show_updates && has("core") && "core",
      c.show_updates && has("os") && "os",
      c.show_updates && this._addons.length > 0 && "addons",
      c.show_restart_buttons && this._can("restart") && "restart",
      c.show_restart_buttons && this._can("reboot") && "reboot",
    ].filter(Boolean);
    const main = all.filter((k) => MAIN.includes(k));
    this._more = c.compact && main.length > 0 && all.length > main.length; // is there something to fold away?
    this._tiles = this._more && !this._open ? main : all;
    this._model = modelOf(c, ids);
    return [this._lang, this._model, backupButton, this._more, !!this._open, ...this._tiles].join(" ");
  }

  _build() {
    const t = this._t;
    const c = this._config;
    this._ui = {};
    const card = document.createElement("ha-card");

    const picture = el("div", "picture");
    if (c.image) {
      const img = el("img");
      img.src = c.image;
      img.alt = "";
      picture.append(img);
    } else {
      picture.innerHTML = MODELS[this._model].picture;
      picture.firstElementChild.setAttribute("aria-hidden", "true");
    }
    this._uptime = el("div", "sub");
    this._since = el("div", "sub");
    this._dot = el("span", "dot");
    this._status = el("span");
    const text = el("button", "text", el("div", "title", c.title || MODELS[this._model].name), this._uptime, this._since);
    text.type = "button";
    text.addEventListener("click", () => this._moreInfo("boot"));
    this._badge = el("button", "badge", this._dot, this._status);
    this._badge.type = "button";
    this._badge.addEventListener("click", () => this._openCause());
    card.append(el("div", "head", c.show_picture ? picture : null, text, this._badge));

    const monitors = this._tiles.filter((k) => k !== "restart" && k !== "reboot");
    if (!monitors.length) card.append(el("div", "empty", t.empty));
    const grid = el("div", "grid");
    // half-width tiles in a row; the last one of an odd group gets the full width
    let run = [];
    const close = () => {
      if (run.length % 2) run.at(-1).classList.add("full");
      run = [];
    };
    const GROUPS = { firmware: 1, core: 1, os: 1, addons: 1, restart: 2, reboot: 2 };
    let group = 0;
    for (const key of this._tiles) {
      if ((GROUPS[key] ?? 0) !== group) close();
      group = GROUPS[key] ?? 0;
      const node = this[`_make_${key}`]?.() ?? this._make(key);
      grid.append(node);
      if (node.classList.contains("full")) close();
      else run.push(node);
    }
    close();
    card.append(grid);
    if (this._more) {
      const toggle = el("button", "more", el("span", "", this._open ? t.less : t.more), icon(this._open ? "chevron-up" : "chevron-down"));
      toggle.type = "button";
      toggle.setAttribute("aria-expanded", String(!!this._open));
      toggle.addEventListener("click", () => {
        this._open = !this._open;
        this.hass = this._hass;
        this.shadowRoot.querySelector(".more")?.focus({ preventScroll: true });
      });
      card.append(toggle);
    }

    this._question = el("p");
    this._yes = el("button", "yes");
    const no = el("button", "no", t.ask.cancel);
    this._yes.type = no.type = "button";
    this._dialog = el("dialog", "", this._question, el("div", "answers", no, this._yes));
    no.addEventListener("click", () => this._dialog.close());
    this._dialog.addEventListener("click", (ev) => ev.target === this._dialog && this._dialog.close());
    this._yes.addEventListener("click", () => this._run());

    const style = document.createElement("style");
    style.textContent = STYLES;
    this.shadowRoot.replaceChildren(style, card, this._dialog);
    for (const key of Object.keys(GRAPHS)) this._drawGraph(key);
  }

  /** A tile with an icon, a name and named parts for the values. */
  _tile(key, iconName, { cls = "", onClick, parts = [], graph = false } = {}) {
    const ui = (this._ui[key] = { side: el("span", "side") });
    const body = parts.map((p) => {
      if (p === "bar") {
        ui.fill = el("div", "fill");
        return el("div", "bar", ui.fill);
      }
      return (ui[p] = el("div", p));
    });
    if (graph && this._config.show_graphs) body.push((ui.graph = el("div", "graph")));
    const tile = el("button", `tile ${cls}`.trim(), el("div", "name", icon(iconName), el("span", "label", this._t[key]), ui.side), ...body);
    tile.type = "button";
    tile.addEventListener("click", onClick);
    return tile;
  }

  _make_cpu() { return this._tile("cpu", "cpu-64-bit", { cls: "big", parts: ["value", "bar"], graph: true, onClick: () => this._moreInfo("cpu") }); }
  _make_temperature() { return this._tile("temperature", "thermometer", { cls: "big", parts: ["value", "bar"], graph: true, onClick: () => this._moreInfo("temperature") }); }
  _make_memory() { return this._tile("memory", "memory", { cls: "big", parts: ["value", "bar", "note"], onClick: () => this._moreInfo("memory_percent") }); }
  _make_disk() { return this._tile("disk", "harddisk", { cls: "big", parts: ["value", "bar", "note"], onClick: () => this._moreInfo("disk_percent") }); }
  _make_fan() { return this._tile("fan", "fan", { parts: ["value"], onClick: () => this._moreInfo("fan") }); }
  _make_load() { return this._tile("load", "gauge", { parts: ["value"], onClick: () => this._moreInfo("load_1m", "load_5m", "load_15m") }); }
  _make_power() { return this._tile("power", "flash", { parts: ["value"], onClick: () => this._moreInfo("power") }); }
  _make_swap() { return this._tile("swap", "swap-horizontal", { parts: ["value"], onClick: () => this._moreInfo("swap_percent", "swap_used") }); }
  _make_network() { return this._tile("network", "lan", { cls: "full", parts: ["value"], onClick: () => this._moreInfo("network_in", "network_out", "ip") }); }
  _make_database() { return this._tile("database", "database", { parts: ["value"], graph: true, onClick: () => this._moreInfo("database") }); }
  _make_drive() { return this._tile("drive", "heart-pulse", { parts: ["value", "bar", "note"], onClick: () => this._moreInfo("drive_wear", "drive_written", "drive_temperature") }); }

  _make_backup() {
    const tile = this._tile("backup", "backup-restore", { parts: ["value"], onClick: () => this._navigate("/config/backup") });
    const button = this._config.show_backup_button && this._can("backup") ? this._action("backup", "cloud-upload", this._t.runBackup) : null;
    return el("div", "row full", tile, button);
  }

  _make_firmware() { return this._line("firmware", "chip", () => this._moreInfo("firmware")); }
  _make_core() { return this._line("core", "home-assistant", () => this._moreInfo("core")); }
  _make_os() { return this._line("os", "server", () => this._moreInfo("os")); }
  _make_addons() { return this._line("addons", "puzzle", () => this._navigate("/config/updates")); }
  _make_restart() { return this._action("restart", "restart", this._t.restart); }
  _make_reboot() { return this._action("reboot", "power-cycle", this._t.reboot); }

  /** One-line tile of an update. */
  _line(key, iconName, onClick) {
    return this._tile(key, iconName, { cls: "line", onClick });
  }

  _action(key, iconName, label) {
    const ui = (this._ui[`${key}_button`] = { iconName, icon: icon(iconName), label: el("span", "", label) });
    ui.button = el("button", `action ${key}`, ui.icon, ui.label);
    ui.button.type = "button";
    ui.button.addEventListener("click", () => this._ask(key));
    return ui.button;
  }

  /* --------------------------------------------------------------- actions */

  _moreInfo(...keys) {
    const entityId = keys.map((k) => this._ids[k]).find(Boolean);
    if (entityId) this.dispatchEvent(new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId } }));
  }

  _navigate(path) {
    history.pushState(null, "", path);
    window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
  }

  /** Opens what the status badge is about. */
  _openCause() {
    if (this._cause === "backup") this._navigate("/config/backup");
    else if (this._cause) this._moreInfo(this._cause);
  }

  /** No action may interrupt a running backup, and a second backup cannot start either. */
  _ask(action) {
    if (this._backupRunning) return;
    const [question, yes] = this._t.ask[action];
    this._pending = action;
    this._question.textContent = question;
    this._yes.textContent = yes;
    this._yes.classList.toggle("danger", action === "reboot");
    this._dialog.showModal();
  }

  async _run() {
    const action = this._pending;
    this._pending = null;
    this._dialog.close();
    if (!action || this._backupRunning) return; // a backup may have started while the question was open
    try {
      await this._hass.callService(...ACTIONS[action], {});
    } catch (e) {
      console.warn(`${CARD_TAG}: ${ACTIONS[action].join(".")} failed`, e); // Home Assistant shows the error itself
    }
  }

  /* --------------------------------------------------------------- content */

  _update() {
    for (const key of this._tiles) this[`_show_${key}`]?.(this._ui[key]);
    this._showHead();
    this._showButtons();
  }

  _set(node, text, lvl) {
    node.textContent = text;
    node.classList.remove(...LEVELS);
    if (lvl != null) node.classList.add(LEVELS[lvl]);
  }

  /** Adds a small text behind the value of a tile. */
  _extra(ui, text, title, lvl) {
    const node = el("span", `small ${lvl ? LEVELS[lvl] : ""}`.trim(), text);
    node.title = title;
    ui.value.append(node);
  }

  /** Loaded graph data, unless the entity was changed since. */
  _loaded(key) {
    const data = this._data[key];
    return data?.id === this._ids[key] ? data : null;
  }

  _bar(ui, percent, lvl) {
    ui.fill.style.width = `${Math.min(100, Math.max(0, percent ?? 0))}%`;
    ui.fill.className = `fill ${LEVELS[lvl]}`;
  }

  _percentTile(ui, key, name) {
    const v = num(this._state(key));
    this._set(ui.value, v == null ? "–" : `${this._fmt(v)} %`);
    this._bar(ui, v, this._level(name));
  }

  /** Level of a monitored value, compared with its limits. */
  _level(name) {
    const c = this._config;
    const temp = (key) => celsius(num(this._state(key)), unitOf(this._state(key)));
    switch (name) {
      case "cpu": return level(num(this._state("cpu")), c.cpu_warn, c.cpu_crit);
      case "temperature": return level(temp("temperature"), c.temperature_warn, c.temperature_crit);
      case "memory": return level(num(this._state("memory_percent")), c.memory_warn, c.memory_crit);
      case "disk": return level(num(this._state("disk_percent")), c.disk_warn, c.disk_crit);
      case "swap": return level(num(this._state("swap_percent")), c.swap_warn, c.swap_crit);
      case "wear": return level(num(this._state("drive_wear")), c.drive_wear_warn, c.drive_wear_crit);
      case "driveTemp": return level(temp("drive_temperature"), c.drive_temperature_warn, c.drive_temperature_crit);
      case "power": return this._state("power")?.state === "on" ? 2 : 0;
    }
    return 0;
  }

  _show_cpu(ui) { this._percentTile(ui, "cpu", "cpu"); }

  _show_temperature(ui) {
    const st = this._state("temperature");
    const v = num(st);
    this._set(ui.value, v == null ? "–" : `${this._fmt(v)} ${unitOf(st, "°C")}`);
    this._bar(ui, v == null ? 0 : (celsius(v, unitOf(st)) / 85) * 100, this._level("temperature")); // the bar ends at 85 °C, the limit of a Pi
    const peak = this._loaded("temperature")?.peak;
    if (v == null || peak == null) return;
    const c = this._config;
    const max = Math.max(peak, v);
    this._extra(ui, `max ${this._fmt(max)}°`, this._t.peakTitle, level(celsius(max, unitOf(st)), c.temperature_warn, c.temperature_crit));
  }

  _show_memory(ui) {
    this._percentTile(ui, "memory_percent", "memory");
    ui.note.textContent = this._t.usage(this._size("memory_used"), this._size("memory_free"));
  }

  _show_disk(ui) {
    this._percentTile(ui, "disk_percent", "disk");
    ui.note.textContent = this._t.usage(this._size("disk_used"), this._size("disk_free"));
  }

  _show_fan(ui) {
    const st = this._state("fan");
    const v = num(st);
    this._set(ui.value, v == null ? "–" : v === 0 ? this._t.off : `${this._fmt(v)} ${unitOf(st, "rpm")}`);
  }

  _show_load(ui) {
    const cores = this._config.cores;
    ui.value.replaceChildren(...["load_1m", "load_5m", "load_15m"].filter((k) => this._ids[k]).map((k) => {
      const v = num(this._state(k));
      const lvl = level(v, cores * 0.7, cores);
      return el("span", lvl ? LEVELS[lvl] : "", v == null ? "–" : this._fmt(v, 1));
    }));
  }

  _show_power(ui) {
    const s = this._state("power")?.state;
    if (s === "on") this._set(ui.value, this._t.tooLow, 2);
    else if (s === "off") this._set(ui.value, this._t.ok, 0);
    else this._set(ui.value, "–");
  }

  _show_swap(ui) {
    const v = num(this._state("swap_percent"));
    const used = this._size("swap_used");
    const lvl = this._level("swap");
    ui.value.replaceChildren(
      ...(this._ids.swap_percent ? [el("span", lvl ? LEVELS[lvl] : "", v == null ? "–" : `${this._fmt(v)} %`)] : []),
      ...(used ? [el("span", "small", used)] : []),
    );
  }

  _rate(key) {
    const st = this._state(key);
    if (!st || st.state === "unavailable") return "–";
    let v = num(st) ?? 0; // System Monitor reports "unknown" when nothing was transferred
    let unit = unitOf(st, "MB/s");
    if (unit === "MB/s" && v < 1) {
      v *= 1000;
      unit = "kB/s";
    }
    return `${this._fmt(v, unit === "kB/s" ? 0 : 1)} ${unit}`;
  }

  _show_network(ui) {
    const ip = this._state("ip")?.state;
    ui.side.textContent = ip && ip !== "unknown" && ip !== "unavailable" ? ip : "";
    ui.value.replaceChildren(
      ...(this._ids.network_in ? [el("span", "", `↓ ${this._rate("network_in")}`)] : []),
      ...(this._ids.network_out ? [el("span", "", `↑ ${this._rate("network_out")}`)] : []),
    );
  }

  _show_database(ui) {
    const size = this._size("database");
    this._set(ui.value, size || "–");
    const data = this._loaded("database");
    const first = data?.values.findIndex((v) => v != null) ?? -1;
    if (!size || first < 0 || first * data.width > DAY) return; // needs almost the full 7 days
    const change = data.values.at(-1) - data.values[first];
    const [v, unit] = fitSize(Math.abs(change), unitOf(this._state("database")));
    const text = this._fmt(v, v >= 10 || unit === "B" ? 0 : 1);
    this._extra(ui, `${/[1-9]/.test(text) ? (change < 0 ? "−" : "+") : "±"}${text} ${unit}`, this._t.growthTitle);
  }

  _show_drive(ui) {
    const t = this._t;
    const wear = num(this._state("drive_wear"));
    const tempState = this._state("drive_temperature");
    const temp = num(tempState);
    const written = this._size("drive_written");
    const lvl = this._level("driveTemp");
    const heat = temp == null ? null : el("span", lvl ? LEVELS[lvl] : "", `${this._fmt(temp)} ${unitOf(tempState, "°C")}`);
    ui.fill.parentNode.hidden = wear == null;
    if (wear != null) {
      this._set(ui.value, t.worn(this._fmt(wear)));
      this._bar(ui, wear, this._level("wear"));
      ui.note.replaceChildren(...[heat, heat && written ? ", " : null, written ? t.written(written) : null].filter(Boolean));
    } else if (written) {
      this._set(ui.value, t.written(written));
      ui.note.replaceChildren(heat ?? t.noWear);
    } else {
      ui.value.replaceChildren(heat ?? "–");
      ui.note.replaceChildren(t.noWear);
    }
  }

  get _backup() {
    return backupStatus(time(this._state("backup_last")), time(this._state("backup_attempt")), time(this._state("backup_next")), this._state("backup_state")?.state);
  }

  _show_backup(ui) {
    const t = this._t;
    const b = this._backup;
    const last = time(this._state("backup_last"));
    const next = time(this._state("backup_next"));
    const min = last == null ? 0 : Math.max(0, Math.floor((Date.now() - last) / 60e3));
    const age = last == null ? t.never : t.ago(min, Math.floor(min / 60), Math.floor(min / 1440));
    ui.side.textContent = next == null ? t.noNext : t.next(this._date(next, this._lang === "en"));
    if (b.running) this._set(ui.value, t.running);
    else if (b.unknown) this._set(ui.value, "–");
    else this._set(ui.value, b.failed ? t.failed(age) : age, b.level);
  }

  _showUpdate(ui, key, version) {
    const st = this._state(key);
    if (st?.state === "on") this._set(ui.side, (version && st.attributes.latest_version) || this._t.update, 1);
    else if (st?.state === "off") this._set(ui.side, this._t.current, 0);
    else this._set(ui.side, "–");
  }

  _show_firmware(ui) { this._showUpdate(ui, "firmware", false); } // its version is too long for the tile
  _show_core(ui) { this._showUpdate(ui, "core", true); }
  _show_os(ui) { this._showUpdate(ui, "os", true); }

  _show_addons(ui) {
    const n = this._addons.filter((id) => this._hass.states[id]?.state === "on").length;
    this._set(ui.side, n ? this._t.fresh(n) : this._t.current, n ? 1 : 0);
  }

  _showHead() {
    const t = this._t;
    const boot = time(this._state("boot"));
    if (boot != null) {
      const min = Math.max(0, Math.floor((Date.now() - boot) / 60e3));
      this._uptime.textContent = t.up(Math.floor(min / 1440), Math.floor(min / 60) % 24, min % 60);
      this._since.textContent = t.since(this._date(boot));
    } else this._uptime.textContent = this._since.textContent = "";

    // the most severe problem; the first one wins a tie
    const backup = this._config.show_backup && this._ids.backup_last ? this._backup : { level: 0 };
    const sources = { power: "power", temperature: "temperature", cpu: "cpu", memory: "memory_percent", disk: "disk_percent", wear: "drive_wear", driveTemp: "drive_temperature" };
    const checks = Object.entries(sources).map(([k, entity]) => [this._level(k), t.status[k], entity]);
    checks.push([backup.level, backup.failed ? ["", t.status.backupFailed] : t.status.backup, "backup"]);
    const [worst, names, source] = checks.reduce((a, b) => (b[0] > a[0] ? b : a));
    const main = ["cpu", "temperature", "memory_percent", "disk_percent"].filter((k) => this._ids[k]);
    const noData = !worst && (!main.length || main.some((k) => num(this._state(k)) == null));
    this._status.textContent = noData ? t.noData : worst ? names[worst - 1] : t.healthy;
    this._dot.className = `dot ${noData ? "" : LEVELS[worst]}`;
    this._cause = worst ? source : noData ? main.find((k) => num(this._state(k)) == null) : null;
    this._badge.disabled = !this._cause;
  }

  _showButtons() {
    const t = this._t;
    const running = this._backupRunning;
    for (const key of Object.keys(ACTIONS)) {
      const ui = this._ui[`${key}_button`];
      if (!ui) continue;
      ui.button.classList.toggle("locked", running);
      ui.button.setAttribute("aria-disabled", String(running));
      ui.button.title = running ? t.locked : "";
      ui.icon.setAttribute("icon", `mdi:${!running ? ui.iconName : key === "backup" ? "progress-clock" : "lock"}`);
      if (key === "backup") ui.label.textContent = running ? t.busy : t.runBackup;
    }
  }

  /* ---------------------------------------------------------------- graphs */

  async _fetch() {
    if (!this._hass?.callWS || !this._config?.show_graphs) return;
    const keys = Object.keys(GRAPHS).filter((k) => this._ui?.[k]?.graph);
    await Promise.all(keys.map(async (key) => {
      const id = this._ids[key];
      try {
        const data = await this._load(id, GRAPHS[key]);
        this._data[key] = { id, ...data };
      } catch (e) {
        console.warn(`${CARD_TAG}: no history for ${id}`, e);
        return;
      }
      this._drawGraph(key);
      if (this._ui?.[key]?.graph) this[`_show_${key}`](this._ui[key]);
    }));
  }

  /** Mean values from the statistics; sensors without a state_class use their history. */
  async _load(id, { hours, points, period }) {
    const end = Date.now();
    const start = end - hours * 3600e3;
    const width = (end - start) / points;
    const sums = Array.from({ length: points }, () => [0, 0]);
    const put = (t, v) => {
      const b = sums[Math.min(points - 1, Math.max(0, Math.floor((t - start) / width)))];
      b[0] += v;
      b[1]++;
    };
    const stats = await this._hass.callWS({ type: "recorder/statistics_during_period", start_time: new Date(start).toISOString(), statistic_ids: [id], period, types: ["mean", "max"] }).catch(() => null);
    const rows = (stats?.[id] ?? []).filter((r) => r.mean != null);
    let peak = null;
    if (rows.length) for (const r of rows) {
      put(new Date(r.start).getTime(), r.mean);
      peak = Math.max(peak ?? -Infinity, r.max ?? r.mean);
    } else {
      const res = await this._hass.callWS({ type: "history/history_during_period", start_time: new Date(start).toISOString(), end_time: new Date(end).toISOString(), entity_ids: [id], minimal_response: true, no_attributes: true, significant_changes_only: false });
      for (const r of res?.[id] ?? []) {
        const v = parseFloat(r.s);
        if (!isFinite(v)) continue;
        put((r.lu ?? r.lc) * 1000, v);
        peak = Math.max(peak ?? -Infinity, v);
      }
    }
    let carry = null; // a value is valid until the next one
    const values = sums.map(([sum, n]) => (n ? (carry = sum / n) : carry));
    return { start, width, values, peak };
  }

  _drawGraph(key) {
    const ui = this._ui?.[key];
    const data = this._data[key];
    if (!ui?.graph) return;
    const pts = this._loaded(key) ? data.values.map((v, i) => [i, v]).filter(([, v]) => v != null) : [];
    if (pts.length < 2) {
      ui.graph.replaceChildren();
      return;
    }
    const W = 300;
    const H = 48;
    const values = pts.map(([, v]) => v);
    let min = key === "cpu" ? 0 : Math.min(...values);
    let max = Math.max(...values);
    const least = key === "cpu" ? 10 : key === "temperature" ? 4 : max * 0.02 || 1; // keeps noise from looking like a drama
    if (max - min < least) {
      if (key !== "cpu") min -= (least - (max - min)) / 2;
      max = min + least;
    }
    const x = (i) => (i / (data.values.length - 1)) * W;
    const y = (v) => 3 + (1 - (v - min) / (max - min)) * (H - 6);
    const line = pts.map(([i, v], n) => `${n ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join("");

    // the line changes its colour at the limits
    let stroke = "var(--graph)";
    let gradient = "";
    if (key !== "database") {
      const c = this._config;
      const f = key === "temperature" && unitOf(this._state(key)) === "°F" ? (v) => v * 1.8 + 32 : (v) => v;
      const at = (v) => Math.min(1, Math.max(0, y(f(v)) / H)).toFixed(3);
      const [warn, crit] = [at(c[`${key}_warn`]), at(c[`${key}_crit`])];
      gradient = `<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="${H}">${[[0, "crit"], [crit, "crit"], [crit, "warn"], [warn, "warn"], [warn, "good"], [1, "good"]].map(([o, k]) => `<stop offset="${o}" style="stop-color:var(--${k})"/>`).join("")}</linearGradient></defs>`;
      stroke = `url(#g-${key})`;
      gradient = gradient.replace('id="g"', `id="g-${key}"`);
    }
    ui.graph.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">${gradient}<path d="${line}L${x(pts.at(-1)[0]).toFixed(1)} ${H}L${x(pts[0][0]).toFixed(1)} ${H}Z" fill="${stroke}" opacity=".15"/><path d="${line}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg><i></i>`;

    const marker = ui.graph.querySelector("i");
    const unit = unitOf(this._state(key));
    ui.graph.onpointermove = (ev) => {
      const box = ui.graph.getBoundingClientRect();
      const i = Math.round(((ev.clientX - box.left) / box.width) * (data.values.length - 1));
      const v = data.values[i];
      if (v == null) return;
      marker.style.left = `${(i / (data.values.length - 1)) * 100}%`;
      const [size, u] = key === "database" ? fitSize(v, unit) : [v, unit];
      const when = new Date(data.start + (i + 0.5) * data.width).toLocaleString(this._lang === "de" ? "de-DE" : "en-GB", { ...(key === "database" ? { weekday: "short" } : {}), hour: "2-digit", minute: "2-digit" });
      ui.side.textContent = `${when}: ${this._fmt(size, key === "cpu" || size >= 100 ? 0 : 1)} ${u}`;
      ui.graph.classList.add("hover");
    };
    ui.graph.onpointerleave = () => {
      ui.side.textContent = "";
      ui.graph.classList.remove("hover");
    };
  }
}

const STYLES = `
  :host { --good: var(--success-color, #43a047); --warn: var(--warning-color, #ffa600); --crit: var(--error-color, #db4437); --graph: var(--pi-system-graph-color, #4a9fe0); --tile: var(--pi-system-tile-color, rgba(127, 127, 127, .1)); display: block; }
  ha-card { display: block; padding: 14px 12px; container-type: inline-size; color: var(--primary-text-color); }
  button { all: unset; box-sizing: border-box; cursor: pointer; -webkit-tap-highlight-color: transparent; }
  button:focus-visible { outline: 2px solid var(--graph); outline-offset: 2px; }
  ha-icon { flex: none; --mdc-icon-size: 16px; width: 16px; height: 16px; }
  .good { color: var(--good); } .warn { color: var(--warn); } .crit { color: var(--crit); }

  .head { display: flex; align-items: center; gap: 14px; margin-bottom: 12px; }
  .picture { flex: none; width: clamp(76px, 24%, 132px); }
  .picture svg, .picture img { display: block; width: 100%; }
  .text { flex: 1; min-width: 0; border-radius: 6px; }
  .title { font-size: 18px; font-weight: 500; line-height: 1.3; overflow-wrap: anywhere; }
  .sub { font-size: 13px; line-height: 1.5; color: var(--secondary-text-color); }
  .badge { display: flex; flex: none; align-items: center; gap: 6px; padding: 5px 10px; border-radius: 8px; background: rgba(127, 127, 127, .15); font-size: 13px; font-weight: 500; }
  .badge:disabled { cursor: default; }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
  .dot:not(.good, .warn, .crit) { color: #888; }

  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .full { grid-column: 1 / -1; }
  .tile { min-width: 0; padding: 12px 10px; border-radius: 10px; background: var(--tile); }
  .name { display: flex; align-items: center; gap: 6px; font-size: 12px; line-height: 1.5; color: var(--secondary-text-color); }
  .label { white-space: nowrap; }
  .side { margin-left: auto; overflow: hidden; text-align: right; text-overflow: ellipsis; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .value { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: 10px; font-size: 15px; font-weight: 500; line-height: 1.6; font-variant-numeric: tabular-nums; }
  .full .value { column-gap: 20px; }
  .small { font-size: 12px; font-weight: 400; }
  .small:not(.warn, .crit) { color: var(--secondary-text-color); }
  .big .name { font-size: 13px; }
  .big .value { font-size: 24px; line-height: 1.5; }
  .bar { height: 6px; margin-top: 4px; overflow: hidden; border-radius: 3px; background: rgba(127, 127, 127, .25); }
  .bar[hidden] { display: none; }
  .big .bar { margin-top: 0; }
  .fill { height: 100%; background: currentColor; transition: width .5s; }
  .note { margin-top: 8px; font-size: 12px; line-height: 1.4; color: var(--secondary-text-color); }

  .graph { position: relative; height: 48px; margin-top: 8px; touch-action: pan-y; }
  .graph svg { display: block; width: 100%; height: 100%; }
  .graph i { position: absolute; top: 0; bottom: 0; display: none; width: 1px; background: var(--secondary-text-color); }
  .graph.hover i { display: block; }
  .tile:has(.graph.hover) .label { display: none; } /* makes room for the time and value */

  .line { padding: 9px 10px; border: 1px solid rgba(127, 127, 127, .25); background: none; }
  .line .side { font-weight: 500; }

  .row { display: flex; gap: 8px; }
  .row .tile { flex: 2; }
  .row .action { flex: 1; }
  .action { display: flex; align-items: center; justify-content: center; gap: 6px; min-width: 0; padding: 10px 6px; border-radius: 10px; background: rgba(74, 159, 224, .18); font-size: 13px; font-weight: 500; line-height: 1.3; }
  .action ha-icon { --mdc-icon-size: 18px; width: 18px; height: 18px; }
  .action.reboot { background: rgba(219, 68, 55, .2); }
  .action.locked { cursor: default; background: var(--tile); color: var(--secondary-text-color); }

  .more { display: flex; align-items: center; justify-content: center; gap: 4px; width: 100%; margin-top: 8px; padding: 8px; border-radius: 10px; font-size: 13px; color: var(--secondary-text-color); }
  .more:hover { background: var(--tile); }

  .empty { padding: 8px 0 16px; font-size: 14px; line-height: 1.5; color: var(--secondary-text-color); }

  dialog { box-sizing: border-box; width: min(340px, calc(100vw - 32px)); padding: 20px; border: none; border-radius: 16px; background: var(--ha-card-background, var(--card-background-color, #fff)); color: var(--primary-text-color); }
  dialog::backdrop { background: rgba(0, 0, 0, .5); }
  dialog p { margin: 0 0 20px; font-size: 15px; line-height: 1.5; }
  .answers { display: flex; justify-content: flex-end; gap: 8px; }
  .answers button { padding: 9px 16px; border-radius: 8px; font-size: 14px; font-weight: 500; }
  .no { background: rgba(127, 127, 127, .15); }
  .yes { background: #1f6fb2; color: #fff; }
  .yes.danger { background: #b3362b; }

  @container (max-width: 330px) { .title { font-size: 16px; } .head { gap: 10px; } .badge { padding: 5px 8px; font-size: 12px; } }
  @media (prefers-reduced-motion: reduce) { .fill { transition: none; } }
`;

/* ---------------------------------------------------------------- editor */

const LIMITS = ["temperature_warn", "temperature_crit", "cpu_warn", "cpu_crit", "memory_warn", "memory_crit", "disk_warn", "disk_crit", "swap_warn", "swap_crit", "drive_wear_warn", "drive_wear_crit", "drive_temperature_warn", "drive_temperature_crit"];
const ENTITY_GROUPS = {
  system: ["cpu", "temperature", "memory_percent", "memory_used", "memory_free", "disk_percent", "disk_used", "disk_free", "swap_percent", "swap_used", "load_1m", "load_5m", "load_15m", "fan", "power", "boot"],
  storage: ["network_in", "network_out", "ip", "database", "drive_wear", "drive_temperature", "drive_written"],
  service: ["backup_last", "backup_attempt", "backup_next", "backup_state", "firmware", "core", "os"],
};

function editorSchema(t) {
  const section = (title, iconName, schema, grid) => ({ type: "expandable", name: "", title, icon: `mdi:${iconName}`, flatten: true, schema: grid ? [{ type: "grid", name: "", flatten: true, column_min_width: "160px", schema }] : schema });
  const entity = (key) => ({ name: `${key}_entity`, selector: { entity: { filter: { domain: DOMAIN[key] ?? "sensor" } } } });
  const select = (name, options) => ({ name, selector: { select: { mode: "dropdown", options: options.map(([value, label]) => ({ value, label })) } } });
  const number = (name, unit, max) => ({ name, selector: { number: { min: 1, max, step: 1, mode: "box", unit_of_measurement: unit } } });
  return [
    section(t.sections.general, "card-text-outline", [
      { name: "title", selector: { text: {} } },
      { name: "compact", selector: { boolean: {} } },
      select("model", [["auto", t.auto], ...Object.entries(MODELS).map(([k, m]) => [k, m.name])]),
      { name: "image", selector: { text: {} } },
      select("language", [["auto", t.auto], ["en", "English"], ["de", "Deutsch"]]),
    ]),
    section(t.sections.items, "eye", Object.keys(DEFAULTS).filter((k) => k.startsWith("show_")).map((name) => ({ name, selector: { boolean: {} } })), true),
    section(t.sections.limits, "speedometer", [...LIMITS.map((name) => number(name, name.includes("temperature") ? "°C" : "%", name.includes("temperature") ? 120 : 100)), number("cores", "", 64)], true),
    section(t.sections.system, "raspberry-pi", ENTITY_GROUPS.system.map(entity)),
    section(t.sections.storage, "lan", ENTITY_GROUPS.storage.map(entity)),
    section(t.sections.service, "update", ENTITY_GROUPS.service.map(entity)),
  ];
}

/** HA loads its form elements lazily; opening a built-in editor pulls them in. */
async function loadFormElements() {
  if (customElements.get("ha-form") && customElements.get("ha-entity-picker")) return;
  try {
    const helpers = await window.loadCardHelpers?.();
    const card = await helpers?.createCardElement({ type: "entities", entities: [] });
    await card?.constructor?.getConfigElement?.();
  } catch (e) {
    console.warn(`${CARD_TAG}: could not preload the form elements`, e);
  }
}

class PiSystemCardEditor extends HTMLElement {
  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  setConfig(config) {
    this._config = config;
    this._render();
  }

  async connectedCallback() {
    await loadFormElements();
    this._ready = true;
    this._render();
  }

  _render() {
    if (!this._ready || !this._config || !this._hass) return;
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.addEventListener("value-changed", (ev) => this._changed(ev));
      const version = el("div", "", `${CARD_TAG} v${CARD_VERSION}`);
      version.style.cssText = "margin-top: 12px; font-size: 11px; text-align: right; color: var(--secondary-text-color)";
      this.append(this._form, version);
    }
    const data = { ...DEFAULTS, ...this._config };
    const lang = langOf(this._hass, data.language);
    if (this._registry !== this._hass.entities || !this._found) {
      this._registry = this._hass.entities;
      this._found = resolveEntities(this._hass, DEFAULTS); // what the card uses for an empty field
    }
    if (lang !== this._lang) {
      this._lang = lang;
      const t = TEXT[lang];
      this._form.computeLabel = (s) => t.labels[s.name] ?? s.title ?? s.name;
      this._form.computeHelper = (s) => {
        if (s.name === "title") return t.titleHelp;
        if (!s.name?.endsWith("_entity") || this._config[s.name]) return undefined;
        const id = this._found[s.name.slice(0, -"_entity".length)];
        return id ? t.foundAs(id) : t.notFound;
      };
      this._form.schema = editorSchema(t);
    }
    this._form.hass = this._hass;
    this._form.data = Object.fromEntries(Object.entries(data).filter(([, v]) => v !== "" && v != null));
  }

  _changed(ev) {
    ev.stopPropagation();
    const next = { ...this._config };
    for (const [key, fallback] of Object.entries(DEFAULTS)) {
      const value = ev.detail.value[key] ?? "";
      if (value === "" || value === fallback) delete next[key]; // back to the default
      else next[key] = value;
    }
    this._config = next;
    this._render();
    this.dispatchEvent(new CustomEvent("config-changed", { bubbles: true, composed: true, detail: { config: next } }));
  }
}

if (!customElements.get(EDITOR_TAG)) customElements.define(EDITOR_TAG, PiSystemCardEditor);
if (!customElements.get(CARD_TAG)) customElements.define(CARD_TAG, PiSystemCard);

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === CARD_TAG)) {
  window.customCards.push({ type: CARD_TAG, name: "Pi System Card", description: "System monitor for a Raspberry Pi with graphs, drive health, backups and updates", preview: true, documentationURL: "https://github.com/stefan6682/ha-pi-system-card" });
}
console.info(`${CARD_TAG} ${CARD_VERSION}`);
