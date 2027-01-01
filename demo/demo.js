// Minimal stand-ins for Home Assistant and simulated data (demo only)
customElements.define("ha-card", class extends HTMLElement {
  connectedCallback() { this.style.cssText = "background:var(--card-background-color);border:1px solid var(--divider-color);border-radius:12px"; }
});
const icons = {};
customElements.define("ha-icon", class extends HTMLElement {
  static observedAttributes = ["icon"];
  async attributeChangedCallback(_, __, name) {
    const file = name.replace("mdi:", "");
    icons[file] ??= fetch(`https://cdn.jsdelivr.net/npm/@mdi/svg@7.4.47/svg/${file}.svg`).then((r) => (r.ok ? r.text() : Promise.reject(new Error(`no icon ${file}`))));
    this.innerHTML = await icons[file];
    Object.assign(this.firstElementChild.style, { width: "100%", height: "100%", fill: "currentColor", display: "block" });
  }
});
// Simplified ha-form: the real one in Home Assistant has entity pickers and nicer controls
customElements.define("ha-form", class extends HTMLElement {
  set schema(v) { this._schema = v; this._draw(); }
  set data(v) { this._data = v; this._draw(); }
  _draw() {
    if (!this._schema || !this._data) return;
    const open = [...this.querySelectorAll("details")].map((d) => d.open);
    const field = (s) => {
      if (s.schema) {
        const box = document.createElement(s.type === "expandable" ? "details" : "div");
        box.className = s.type;
        if (s.type === "expandable") box.append(Object.assign(document.createElement("summary"), { textContent: s.title }));
        box.append(...s.schema.map(field));
        return box;
      }
      const label = document.createElement("label");
      label.append(Object.assign(document.createElement("span"), { textContent: this.computeLabel(s) }));
      const sel = s.selector;
      const input = document.createElement(sel.select ? "select" : "input");
      if (sel.select) input.append(...sel.select.options.map((o) => new Option(o.label, o.value)));
      else input.type = sel.boolean ? "checkbox" : sel.number ? "number" : "text";
      if (sel.boolean) input.checked = this._data[s.name]; else input.value = this._data[s.name] ?? "";
      input.name = s.name;
      input.placeholder = this.computeHelper(s) ?? "";
      input.onchange = () => {
        const v = sel.boolean ? input.checked : input.value === "" ? undefined : sel.number ? Number(input.value) : input.value;
        this.dispatchEvent(new CustomEvent("value-changed", { detail: { value: { ...this._data, [s.name]: v } } }));
      };
      label.append(input);
      return label;
    };
    this.replaceChildren(...this._schema.map(field));
    this.querySelectorAll("details").forEach((d, i) => (d.open = open[i] ?? i < 2));
  }
});

const ago = (days) => new Date(Date.now() - days * 864e5).toISOString();
const wave = (i, n, base, amp) => base + amp * (Math.sin((i / n) * 6.3 - 1.6) * .6 + Math.sin(i * .17) * .16 + Math.sin(i * .41) * .12);

