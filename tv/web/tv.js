(() => {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const inApp = new URLSearchParams(location.search).has("app"); // 안드로이드 앱: 소리 자동재생 허용
  const TUNE_DELAY = 250;      // 채널을 연달아 넘길 때는 멈춘 채널만 재생
  const HOLD_DELAY = 1000;     // 버튼을 누르고 있는 동안은 재생을 미룸 (떼면 바로 재생)
  const HOLD_EVERY = 120;      // 누르고 있을 때 한 칸씩 넘어가는 간격
  const DIGIT_WAIT = 1500;
  const RETRIES = 3;
  const BANNER_STAY = 4000;    // 채널 표시는 방송이 나오기 시작하고 이만큼 뒤에 사라짐
  const BANNER_MAX = 10000;    // 방송이 늦게 나와도 이만큼이면 사라짐
  const YT = "https://www.youtube.com";
  const SEEN_EVERY = 5000;     // 드라마를 보던 자리를 이만큼마다 저장
  const LIST_RECENT = 30;      // 이어 틀기 채널은 최근 영상 이만큼 가운데서 시작
  const LIST_ERRORS = 8;
  const LIST_REOPEN = 1500;    // ms

  const KEEP_DRAMA = 10 * 60000; // 랜덤 드라마 채널에서 나온 드라마는 채널을 떠난 뒤 이만큼 그대로

  // 느린 채널 거르기 (앱에서만)
  const WAIT_LIMIT = 15;       // 기다린 시간이 모두 합쳐 이만큼(초)이면 느린 채널로 보고 다음으로
  const IDLE_WEIGHT = 0.4;     // 유튜브의 "시작 전" 상태는 앞 광고일 수도 있어 천천히 셉니다
  const PLAYED_OK = 5;         // 이만큼(초) 이어서 나오면 정상
  const SMOOTH = 60;           // 이만큼(초) 안 끊기면 그동안 기다린 시간을 잊음
  const STRIKES = 2;           // 이만큼 걸리면 목록에서 제거
  const MAX_SKIPS = 5;         // 연달아 이만큼 안 나오면 채널이 아니라 인터넷 문제로 봄
  const OFFLINE_RETRY = 15000;

  let cur = 0, prev = 0, stop = () => {}, tuneTimer, osdTimer, digitTimer, digits = "", cursor = 0;
  let soundOn = inApp;

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장 불가 환경 */ } },
    json(k, empty) { try { return JSON.parse(this.get(k)) || empty; } catch { return empty; } },
  };

  let removed = store.json("tv.removed", []);   // 제거한 채널 이름
  let strikes = store.json("tv.strikes", {});   // 이름 → 느렸던 횟수
  let off = store.json("tv.off", []);           // 설정에서 꺼 둔 분야
  let captions = store.get("tv.captions") !== "off"; // 외국어 영상에 한글 자막을 켤지
  let setCaptions = () => {};                   // 지금 나오는 영상에 바로 적용

  // 랜덤 드라마: 드라마 하나만 계속 트는 채널들을 분류마다 채널 하나(pool이 있는 채널)로 합칩니다.
  let random = store.get("tv.random") !== "off";
  let picks = store.json("tv.picks", {});       // 분류 → [뽑힌 채널 이름, 마지막으로 본 시각]
  let tuned = null;                             // 지금 나오는 채널. 랜덤 채널이면 그 안에서 뽑힌 드라마
  const isDrama = (c) => c.drama || Array.isArray(c.list);
  const title = (c) => c.name.replace(/ \(\d+~\d+회\)$/, ""); // 길어서 둘로 나눈 드라마는 한 편으로 칩니다
  const mixes = new Map();
  for (const g of new Set(window.CHANNELS.map((c) => c.group))) {
    const all = window.CHANNELS.filter((c) => c.group === g), dramas = all.filter(isDrama), first = dramas[0];
    if (!g || dramas.length < 2) continue;
    // 드라마뿐인 분류는 목록에서 "랜덤 드라마"로 한데 모입니다
    mixes.set(g, { no: first.no, name: g.replace(/ 정주행$/, ""), group: all.length === dramas.length ? "랜덤 드라마" : g, category: g, first, pool: [] });
  }
  function shown() {
    const on = window.CHANNELS.filter((c) => !removed.includes(c.name) && !off.includes(c.group));
    for (const m of mixes.values()) m.pool = on.filter((c) => c.group === m.category && isDrama(c));
    if (!random) return on;
    return [...new Set(on.map((c) => (isDrama(c) && mixes.get(c.group)) || c))].sort((a, b) => a.no - b.no);
  }
  const titles = (mix) => [...new Set(mix.pool.map(title))];
  function setPick(mix, ch) {
    picks[mix.category] = [ch.name, Date.now()];
    store.set("tv.picks", JSON.stringify(picks));
    return ch;
  }
  // 아직 유지되는 드라마. 시간이 지났으면 없음
  function kept(mix) {
    const [name, at] = picks[mix.category] || [], age = Date.now() - at;
    return (age >= 0 && age < KEEP_DRAMA && mix.pool.find((c) => c.name === name)) || null;
  }
  // 새로 뽑기. 바로 전에 나온 드라마는 빼고, 둘로 나눈 드라마는 보던 쪽을 틉니다
  function draw(mix, last) {
    const all = titles(mix), others = all.filter((t) => !last || t !== title(last)), from = others.length ? others : all;
    const name = from[Math.floor(Math.random() * from.length)], parts = mix.pool.filter((c) => title(c) === name);
    const part = store.json("tv.part", {})[name];
    return setPick(mix, parts.find((c) => c.name === part) || parts[0]);
  }
  const real = (ch) => {
    if (!ch.pool) return ch;
    const last = picks[ch.category];
    return kept(ch) || draw(ch, last && { name: last[0] });
  };
  // 보고 있는 동안에는 마지막으로 본 시각을 계속 고칩니다
  function touch(ch) { const now = ch && ch.pool && kept(ch); if (now) setPick(ch, now); }
  const savePart = (ch) => { if (title(ch) !== ch.name) store.set("tv.part", JSON.stringify({ ...store.json("tv.part", {}), [title(ch)]: ch.name })); };
  // 드라마가 마지막 화까지 끝났을 때: 나눠 둔 뒤쪽이 있으면 이어서, 없으면 다른 드라마
  function finished(ch) {
    const mix = channels[cur];
    if (!mix.pool || !mix.pool.includes(ch)) return;
    const parts = mix.pool.filter((c) => title(c) === title(ch)), rest = parts[parts.indexOf(ch) + 1];
    savePart(rest || parts[0]);
    if (rest) setPick(mix, rest); else draw(mix, ch);
    tune(cur);
  }

  let channels = shown();
  if (!channels.length) { removed = []; off = []; channels = shown(); }
  // 이 채널의 순번. 꺼졌거나 제거된 채널이면 그다음에 나오는 채널
  function near(ch) {
    if (channels.includes(ch)) return channels.indexOf(ch);
    const all = window.CHANNELS, last = ch.pool && picks[ch.category];
    const at = all.indexOf(ch.pool ? (last && all.find((c) => c.name === last[0])) || ch.first : ch);
    for (let k = 0; k < all.length; k++) {
      const c = all[(at + k) % all.length];
      const i = channels.findIndex((x) => x === c || (x.pool && x.pool.includes(c)));
      if (i >= 0) return i;
    }
    return 0;
  }

  function osd(no, name, hold) {
    $("osdNo").textContent = no;
    $("osdName").textContent = name;
    $("osd").classList.add("on");
    clearTimeout(osdTimer);
    if (!hold) osdTimer = setTimeout(() => $("osd").classList.remove("on"), 3000);
  }

  // 채널을 바꿀 때 TV처럼 아래에 나오는 채널 표시
  let bannerTimer, bannerWaits = false;
  function hideBanner() { clearTimeout(bannerTimer); bannerWaits = false; $("banner").classList.remove("on"); }
  function showBanner(ch, stay) {
    $("bnNo").textContent = ch.no;
    $("bnName").textContent = ch.pool ? `${ch.name} · ${tuned.name}` : ch.name;
    $("bnGroup").textContent = ch.group || "";
    $("bnTime").textContent = new Date().toLocaleTimeString("ko-KR", { hour: "numeric", minute: "2-digit" });
    $("banner").classList.add("on");
    bannerWaits = !stay;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(hideBanner, stay || BANNER_MAX);
  }
  // 지금 나오는 프로그램 제목 (유튜브 채널만 알 수 있습니다)
  const programTitle = (text) => { $("bnTitle").textContent = text || ""; };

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

  let watch = null, pending = null, skips = 0, dir = 1;

  // 재생 상태: "play" 나오는 중, "wait" 기다리는 중, "idle" 시작 전
  const report = (state) => {
    if (watch) watch.state = state;
    if (state !== "play" || !bannerWaits) return;
    bannerWaits = false;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(hideBanner, BANNER_STAY);
  };

  function startWatch(ch) {
    if (!inApp) return;
    watch = { ch, state: "wait", waited: 0, smooth: 0 };
    watch.timer = setInterval(() => {
      const w = watch;
      if (document.hidden) return;
      if (w.state === "play") {
        w.smooth++;
        if (w.smooth === PLAYED_OK) {
          skips = 0;
          // 다른 채널은 잘 나오니, 앞 채널이 느렸던 것은 인터넷 탓이 아닙니다
          if (pending && pending !== ch) strike(pending);
          pending = null;
        }
        if (w.smooth >= SMOOTH) w.waited = 0;
      } else {
        w.smooth = 0;
        w.waited += w.state === "idle" ? IDLE_WEIGHT : 1;
        if (w.waited >= WAIT_LIMIT) giveUp(false);
      }
    }, 1000);
  }
  function stopWatch() { if (watch) clearInterval(watch.timer); watch = null; }

  // 지금 채널을 포기하고 다음으로. sure: 방송사나 유튜브가 직접 "없음"이라고 답한 경우
  function giveUp(sure) {
    if (!watch) return;
    const ch = watch.ch, back = channels[prev];
    stopWatch();
    if (++skips > MAX_SKIPS) {
      stop();
      stop = () => {};
      notice("방송을 받을 수 없습니다.\n인터넷 연결을 확인해 주세요.");
      clearTimeout(tuneTimer);
      tuneTimer = setTimeout(() => { skips = 0; tune(cur); }, OFFLINE_RETRY);
      return;
    }
    const mix = channels[cur];
    if (mix.pool && mix.pool.includes(ch) && titles(mix).length > 1) { // 랜덤 채널은 그 자리에서 다른 드라마로
      if (sure) strike(ch); else pending = ch;
      draw(mix, ch);
      return tune(cur);
    }
    const next = channels[(cur + dir + channels.length) % channels.length];
    if (sure) strike(ch); else pending = ch;
    tune(channels.indexOf(next));
    prev = Math.max(0, channels.indexOf(back)); // "이전 채널"은 직접 보던 채널로
  }

  function strike(ch) {
    strikes[ch.name] = (strikes[ch.name] || 0) + 1;
    const mix = channels.find((c) => c.pool && c.pool.includes(ch)), i = channels.indexOf(mix || ch);
    const whole = !mix || mix.pool.length === 1; // 채널째로 없어지는지, 랜덤 채널에서 한 편만 빠지는지
    if (strikes[ch.name] >= STRIKES && i >= 0 && (!whole || channels.length > 1)) {
      delete strikes[ch.name];
      removed.push(ch.name);
      store.set("tv.removed", JSON.stringify(removed));
      if (mix) mix.pool.splice(mix.pool.indexOf(ch), 1);
      if (whole) {
        channels.splice(i, 1);
        const shift = (n) => Math.min(n > i ? n - 1 : n, channels.length - 1);
        cur = shift(cur); prev = shift(prev); cursor = shift(cursor);
      }
      if (!$("guide").hidden) drawGuide();
    }
    store.set("tv.strikes", JSON.stringify(strikes));
  }

  // 켜고 끈 것을 반영합니다. 보던 채널이 꺼졌으면 다음 채널로 넘어갑니다.
  function refresh() {
    const now = tuned, before = channels[prev];
    channels = shown();
    cur = near(now);
    prev = near(before);
    const ch = channels[cur];
    if (ch.pool && ch.pool.includes(now)) setPick(ch, now); // 보던 드라마는 그대로 둡니다
    if (real(ch) !== now) { tune(cur); hideBanner(); }
    else $("railNo").textContent = "CH " + ch.no;
  }

  function restoreAll() {
    removed = []; strikes = {};
    store.set("tv.removed", "[]");
    store.set("tv.strikes", "{}");
    refresh();
    cursor = cur;
    drawGuide();
  }

  function tune(i) {
    i = (i + channels.length) % channels.length;
    if (i !== cur) { if (!starting) touch(channels[cur]); prev = cur; }
    cur = i;
    const ch = tuned = real(channels[i]);
    store.set("tv.last", ch.name); // 번호는 편성표가 바뀌면 달라집니다
    $("railNo").textContent = "CH " + channels[i].no;
    programTitle("");
    showBanner(channels[i]);
    stopWatch();
    stop();
    stop = () => {};
    setCaptions = () => {};
    $("player").replaceChildren();
    $("sound").hidden = true;
    notice("");
    clearTimeout(tuneTimer);
    const play = () => { starting = null; startWatch(ch); stop = (ch.type === "hls" ? playHls : playYoutube)(ch); };
    starting = { play, at: Date.now() + TUNE_DELAY };
    tuneTimer = setTimeout(play, holding ? HOLD_DELAY : TUNE_DELAY);
  }
  // 채널 버튼을 누르고 있는지, 재생을 기다리는 채널
  let holding = false, starting = null;
  function release() {
    holding = false;
    if (!starting) return;
    clearTimeout(tuneTimer);
    tuneTimer = setTimeout(starting.play, Math.max(0, starting.at - Date.now()));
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
    const fail = (status) => {
      if (dead) return;
      report("wait");
      if (tries++ < RETRIES) { clearTimeout(timer); timer = setTimeout(load, 1000 * tries); }
      else if (inApp) giveUp(status >= 400 && status !== 502); // 502는 앱이 서버에 닿지 못했다는 뜻
      else notice(`${ch.name}\n지금은 방송을 받을 수 없습니다.`);
    };
    const load = () => {
      if (hls) hls.destroy();
      hls = null;
      if (window.Hls && Hls.isSupported()) {
        hls = new Hls({
          // 가장 높은 화질로 시작하고, 인터넷이 못 따라갈 때만 낮춥니다
          startLevel: -1, testBandwidth: false, abrEwmaDefaultEstimate: 50e6, abrBandWidthUpFactor: 0.9,
          ...(inApp && { loader: AppLoader }),
        });
        hls.on(Hls.Events.MANIFEST_PARSED, start);
        hls.on(Hls.Events.ERROR, (_, d) => { if (d.fatal) fail(d.response && d.response.code); });
        hls.loadSource(ch.src);
        hls.attachMedia(video);
      } else {
        video.src = ch.src;
        start();
      }
    };
    video.addEventListener("playing", () => { tries = 0; notice(""); report("play"); });
    video.addEventListener("waiting", () => report("wait"));
    video.addEventListener("error", () => { if (!hls) fail(); });
    load();
    return () => { dead = true; clearTimeout(timer); if (hls) hls.destroy(); video.removeAttribute("src"); video.load(); };
  }

  // 화질은 유튜브가 플레이어 크기를 보고 고르며 밖에서 정하는 명령은 무시합니다. 그래서 화면에 꽉 채워 두기만 합니다.
  // 공식 유튜브 라이브를 유튜브 플레이어로 재생합니다. 안 되면 다음 방법으로 넘어갑니다:
  // 정해 둔 영상 → 그 계정에서 지금 하는 라이브(앱) → 채널 ID로 여는 라이브
  function playYoutube(ch) {
    const ways = [];
    let picked = false, broken = 0; // 이어 틀기(list)에서만 씁니다
    const ids = Array.isArray(ch.list) && ch.list; // 재생목록 대신 영상을 하나씩 적어 둔 채널
    if (ids) ways.push(async () => `${ids[0]}?playlist=${ids.join(",")}&loop=1&`); // playlist에 없는 영상은 다시 안 나오므로 첫 영상도 넣습니다
    else if (ch.list) ways.push(async () => `videoseries?list=${ch.list}&loop=1&`);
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
      if (!way && inApp) return giveUp(true);
      if (!way) return notice(`${ch.name}\n지금은 라이브 방송이 없거나 재생할 수 없습니다.`);
      const path = await way().catch(() => null);
      if (dead) return;
      if (!path) return next();
      const q = new URLSearchParams({ autoplay: 1, mute: soundOn ? 0 : 1, playsinline: 1, enablejsapi: 1, origin: location.origin, hl: "ko" });
      if (sub()) { q.set("cc_load_policy", 1); q.set("cc_lang_pref", "ko"); } // 한글 자막 켜기
      if (inApp) for (const [k, v] of Object.entries({ controls: 0, disablekb: 1, fs: 0, iv_load_policy: 3 })) q.set(k, v);
      report("wait");
      frame = document.createElement("iframe");
      frame.src = `${YT}/embed/${path}${q}`;
      frame.allow = "autoplay; encrypted-media; fullscreen; picture-in-picture";
      frame.title = ch.name;
      frame.addEventListener("load", () => {
        send({ event: "listening", id: 1, channel: "widget" });
        send({ event: "command", func: "addEventListener", args: ["onStateChange"] });
        if (!soundOn) showSoundButton(() => {
          send({ event: "command", func: "unMute", args: [] });
          send({ event: "command", func: "playVideo", args: [] });
        });
      });
      $("player").append(frame);
    };
    // 첫 영상이 막혀 있으면 (연령 제한 등) 목록 자체가 안 열리므로 다른 순번부터 다시 엽니다.
    // 그 순번도 막혀 있으면 플레이어가 오류도 없이 멈추므로, 열릴 때까지 다른 번호를 차례로 시도합니다.
    const starts = [1, 2, 3, 4, 5, 6, 7, 8, 9].sort(() => Math.random() - 0.5);
    let reopening = 0;
    const reopen = () => {
      clearTimeout(reopening);
      if (dead || picked) return;
      if (!starts.length) return next();
      const index = starts.pop();
      send({ event: "command", func: "loadPlaylist", args: ids ? [ids, index] : [{ list: ch.list, listType: "playlist", index }] });
      reopening = setTimeout(reopen, LIST_REOPEN);
    };
    // 목록에서 재생이 막힌 영상은 건너뜁니다
    let skipped = null;
    const skipVideo = () => {
      resumed = true;
      if (++broken > LIST_ERRORS) next(); else send({ event: "command", func: "nextVideo", args: [] });
    };
    // 본편을 차례로 트는 드라마(ids)는 보던 화의 보던 자리를 저장해 두고 거기서 이어 봅니다. 처음이면 1화부터.
    const seen = ids && store.json("tv.seen", {})[ch.name];
    const episode = ids && seen ? Math.max(0, ids.indexOf(seen[0])) : 0;
    const from = ids && seen && ids[episode] === seen[0] ? seen[1] : 0;
    let resumed = false, watching = null, savedAt = 0; // 이어 볼 화가 열리기 전에 잠깐 뜨는 1화는 저장하지 않습니다
    const remember = (id, time) => {
      if (!resumed && id === ids[episode]) { resumed = true; watching = id; savedAt = Date.now(); }
      if (!resumed) return;
      const moved = id && id !== watching && ids.includes(id);
      const over = moved && id === ids[0] && watching === ids[ids.length - 1];
      if (moved) watching = id;
      else if (typeof time !== "number" || !watching || Date.now() - savedAt < SEEN_EVERY) return;
      savedAt = Date.now();
      store.set("tv.seen", JSON.stringify({ ...store.json("tv.seen", {}), [ch.name]: [watching, moved ? 0 : Math.floor(time)] }));
      savePart(ch);
      if (over) setTimeout(() => { if (!dead) finished(ch); });
    };
    // 프로그램 제목. 목록에서 영상이 바뀌면 플레이어는 주소만 알려 주므로, 앱이 공개 영상 정보에서 제목을 받습니다.
    // 제목을 여러 언어로 올린 영상은 플레이어가 외국어 제목을 줄 때가 있어, 한글 제목을 찾으면 그것을 씁니다.
    const korean = (text) => /[가-힣]/.test(text);
    let showing = null, named = false, asking = 0;
    const onVideo = (id, title) => {
      if (title && (korean(title) || !inApp)) { showing = id; named = true; clearTimeout(asking); return programTitle(title); }
      if (!id) return;
      if (id === showing) {
        if (title && !named) { named = true; programTitle(title); }
        return;
      }
      showing = id;
      named = !!title;
      programTitle(title || "");
      clearTimeout(asking);
      if (inApp) asking = setTimeout(async () => {
        const info = `${YT}/oembed?format=json&url=${encodeURIComponent(`${YT}/watch?v=${id}`)}`;
        const text = await fetch(viaApp(info)).then((r) => r.ok && r.json()).then((j) => j && j.title).catch(() => null);
        if (!dead && showing === id && text && (!named || korean(text))) { named = true; programTitle(text); }
      }, 200);
    };
    // 유튜브가 알아서 켜는 (외국어일 때도 있는) 자막을 끕니다. 기능을 내리는 unloadModule은 다음 영상에서 다시 켜지지만,
    // 자막 선택을 비우면 다음 영상에서도 꺼져 있습니다. 느린 TV에서는 자막 기능이 한참 뒤에 켜지므로,
    // 미리 몇 번 보내 두고 켜졌다는 신호(apiInfoDelivery)가 올 때마다 또 끕니다.
    let hiding = [];
    const sub = () => ch.sub && captions;
    const noCaptions = () => !sub() && send({ event: "command", func: "setOption", args: ["captions", "track", {}] });
    const hideCaptions = () => {
      hiding.forEach(clearTimeout);
      hiding = [0, 500, 1500, 4000].map((ms) => setTimeout(noCaptions, ms));
    };
    // 한글 자막을 켭니다. 한글 자막이 없는 영상이면 다른 자막을 유튜브가 한글로 번역한 것을 씁니다.
    let tracks = [], fixes = 0; // 이 영상에 있는 자막들, 맞추려고 시도한 횟수
    const korCaptions = () => {
      const find = (code) => tracks.find((t) => t.languageCode === code);
      const from = find("ko") || ["zh-Hans", "zh-CN", "zh", "zh-Hant", "zh-TW", "en"].map(find).find(Boolean) || tracks[0];
      const track = !from || from.languageCode === "ko" ? { languageCode: "ko" }
        : { ...from, translationLanguage: { languageCode: "ko", languageName: "한국어" } };
      send({ event: "command", func: "setOption", args: ["captions", "track", track] });
    };
    // 보는 중에 설정에서 자막을 다시 켰을 때. 비워 둔 자막 기능은 다시 불러온 뒤에야 말을 듣습니다.
    const showCaptions = () => {
      hiding.forEach(clearTimeout);
      fixes = 0;
      send({ event: "command", func: "loadModule", args: ["captions"] });
      send({ event: "command", func: "setOption", args: ["captions", "reload", true] });
      hiding = [500, 1500, 3000].map((ms) => setTimeout(korCaptions, ms));
    };
    const onCaptions = (cc) => {
      if (cc.tracklist && cc.tracklist.length) tracks = cc.tracklist;
      const t = cc.track || {}, lang = (t.translationLanguage || t).languageCode;
      if (!sub()) { if (lang) noCaptions(); }
      else if (lang !== "ko" && tracks.length && fixes++ < 5) korCaptions();
    };
    const onMessage = (e) => {
      if (e.origin !== YT || !frame || e.source !== frame.contentWindow) return;
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.event === "onError") {
        if (!ch.list) return next();
        return picked ? skipVideo() : reopen();
      }
      // 연령 제한 영상은 onError 없이 멈추고 여기에만 표시됩니다
      const video = m.info && m.info.videoData;
      if (ch.list && picked && video && video.errorCode && video.video_id !== skipped) {
        skipped = video.video_id;
        return skipVideo();
      }
      const videos = ch.list && !picked && m.info && m.info.playlist;
      const id = m.info && ((video && video.video_id) || (/[?&]v=([\w-]{11})/.exec(m.info.videoUrl) || [])[1]);
      if (ids && videos && videos.length) {
        picked = true;
        hideCaptions(); // 1화를 그대로 틀면 상태가 안 바뀌어 아래에서 꺼지지 않습니다
        if (episode || from) {
          send({ event: "command", func: "loadPlaylist", args: [ids, episode, from] });
          send({ event: "command", func: "setLoop", args: [true] });
        } else onVideo(id, video && video.title);
      } else if (videos && videos.length) {
        picked = true; // 틀 때마다 최근 영상(재생목록이면 전체) 가운데 아무거나 하나부터
        const count = Math.min(ch.whole ? Infinity : LIST_RECENT, videos.length);
        const start = Math.floor(Math.random() * count);
        if (count > 1) send({ event: "command", func: "playVideoAt", args: [start] });
        if (!start && video) onVideo(video.video_id, video.title);
      } else if (m.info && (video || m.info.videoUrl) && (picked || !ch.list)) {
        onVideo(id, video && video.title);
      }
      if (ids && picked && m.info) remember(id, m.info.currentTime);
      const state = m.event === "onStateChange" ? m.info : m.info && m.info.playerState;
      if (m.event === "onStateChange" && !sub()) hideCaptions();
      if (m.event === "onStateChange" && m.info === -1) { tracks = []; fixes = 0; } // 다음 영상
      if (m.event === "apiInfoDelivery" && m.info && m.info.captions) onCaptions(m.info.captions);
      if (typeof state === "number") {
        if (state === 1) broken = 0;
        report(state === 1 ? "play" : state === 3 ? "wait" : "idle");
      }
    };
    addEventListener("message", onMessage);
    setCaptions = () => {
      if (!ch.sub) return;
      if (captions) showCaptions(); else hideCaptions();
    };
    next();
    return () => { dead = true; clearTimeout(reopening); clearTimeout(asking); hiding.forEach(clearTimeout); removeEventListener("message", onMessage); };
  }

  const SETTINGS = -1; // 목록에서 맨 위 "설정" 줄의 순번 (채널은 0부터)
  let settings = false, spot = 0; // 설정 화면이 열려 있는지, 거기서 고른 줄

  function row(text, selected, onclick, side) {
    const li = document.createElement("li"), b = document.createElement("button");
    b.type = "button";
    b.append(text);
    if (side) { const s = document.createElement("span"); s.textContent = side; b.append(s); }
    b.classList.toggle("sel", selected);
    b.onclick = onclick;
    li.append(b);
    return li;
  }
  const heading = (text) => { const li = document.createElement("li"); li.className = "group"; li.textContent = text; return li; };

  // 설정 화면의 줄들: 자막, 랜덤 드라마, 그리고 분야마다 하나
  const TOGGLES = 2;
  const groups = [...new Set(window.CHANNELS.map((c) => c.group))].filter(Boolean);
  function choose(i) {
    spot = i;
    if (!i) {
      captions = !captions;
      store.set("tv.captions", captions ? "on" : "off");
      setCaptions();
    } else if (i === 1) {
      random = !random;
      store.set("tv.random", random ? "on" : "off");
      refresh();
    } else {
      const g = groups[i - TOGGLES], before = off;
      off = off.includes(g) ? off.filter((x) => x !== g) : [...off, g];
      if (!shown().length) { off = before; osd("", "분야 하나는 켜 두어야 합니다"); }
      else { store.set("tv.off", JSON.stringify(off)); refresh(); }
    }
    drawGuide();
  }
  function drawSettings() {
    const line = (text, i, on) => {
      const li = row(text, spot === i, () => choose(i), on ? "켬" : "끔");
      li.classList.toggle("off", !on);
      return li;
    };
    $("list").replaceChildren(
      heading("유튜브 자막"), line("외국어 영상의 한글 자막", 0, captions),
      heading("드라마 (켜면 분류마다 채널 하나로 합침)"), line("랜덤 드라마 모드", 1, random),
      heading("분야 (끄면 채널을 돌릴 때 건너뜁니다)"),
      ...groups.map((g, i) => line(`${g} ${window.CHANNELS.filter((c) => c.group === g).length}개`, i + TOGGLES, !off.includes(g))));
  }
  function openSettings() {
    if ($("guide").hidden) toggleGuide(true);
    settings = true;
    spot = 0;
    drawGuide();
  }
  function closeSettings() { settings = false; cursor = SETTINGS; drawGuide(); }

  function drawGuide() {
    if (settings) drawSettings(); else drawChannels();
    const sel = $("list").querySelector(".sel");
    if (sel) sel.scrollIntoView({ block: "center" });
  }
  // 채널 목록에서 고른 줄만 옮깁니다. 수백 줄을 다시 그리면 느린 TV에서 키 입력이 밀립니다.
  let lines = new Map(); // 순번 → 줄
  function moveTo(i) {
    lines.get(cursor).classList.remove("sel");
    cursor = i;
    lines.get(cursor).classList.add("sel");
    lines.get(cursor).scrollIntoView({ block: "center" });
  }
  function drawChannels() {
    lines = new Map();
    $("list").replaceChildren(...channels.flatMap((ch, i) => {
      const li = document.createElement("li"), b = document.createElement("button"), no = document.createElement("b");
      b.type = "button";
      no.textContent = ch.no;
      b.append(no, ch.name);
      if (ch.pool) { const s = document.createElement("span"), now = kept(ch); s.textContent = now ? `지금 ${now.name}` : `${titles(ch).length}편 중 랜덤`; b.append(s); b.className = "mix"; }
      b.classList.toggle("sel", i === cursor);
      b.onclick = () => { toggleGuide(false); tune(i); };
      lines.set(i, b);
      li.append(b);
      if (!ch.group || (i && channels[i - 1].group === ch.group)) return [li];
      return [heading(ch.group), li];
    }));
    const top = row("설정", cursor === SETTINGS, openSettings, "분야 · 랜덤 · 자막");
    top.className = "top";
    $("list").prepend(top);
    lines.set(SETTINGS, top.firstChild);
    if (!removed.length) return;
    const back = row(`제거된 채널 ${removed.length}개 되살리기`, cursor === channels.length, restoreAll);
    $("list").append(back);
    lines.set(channels.length, back.firstChild);
  }
  // 다음(1) 또는 이전(-1) 분야의 첫 채널
  function otherGroup(from, step, inGuide) {
    const starts = channels.map((_, i) => i).filter((i) => !i || channels[i].group !== channels[i - 1].group);
    if (inGuide) starts.unshift(SETTINGS); // 목록에서는 설정 줄에도 섭니다
    const here = starts.filter((i) => i <= from).length - 1;
    return starts[(here + step + starts.length) % starts.length];
  }
  function toggleGuide(open = $("guide").hidden) {
    $("guide").hidden = !open;
    settings = false;
    document.documentElement.classList.toggle("menu", open);
    if (open) { cursor = cur; drawGuide(); }
    if (open) hideBanner();
    if (inApp && open) osd(channels[cur].no, channels[cur].name, true);
    else if (inApp && !digits) $("osd").classList.remove("on");
  }

  function digit(d) {
    digits = (digits + d).slice(-3);
    hideBanner();
    osd(digits, "", true);
    clearTimeout(digitTimer);
    digitTimer = setTimeout(goDigits, DIGIT_WAIT);
  }
  function goDigits() {
    clearTimeout(digitTimer);
    const no = Number(digits), i = channels.findIndex((c) => c.no === no);
    digits = "";
    // 랜덤 채널에 합쳐진 드라마의 번호를 누르면 그 채널에서 그 드라마를 틉니다
    const mix = i < 0 && channels.find((c) => c.pool && c.pool.some((d) => d.no === no));
    if (mix) setPick(mix, mix.pool.find((d) => d.no === no));
    else if (i < 0) return osd(no, window.CHANNELS.some((c) => c.no === no && off.includes(c.group)) ? "꺼 둔 분야" : "없는 채널");
    $("osd").classList.remove("on");
    tune(mix ? channels.indexOf(mix) : i);
  }

  // 모든 조작이 모이는 곳. 안드로이드 앱의 리모컨 키도 window.tvKey로 들어옵니다.
  // 처리했으면 true (뒤로가기가 false면 앱을 닫습니다).
  // held: 누르고 있을 수 있는 버튼. 떼면 tvKeyUp이 불립니다.
  function act(a, held = false) {
    holding = held;
    const open = !$("guide").hidden;
    skips = 0;
    if (/^(ch)?(up|down)$/.test(a) && !open) dir = a.endsWith("up") ? 1 : -1;
    if (a === "settings" || (a === "0" && open && !digits)) { if (settings) toggleGuide(false); else openSettings(); }
    else if (/^\d$/.test(a)) digit(a);
    else if (settings && /^(up|down)$/.test(a)) {
      spot = (spot + (a === "up" ? -1 : 1) + groups.length + TOGGLES) % (groups.length + TOGGLES);
      drawGuide();
    } else if (settings && !digits && /^(left|right|ok)$/.test(a)) choose(spot);
    else if (settings && /^(list|close)$/.test(a)) closeSettings();
    else if (a === "up" || a === "down") {
      if (open) { // 목록에서는 눈에 보이는 위아래로 움직입니다
        const last = channels.length - (removed.length ? 0 : 1); // 맨 위는 설정(-1), 맨 아래는 되살리기
        const to = cursor + (a === "up" ? -1 : 1);
        moveTo(to > last ? SETTINGS : to < SETTINGS ? last : to);
      } else tune(cur + (a === "up" ? 1 : -1));
    } else if (a === "chup" || a === "chdown") { toggleGuide(false); tune(cur + (a === "chup" ? 1 : -1)); }
    else if (a === "left" || a === "right") {
      const to = otherGroup(open ? cursor : cur, a === "left" ? -1 : 1, open);
      if (open) moveTo(to); else tune(to);
    } else if (a === "ok") {
      if (digits) goDigits();
      else if (open && cursor === SETTINGS) openSettings();
      else if (open && cursor === channels.length) restoreAll();
      else if (open) { toggleGuide(false); tune(cursor); }
      else if (inApp) showBanner(channels[cur], BANNER_STAY); // 지금 보는 채널 확인
      else toggleGuide(true);
    } else if (a === "list") toggleGuide();
    else if (a === "back") tune(prev);
    else if (a === "close") { if (!open) return false; toggleGuide(false); }
    else if (a === "full") { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); }
    else return false;
    return true;
  }
  window.tvKey = act;
  window.tvKeyUp = release;

  const KEYS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", PageUp: "chup", PageDown: "chdown", ChannelUp: "chup", ChannelDown: "chdown",
    Enter: "ok", g: "list", s: "settings", Backspace: "back", Escape: "close", f: "full" };
  let lastStep = 0;
  addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Enter" && e.target.closest("button")) return; // 초점이 간 버튼은 그대로 눌리게
    const a = KEYS[e.key] || e.key, moves = /^((ch)?(up|down)|left|right)$/.test(a);
    // 누르고 있을 때: 움직이는 키만 일정한 간격으로 받고, 밀려 있던 입력은 버립니다
    if (e.repeat && (!moves || e.timeStamp - lastStep < HOLD_EVERY || performance.now() - e.timeStamp > HOLD_EVERY)) { if (moves) e.preventDefault(); return; }
    lastStep = e.timeStamp;
    if (act(a, moves)) e.preventDefault();
  });
  addEventListener("keyup", release);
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

  // 홈 화면에 다녀오면 밀린 방송 대신 지금 방송을 새로 받습니다
  if (inApp) document.addEventListener("visibilitychange", () => { if (!document.hidden) tune(cur); });

  setInterval(() => { if (!document.hidden && !starting) touch(channels[cur]); }, 30000);

  document.documentElement.classList.toggle("app", inApp);
  if (new URLSearchParams(location.search).has("remote")) document.documentElement.classList.add("remote");
  const last = window.CHANNELS.find((c) => c.name === store.get("tv.last"));
  cur = prev = last ? near(last) : 0;
  tune(cur);
})();
