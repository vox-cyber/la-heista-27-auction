/* La Heista '27 Auction Game — cross-device live sync.
   Admin (phone) publishes the whole state; Stage and Scoreboard listen.
   Two free relays are used together so either one working is enough:
     1. HiveMQ public broker over secure WebSocket (MQTT, retained message)
     2. ntfy.sh (gzip+base64 state over SSE + POST)
   Pages also keep using localStorage for same-browser tabs and offline reloads. */
window.LHSync = (() => {
  "use strict";

  const LH = window.LH;
  const MQTT_URL = "wss://broker.hivemq.com:8884/mqtt";
  const MQTT_TOPIC = "laheista27-auction/v3/k7q2m9x4/state";
  const NTFY_BASE = "https://ntfy.sh/laheista27-auction-v3-k7q2m9x4";
  const NTFY_PREFIX = "LH27GZ:";
  const NTFY_MAX_CHARS = 4000;

  let role = "display";
  let started = false;
  let startedAt = 0;
  let everOnline = false;
  let currentStatus = "connecting";
  const statusListeners = [];

  /* ---------------- state helpers ---------------- */

  function revOf(s) { return Math.max(0, LH.num(s && s.syncRev, 0)); }

  function wireState(state) {
    const copy = LH.clone(state);
    delete copy.ledger;
    delete copy.audit;
    return copy;
  }

  function parseState(text) {
    let parsed;
    try { parsed = JSON.parse(text); } catch (e) { return null; }
    if (!parsed || typeof parsed !== "object" || parsed.version !== 3 || !parsed.phase || !Array.isArray(parsed.teams)) return null;
    try { return LH.normalize(parsed); } catch (e) { return null; }
  }

  function nextRev(currentState, floor) {
    const cur = Math.max(revOf(currentState), Math.floor(Number(floor) || 0));
    return Math.max(Date.now(), cur + 1);
  }

  /* Apply a remote copy only when it is newer than this device's copy. */
  let lastPushRev = -1;
  let lastPushAt = 0;
  function handleIncoming(incoming, via) {
    const local = LH.load();
    const ir = revOf(incoming);
    const lr = revOf(local);
    if (ir > lr) {
      LH.save(incoming);
      window.dispatchEvent(new CustomEvent("lh:state", { detail: { source: via, remote: true, syncRev: ir } }));
      return true;
    }
    /* An admin device holds edits a relay has not seen yet (for example after
       being offline). Re-send that newer copy, but coalesce repeats so a burst
       of old cached relay messages cannot flood the relays. */
    if (role === "admin" && lr > ir && lr > 0) {
      if (lastPushRev !== lr || Date.now() - lastPushAt > 4000) {
        lastPushRev = lr;
        lastPushAt = Date.now();
        publish(local);
      }
    }
    return false;
  }

  /* Local edit from a stage button: bump the revision, save locally, publish. */
  function commit(nextState) {
    const local = LH.load();
    const next = LH.clone(nextState);
    next.syncRev = nextRev(local, next.syncRev);
    const saved = LH.save(next);
    window.dispatchEvent(new CustomEvent("lh:state", { detail: { local: true, syncRev: saved.syncRev } }));
    publish(saved);
    return saved;
  }

  /* ---------------- status ---------------- */

  function setStatus(transport, value) {
    if (transport === "mqtt") mqtt.ui = value; else ntfy.ui = value;
    if (value === "online") everOnline = true;
    notify();
  }

  function currentAggregate() {
    if (mqtt.ui === "online" || ntfy.ui === "online") return "online";
    if (!everOnline && Date.now() - startedAt < 5500) return "connecting";
    return "offline";
  }

  function notify(force) {
    const next = currentAggregate();
    if (!force && next === currentStatus) return;
    currentStatus = next;
    const detail = { status: currentStatus, mqtt: mqtt.ui, ntfy: ntfy.ui };
    statusListeners.forEach((fn) => { try { fn(currentStatus, detail); } catch (e) {} });
    window.dispatchEvent(new CustomEvent("lh:sync-status", { detail }));
  }

  function status() { return currentAggregate(); }
  function onStatus(fn) { if (typeof fn === "function") { statusListeners.push(fn); fn(currentAggregate(), { status: currentStatus, mqtt: mqtt.ui, ntfy: ntfy.ui }); } }
  function debug() { return { role, status: currentAggregate(), mqtt: mqtt.ui, ntfy: ntfy.ui, ws: mqtt.ws ? mqtt.ws.readyState : -1 }; }

  /* ================= Relay 1: MQTT over WebSocket (retained) ================= */

  const mqtt = {
    ws: null, ui: "connecting", buffer: new Uint8Array(0),
    opened: false, attempt: 0, retryTimer: null, connectTimer: null,
    pingTimer: null, graceTimer: null
  };
  let pendingMqtt = null;
  let mqttFlushTimer = null;

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  function encLen(n) {
    const out = [];
    do { let b = n % 128; n = Math.floor(n / 128); if (n > 0) b |= 128; out.push(b); } while (n > 0);
    return out;
  }
  function encStr(s) {
    const b = encoder.encode(s);
    return [(b.length >> 8) & 255, b.length & 255, ...b];
  }
  function mqttPacket(first, body) { return Uint8Array.from([first, ...encLen(body.length), ...body]); }
  function connectPacket(clientId) {
    const body = [...encStr("MQTT"), 4, 0x02, 0, 30, ...encStr(clientId)];
    return mqttPacket(0x10, body);
  }
  function subscribePacket(topic, pid) {
    const body = [pid >> 8, pid & 255, ...encStr(topic), 0];
    return mqttPacket(0x82, body);
  }
  function publishPacket(topic, payload) {
    const body = [...encStr(topic), ...encoder.encode(payload)];
    return mqttPacket(0x31, body); // retained, QoS 0
  }
  function pingPacket() { return Uint8Array.from([0xC0, 0x00]); }
  function concatBytes(a, b) {
    const out = new Uint8Array(a.length + b.length);
    out.set(a, 0); out.set(b, a.length);
    return out;
  }

  function clearMqttTimers() {
    clearTimeout(mqtt.retryTimer); mqtt.retryTimer = null;
    clearTimeout(mqtt.connectTimer); mqtt.connectTimer = null;
    clearTimeout(mqtt.graceTimer); mqtt.graceTimer = null;
    clearInterval(mqtt.pingTimer); mqtt.pingTimer = null;
  }

  function closeMqttSocket() {
    const ws = mqtt.ws;
    mqtt.ws = null;
    clearMqttTimers();
    if (ws) { try { ws.onopen = ws.onmessage = ws.onerror = ws.onclose = null; ws.close(); } catch (e) {} }
  }

  function mqttSend(bytes) {
    const ws = mqtt.ws;
    if (!ws || ws.readyState !== 1) return false;
    try { ws.send(bytes); return true; } catch (e) { return false; }
  }

  function mqttConnect() {
    if (!("WebSocket" in window)) { setStatus("mqtt", "offline"); return; }
    closeMqttSocket();
    let ws;
    try { ws = new WebSocket(MQTT_URL, "mqtt"); } catch (e) { mqttFailed(); return; }
    ws.binaryType = "arraybuffer";
    mqtt.ws = ws;
    mqtt.opened = false;
    mqtt.buffer = new Uint8Array(0);

    mqtt.connectTimer = setTimeout(() => {
      if (mqtt.ws === ws && !mqtt.opened) { try { ws.close(); } catch (e) {} }
    }, 8000);

    ws.onopen = () => {
      if (mqtt.ws !== ws) return;
      const clientId = "lh27-" + role + "-" + Math.random().toString(36).slice(2, 10);
      try { ws.send(connectPacket(clientId)); } catch (e) { try { ws.close(); } catch (e2) {} }
    };
    ws.onmessage = (ev) => {
      if (mqtt.ws !== ws) return;
      const chunk = ev.data instanceof ArrayBuffer ? new Uint8Array(ev.data) : encoder.encode(String(ev.data));
      mqtt.buffer = concatBytes(mqtt.buffer, chunk);
      parseMqttBuffer();
    };
    ws.onerror = () => {};
    ws.onclose = () => {
      if (mqtt.ws !== ws) return;
      mqtt.ws = null;
      clearMqttTimers();
      mqttFailed();
    };
  }

  function mqttFailed() {
    mqtt.opened = false;
    setStatus("mqtt", "offline");
    const delay = Math.min(12000, 1200 * Math.pow(1.7, Math.min(mqtt.attempt, 6))) + Math.floor(Math.random() * 500);
    mqtt.attempt = Math.min(mqtt.attempt + 1, 8);
    clearTimeout(mqtt.retryTimer);
    mqtt.retryTimer = setTimeout(() => { mqttConnect(); }, delay);
  }

  function mqttReconnectNow() {
    closeMqttSocket();
    mqtt.attempt = 0;
    mqttConnect();
  }

  function parseMqttBuffer() {
    for (;;) {
      const buf = mqtt.buffer;
      if (buf.length < 2) return;
      const type = buf[0] >> 4;
      const flags = buf[0] & 15;
      let mult = 1, len = 0, i = 1, b;
      do {
        if (i >= buf.length) return;
        b = buf[i++];
        len += (b & 127) * mult;
        mult *= 128;
        if (i > 5 || len > 2 * 1024 * 1024) { closeMqttSocket(); mqttFailed(); return; }
      } while (b & 128);
      if (buf.length < i + len) return;
      const body = buf.subarray(i, i + len);
      mqtt.buffer = buf.slice(i + len);
      handleMqttPacket(type, flags, body);
    }
  }

  function handleMqttPacket(type, flags, body) {
    if (type === 2) { // CONNACK
      if (body.length < 2 || body[1] !== 0) { try { mqtt.ws && mqtt.ws.close(); } catch (e) {} return; }
      mqtt.opened = true;
      mqtt.attempt = 0;
      clearTimeout(mqtt.connectTimer);
      mqttSend(subscribePacket(MQTT_TOPIC, 1));
      setStatus("mqtt", "online");
      clearInterval(mqtt.pingTimer);
      mqtt.pingTimer = setInterval(() => { if (mqtt.ws && mqtt.ws.readyState === 1) mqttSend(pingPacket()); }, 25000);
      /* Never re-publish local state here: the broker's retained message is
         about to arrive, and if our copy is newer handleIncoming() will send it.
         Only flush a state that was edited while we were offline. */
      clearTimeout(mqtt.graceTimer);
      mqtt.graceTimer = null;
      flushMqtt();
      return;
    }
    if (type === 3) { // PUBLISH
      if (body.length < 2) return;
      const tl = (body[0] << 8) | body[1];
      let off = 2 + tl;
      if (body.length < off) return;
      const topic = decoder.decode(body.subarray(2, off));
      const qos = (flags >> 1) & 3;
      if (qos > 0) off += 2;
      if (topic !== MQTT_TOPIC || body.length < off) return;
      const text = decoder.decode(body.subarray(off));
      const incoming = parseState(text);
      if (incoming) handleIncoming(incoming, "mqtt");
    }
  }

  function flushMqtt() {
    if (!pendingMqtt) return;
    if (mqtt.ui !== "online" || !mqtt.ws || mqtt.ws.readyState !== 1) return;
    const payload = pendingMqtt;
    pendingMqtt = null;
    mqttSend(publishPacket(MQTT_TOPIC, JSON.stringify(payload)));
  }

  /* ================= Relay 2: ntfy.sh (gzip + base64, SSE) ================= */

  const ntfy = { ui: "connecting", es: null, retryTimer: null, attempt: 0 };
  let ntfyBusy = false;
  let ntfyPending = null;
  let ntfyTimer = null;
  let ntfyLastAt = 0;

  function canDecompress() {
    return typeof DecompressionStream !== "undefined" && typeof Response !== "undefined" && typeof Blob !== "undefined";
  }
  function canCompress() { return canDecompress() && typeof CompressionStream !== "undefined"; }

  async function gzipB64(text) {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("gzip"));
    const buf = await new Response(stream).arrayBuffer();
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }

  async function gunzipB64(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Response(stream).text();
  }

  function ntfyConnect() {
    if (!("EventSource" in window) || !canDecompress()) { setStatus("ntfy", "offline"); return; }
    ntfyClose();
    let es;
    try { es = new EventSource(NTFY_BASE + "/sse?since=all"); } catch (e) { ntfyFailed(); return; }
    ntfy.es = es;
    es.onopen = () => {
      if (ntfy.es !== es) return;
      ntfy.attempt = 0;
      setStatus("ntfy", "online");
      if (ntfyPending) flushNtfy();
    };
    es.addEventListener("message", (ev) => {
      if (ntfy.es !== es) return;
      handleNtfyEvent(ev.data);
    });
    es.onerror = () => {
      if (ntfy.es !== es) return;
      setStatus("ntfy", "offline");
      /* EventSource retries by itself while CONNECTING; rebuild only if CLOSED. */
      if (es.readyState === 2) {
        const delay = Math.min(12000, 1500 * Math.pow(1.7, Math.min(ntfy.attempt, 6))) + Math.floor(Math.random() * 500);
        ntfy.attempt = Math.min(ntfy.attempt + 1, 8);
        clearTimeout(ntfy.retryTimer);
        ntfy.retryTimer = setTimeout(() => { ntfyConnect(); }, delay);
      }
    };
  }

  function ntfyClose() {
    clearTimeout(ntfy.retryTimer); ntfy.retryTimer = null;
    const es = ntfy.es;
    ntfy.es = null;
    if (es) { try { es.onopen = es.onmessage = es.onerror = null; es.close(); } catch (e) {} }
  }

  function ntfyFailed() {
    setStatus("ntfy", "offline");
    const delay = Math.min(12000, 1500 * Math.pow(1.7, Math.min(ntfy.attempt, 6))) + Math.floor(Math.random() * 500);
    ntfy.attempt = Math.min(ntfy.attempt + 1, 8);
    clearTimeout(ntfy.retryTimer);
    ntfy.retryTimer = setTimeout(() => { ntfyConnect(); }, delay);
  }

  function ntfyReconnectNow() {
    ntfyClose();
    ntfy.attempt = 0;
    ntfyConnect();
  }

  let ntfySeen = new Set();
  async function handleNtfyEvent(data) {
    let d;
    try { d = JSON.parse(data); } catch (e) { return; }
    if (!d || d.event !== "message" || typeof d.message !== "string") return;
    if (d.id) {
      if (ntfySeen.has(d.id)) return;
      ntfySeen.add(d.id);
      if (ntfySeen.size > 300) ntfySeen = new Set([...ntfySeen].slice(-150));
    }
    if (d.message.indexOf(NTFY_PREFIX) !== 0) return;
    try {
      const text = await gunzipB64(d.message.slice(NTFY_PREFIX.length));
      const incoming = parseState(text);
      if (incoming) handleIncoming(incoming, "ntfy");
    } catch (e) {}
  }

  function scheduleNtfy(state) {
    if (!canCompress() || !("fetch" in window)) return;
    ntfyPending = wireState(state);
    flushNtfy();
  }

  let ntfyRetryAt = 0;
  function flushNtfy() {
    if (ntfyBusy || !ntfyPending || ntfyTimer) return;
    if (!ntfy.es || ntfy.ui === "offline") return; // wait for the stream to come back
    const now = Date.now();
    const wait = Math.max(0, 2200 - (now - ntfyLastAt), ntfyRetryAt - now);
    if (wait > 0) {
      ntfyTimer = setTimeout(() => { ntfyTimer = null; flushNtfy(); }, wait);
      return;
    }
    const next = ntfyPending;
    ntfyPending = null;
    ntfyBusy = true;
    ntfyLastAt = now;
    let retry = false;
    gzipB64(JSON.stringify(next))
      .then((b64) => {
        const body = NTFY_PREFIX + b64;
        if (body.length > NTFY_MAX_CHARS) return null; // keep it inline; MQTT already carries it
        return fetch(NTFY_BASE, { method: "POST", body, headers: { "Content-Type": "text/plain" }, cache: "no-store" })
          .then((res) => { if (!res.ok) retry = true; });
      })
      .catch(() => { retry = true; })
      .then(() => {
        ntfyBusy = false;
        /* A failed post (rate limit, brief network drop) is queued again unless
           an even newer edit is already waiting to be sent. */
        if (retry) {
          if (!ntfyPending) ntfyPending = next;
          ntfyRetryAt = Date.now() + 4500;
        }
        if (ntfyPending) {
          if (retry) {
            clearTimeout(ntfyTimer);
            ntfyTimer = setTimeout(() => { ntfyTimer = null; flushNtfy(); }, 4500);
          } else {
            flushNtfy();
          }
        }
      });
  }

  /* ================= public publish + init ================= */

  function publish(state) {
    if (!state) return;
    pendingMqtt = wireState(state);
    clearTimeout(mqttFlushTimer);
    mqttFlushTimer = setTimeout(() => { mqttFlushTimer = null; flushMqtt(); }, 90);
    scheduleNtfy(state);
  }

  function kick() {
    /* Reconnect dead relays and send anything queued from offline edits.
       Deliberately do NOT re-publish stored state here: an old tab must never
       overwrite newer state on the relays. Newer local edits are re-sent by
       handleIncoming() only after comparing revisions. */
    if (mqtt.ui !== "online" || !mqtt.ws || mqtt.ws.readyState !== 1) mqttReconnectNow();
    if (ntfy.ui !== "online" || !ntfy.es) ntfyReconnectNow();
    if (mqtt.ui === "online") flushMqtt();
  }

  function init(initRole) {
    role = initRole === "admin" ? "admin" : "display";
    if (started) return moduleApi;
    started = true;
    startedAt = Date.now();
    mqttConnect();
    ntfyConnect();
    setTimeout(() => notify(), 5600);
    window.addEventListener("online", kick);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") kick();
    });
    return moduleApi;
  }

  const moduleApi = {
    init, publish, commit, nextRev, revOf, wireState,
    status, onStatus, debug, handleIncoming,
    topics: { mqtt: MQTT_TOPIC, ntfy: NTFY_BASE }
  };
  return moduleApi;
})();