/** A hass object with simulated sensors. Scenarios: ok, problem, backup, minimal, empty */
export function simulate({ lang = "en", dark = true, scenario = "ok", admin = true } = {}) {
  const bad = scenario === "problem";
  const st = (state, unit, more) => ({ state: String(state), attributes: { ...(unit ? { unit_of_measurement: unit } : {}), ...more } });
  const states = scenario === "empty" ? {} : {
    "sensor.processor_use": st(bad ? 74 : 18, "%"),
    "sensor.processor_temperature": st(bad ? 78.2 : 52.3, "°C"),
    "sensor.memory_use_percent": st(42, "%"), "sensor.memory_use": st(3380, "MiB"), "sensor.memory_free": st(4712, "MiB"),
    "sensor.disk_use_percent": st(31.1, "%"), "sensor.disk_use": st(72.4, "GiB"), "sensor.disk_free": st(160.2, "GiB"),
    "sensor.disk_use_percent_media": st(99, "%"),
    "sensor.last_boot": st(ago(12.3)),
  };
  if (!["empty", "minimal"].includes(scenario)) Object.assign(states, {
    "sensor.pi5_fan_speed": st(bad ? 7480 : 2950, "rpm"),
    "sensor.load_1m": st(bad ? 4.2 : .72), "sensor.load_5m": st(bad ? 3.1 : .64), "sensor.load_15m": st(.58),
    "binary_sensor.rpi_power_status": st(bad ? "on" : "off"),
    "sensor.swap_use_percent": st(12, "%"), "sensor.swap_use": st(245.3, "MiB"),
    "sensor.system_monitor_network_throughput_in_docker0": st(9, "MB/s"),
    "sensor.system_monitor_network_throughput_in_eth0": st(2.34, "MB/s"),
    "sensor.netzwerk_raus": st(.081, "MB/s"),
    "sensor.system_monitor_ipv4_address_eth0": st("192.168.1.20"),
    "sensor.home_assistant_v2_db_size": st(742.5, "MiB"),
    "sensor.home_assistant_host_disk_lifetime": st(3, "%"), "sensor.drive_temperature": st(bad ? 68 : 41, "°C"), "sensor.drive_data_written": st(12650, "GiB"),
    "sensor.backup_last_successful_automatic_backup": st(ago(bad ? 2.4 : .4)), "sensor.backup_last_attempted_automatic_backup": st(ago(bad ? .4 : .401)),
    "sensor.backup_next_scheduled_automatic_backup": st(ago(-.6)), "sensor.backup_backup_manager_state": st(scenario === "backup" ? "create_backup" : "idle"),
    "update.raspberry_pi_5_firmware": st("off"), "update.home_assistant_core_update": st(bad ? "on" : "off", "", { latest_version: "2027.1.1" }),
    "update.home_assistant_operating_system_update": st("on", "", { latest_version: "19.0" }), "update.home_assistant_supervisor_update": st("on"),
    "update.mosquitto_broker_update": st(bad ? "on" : "off"), "update.some_hacs_card_update": st("on"),
  });
  const hassio = { platform: "hassio" };
  const hass = {
    language: lang, themes: { darkMode: dark }, states, user: { is_admin: admin },
    entities: { "update.home_assistant_supervisor_update": hassio, "update.home_assistant_core_update": hassio, "update.mosquitto_broker_update": hassio, "update.some_hacs_card_update": { platform: "hacs" }, "sensor.netzwerk_raus": { platform: "systemmonitor", translation_key: "throughput_network_out" } },
    services: { backup: { create_automatic: {} }, homeassistant: { restart: {} }, hassio: { host_reboot: {} } },
    calls: [],
    callService: async (...call) => { hass.calls.push(call); console.info("callService", ...call); },
    callWS: async ({ type, statistic_ids, entity_ids, start_time }) => {
      const id = (statistic_ids ?? entity_ids)[0];
      const start = Date.parse(start_time);
      const series = (n, step, f) => Array.from({ length: n }, (_, i) => [start + i * step, f(i, n)]);
      if (type.startsWith("recorder")) {
        if (id.includes("processor_use")) return { [id]: series(288, 3e5, (i, n) => Math.max(3, wave(i, n, bad ? 48 : 17, bad ? 34 : 12))).map(([s, mean]) => ({ start: s, mean })) };
        if (id.includes("processor_temp")) return { [id]: series(288, 3e5, (i, n) => wave(i, n, bad ? 66 : 50, bad ? 15 : 7)).map(([s, mean]) => ({ start: s, mean, max: mean + 1.5 })) };
        return {}; // the database sensor has no state_class: history is used
      }
      return { [id]: series(56, 3 * 3600e3, (i) => 640 + i * 1.9 - (i % 8 === 7 ? 9 : 0)).map(([t, v]) => ({ s: v.toFixed(1), lu: t / 1000 })) };
    },
  };
  return hass;
}
