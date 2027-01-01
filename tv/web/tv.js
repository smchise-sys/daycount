(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const channels = window.CHANNELS;
  const inApp = new URLSearchParams(location.search).has("app"); // 안드로이드 앱: 소리 자동재생 허용
  const TUNE_DELAY = 250;      // 채널을 연달아 넘길 때는 멈춘 채널만 재생
  const DIGIT_WAIT = 1500;
  const RETRIES = 3;
  const YT = "https://www.youtube.com";

  let cur = 0, prev = 0, stop = () => {}, tuneTimer, osdTimer, digitTimer, digits = "", cursor = 0;
  let soundOn = inApp;

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장 불가 환경 */ } },
  };

  function osd(no, name, hold) {
    $("osdNo").textContent = no;
    $("osdName").textContent = name;
    $("osd").classList.add("on");
    clearTimeout(osdTimer);
    if (!hold) osdTimer = setTimeout(() => $("osd").classList.remove("on"), 3000);
  }

  function notice(text) {
    $("notice").textContent = text || "";
    $("notice").hidden = !text;
    if (text) $("sound").hidden = true;
  }

  // 앱 안에서는 네이티브 쪽(Net.java)이 대신 받아 옵니다. 방송사 서버 대부분이 CORS를
  // 허용하지 않아 웹 페이지가 직접 읽을 수 없기 때문입니다.
  const viaApp = (url) => `/net?u=${encodeURIComponent(url)}`;
  class AppLoader extends Hls.DefaultConfig.loader {
    load(context, config, callbacks) {
      const real = context.url;
      const done = callbacks.onSuccess;
      context.url = new URL(viaApp(real), location.href).href;
      super.load(context, config, { ...callbacks, onSuccess: (res, stats, ctx, xhr) => {
        // 재생목록 안의 상대 주소는 원래 서버(넘겨졌다면 마지막 주소) 기준입니다
        res.url = (xhr && xhr.getResponseHeader("X-Final-Url")) || real;
        ctx.url = real;
        done(res, stats, ctx, xhr);
      } });
    }
  }

  function tune(i) {
    i = (i + channels.length) % channels.length;
    if (i !== cur) prev = cur;
    cur = i;
    const ch = channels[i];
    store.set("tv.last", ch.name); // 번호는 편성표가 바뀌면 달라집니다
    $("railNo").textContent = "CH " + ch.no;
    osd(ch.no, ch.name);
    stop();
    stop = () => {};
    $("player").replaceChildren();
    $("sound").hidden = true;
    notice("");
    clearTimeout(tuneTimer);
    tuneTimer = setTimeout(() => { stop = (ch.type === "hls" ? playHls : playYoutube)(ch); }, TUNE_DELAY);
  }

  function showSoundButton(unmute) {
    $("sound").hidden = false;
    $("sound").onclick = () => { soundOn = true; unmute(); $("sound").hidden = true; };
  }

  // 방송사가 공개한 HLS. 끊기면 몇 번 다시 붙고, 그래도 안 되면 알려 줍니다.
  function playHls(ch) {
    const video = document.createElement("video");
    video.playsInline = true;
    $("player").append(video);
    let hls, timer, tries = 0, dead = false;

    const start = async () => {
      video.muted = !soundOn;
      try { await video.play(); } catch (e) {
        if (dead || e.name !== "NotAllowedError") return;
        video.muted = true;
        await video.play().catch(() => {});
      }
      if (!dead && video.muted) showSoundButton(() => { video.muted = false; });
    };
    const fail = () => {
      if (dead) return;
      if (tries++ < RETRIES) { clearTimeout(timer); timer = setTimeout(load, 1000 * tries); }
      else notice(`${ch.name}\n지금은 방송을 받을 수 없습니다.`);
    };
    const load = () => {
      if (hls) hls.destroy();
      hls = null;
      if (window.Hls && Hls.isSupported()) {
        hls = new Hls(inApp ? { loader: AppLoader } : {});
        hls.on(Hls.Events.MANIFEST_PARSED, start);
        hls.on(Hls.Events.ERROR, (_, d) => { if (d.fatal) fail(); });
        hls.loadSource(ch.src);
        hls.attachMedia(video);
      } else {
        video.src = ch.src;
        start();
      }
    };
    video.addEventListener("playing", () => { tries = 0; notice(""); });
    video.addEventListener("error", () => { if (!hls) fail(); });
    load();
    return () => { dead = true; clearTimeout(timer); if (hls) hls.destroy(); video.removeAttribute("src"); video.load(); };
  }

  // 공식 유튜브 라이브를 유튜브 플레이어로 재생합니다. 안 되면 다음 방법으로 넘어갑니다:
  // 정해 둔 영상 → 그 계정에서 지금 하는 라이브(앱) → 채널 ID로 여는 라이브
  function playYoutube(ch) {
    const ways = [];
    if (ch.src) ways.push(async () => ch.src + "?");
    if (inApp && ch.at) ways.push(async () => {
      const r = await fetch(viaApp(`${YT}/${ch.at}/live`));
      const m = r.ok && /"currentVideoEndpoint":.{0,400}?"videoId":"([\w-]{11})"/.exec(await r.text());
      return m && m[1] !== ch.src ? m[1] + "?" : null;
    });
    if (ch.channel) ways.push(async () => `live_stream?channel=${ch.channel}&`);

    let dead = false, frame = null;
    const send = (msg) => frame && frame.contentWindow && frame.contentWindow.postMessage(JSON.stringify(msg), YT);
    const next = async () => {
      if (frame) frame.remove();
      frame = null;
      const way = ways.shift();
      if (!way) return notice(`${ch.name}\n지금은 라이브 방송이 없거나 재생할 수 없습니다.`);
      const path = await way().catch(() => null);
      if (dead) return;
      if (!path) return next();
      const q = new URLSearchParams({ autoplay: 1, mute: soundOn ? 0 : 1, playsinline: 1, enablejsapi: 1, origin: location.origin });
      frame = document.createElement("iframe");
      frame.src = `${YT}/embed/${path}${q}`;
      frame.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
      frame.title = ch.name;
      frame.addEventListener("load", () => {
        send({ event: "listening", id: 1, channel: "widget" });
        if (!soundOn) showSoundButton(() => {
          send({ event: "command", func: "unMute", args: [] });
          send({ event: "command", func: "playVideo", args: [] });
        });
      });
      $("player").append(frame);
    };
    const onMessage = (e) => {
      if (e.origin !== YT || !frame || e.source !== frame.contentWindow) return;
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.event === "onError") next();
    };
    addEventListener("message", onMessage);
    next();
    return () => { dead = true; removeEventListener("message", onMessage); };
  }

  function drawGuide() {
    $("list").replaceChildren(...channels.flatMap((ch, i) => {
      const li = document.createElement("li"), b = document.createElement("button"), no = document.createElement("b");
      b.type = "button";
      no.textContent = ch.no;
      b.append(no, ch.name);
      b.classList.toggle("sel", i === cursor);
      b.onclick = () => { toggleGuide(false); tune(i); };
      li.append(b);
      if (!ch.group || (i && channels[i - 1].group === ch.group)) return [li];
      const head = document.createElement("li");
      head.className = "group";
      head.textContent = ch.group;
      return [head, li];
    }));
    $("list").querySelector(".sel").scrollIntoView({ block: "center" });
  }
  // 다음(1) 또는 이전(-1) 분야의 첫 채널
  function otherGroup(from, step) {
    const starts = channels.map((_, i) => i).filter((i) => !i || channels[i].group !== channels[i - 1].group);
    const here = starts.filter((i) => i <= from).length - 1;
    return starts[(here + step + starts.length) % starts.length];
  }
  function toggleGuide(open = $("guide").hidden) {
    $("guide").hidden = !open;
    if (open) { cursor = cur; drawGuide(); }
  }

  function digit(d) {
    digits = (digits + d).slice(-3);
    osd(digits, "", true);
    clearTimeout(digitTimer);
    digitTimer = setTimeout(goDigits, DIGIT_WAIT);
  }
  function goDigits() {
    clearTimeout(digitTimer);
    const no = Number(digits), i = channels.findIndex((c) => c.no === no);
    digits = "";
    if (i < 0) osd(no, "없는 채널"); else tune(i);
  }

  // 모든 조작이 모이는 곳. 안드로이드 앱의 리모컨 키도 window.tvKey로 들어옵니다.
  // 처리했으면 true (뒤로가기가 false면 앱을 닫습니다).
  function act(a) {
    const open = !$("guide").hidden;
    if (/^\d$/.test(a)) digit(a);
    else if (a === "up" || a === "down") {
      if (open) { // 목록에서는 눈에 보이는 위아래로 움직입니다
        cursor = (cursor + (a === "up" ? -1 : 1) + channels.length) % channels.length;
        drawGuide();
      } else tune(cur + (a === "up" ? 1 : -1));
    } else if (a === "chup" || a === "chdown") { toggleGuide(false); tune(cur + (a === "chup" ? 1 : -1)); }
    else if (a === "left" || a === "right") {
      const to = otherGroup(open ? cursor : cur, a === "left" ? -1 : 1);
      if (open) { cursor = to; drawGuide(); } else tune(to);
    } else if (a === "ok") {
      if (digits) goDigits();
      else if (open) { toggleGuide(false); tune(cursor); }
      else toggleGuide(true);
    } else if (a === "list") toggleGuide();
    else if (a === "back") tune(prev);
    else if (a === "close") { if (!open) return false; toggleGuide(false); }
    else if (a === "full") { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }
    else return false;
    return true;
  }
  window.tvKey = act;

  const KEYS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", PageUp: "chup", PageDown: "chdown", ChannelUp: "chup", ChannelDown: "chdown",
    Enter: "ok", g: "list", Backspace: "back", Escape: "close", f: "full" };
  addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Enter" && e.target.closest("button")) return; // 초점이 간 버튼은 그대로 눌리게
    if (act(KEYS[e.key] || e.key)) e.preventDefault();
  });
  // 유튜브 화면을 누르면 키 입력이 그쪽으로 넘어가므로 잠시 뒤 되찾습니다.
  addEventListener("blur", () => setTimeout(() => {
    if (document.activeElement && document.activeElement.tagName === "IFRAME") { document.activeElement.blur(); window.focus(); }
  }, 300));

  $("rail").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const a = b.dataset.act;
    act(a === "up" ? "chup" : a === "down" ? "chdown" : a);
    b.blur();
  });

  // 위아래로 밀어 채널 전환
  let y0 = null;
  $("tv").addEventListener("touchstart", (e) => { y0 = $("guide").contains(e.target) ? null : e.touches[0].clientY; }, { passive: true });
  $("tv").addEventListener("touchend", (e) => {
    if (y0 === null) return;
    const dy = e.changedTouches[0].clientY - y0;
    if (Math.abs(dy) > 60) act(dy < 0 ? "chup" : "chdown");
  }, { passive: true });

  if (new URLSearchParams(location.search).has("remote")) document.documentElement.classList.add("remote");
  const last = channels.findIndex((c) => c.name === store.get("tv.last"));
  cur = prev = Math.max(0, last);
  tune(cur);
})();
