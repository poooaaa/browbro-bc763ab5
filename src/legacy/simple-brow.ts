// @ts-nocheck
/* eslint-disable */
// Original simple brow client script, kept as-is. Only spinnerM3() was changed
// to draw the Material 3 Expressive loading indicator.
import { M3Animator, getMorphedShape, drawIndicator, setupCanvas } from "@alerix/m3-loading-indicator";
import { aiAnswer } from "./ai-answer";

let started = false;

export function startSimpleBrow() {
  if (started) return;
  started = true;
  "use strict";

  var SVG = "http://www.w3.org/2000/svg";
  var WARNA = "#3b3b3b";          // warna semua kontainer
  var DEFAULT_LOGO = "https://i.ibb.co.com/BKcrVVYG/Gemini-Generated-Image-d60f713272b28a9c.jpg";
  var DEFAULT_ZOOM = 125;
  var KEY_SIMPAN = "cyber_api_key";
  var LOGO_URL_SIMPAN = "custom_logo_url";
  var LOGO_ZOOM_SIMPAN = "custom_logo_zoom";
  var BACKSOUND_URL_SIMPAN = "custom_backsound_url";
  var BACKSOUND_VOL_SIMPAN = "custom_backsound_vol";
  var jejak = [""], posisi = 0;   // "" = beranda
  var mode = "web";               // "web" atau "image"
  var hasilWeb = [], hasilKata = null;
  var sedangCari = false, pesanError = "";
  var galeri = [], galeriKata = null;
  var ogSelesai = 0, ogTotal = 0;
  var searchAbort = null, ogAbort = null, cariUrut = 0, refreshTimer = 0;
  var tutupMenu = null, tutupSaran = null;
  var cacheSaran = Object.create(null);
  var cacheOg = Object.create(null);
  var cacheHasil = Object.create(null);
  var faviconGayaCache = Object.create(null);
  var gambarGayaCache = Object.create(null);
  var audioEl = null;

  // Status kunci #setting (token hanya disimpan di memori, bukan localStorage)
  var settingToken = "";
  var settingUnlocked = false;
  var settingConfigured = true;
  var settingStatusLoading = false;
  var settingStatusError = "";
  var settingReqUrut = 0;

  // Referensi header tetap agar tidak kedip saat mencari atau ganti tab
  var headerAktif = false;
  var headerLogoSlot = null;
  var headerInput = null;
  var headerKepala = null;
  var headerNav = null;

  function lebarWadah() {
    var marginTotal = window.innerWidth >= 720 ? 48 : 16;
    return Math.max(240, Math.min(1200, window.innerWidth - marginTotal));
  }

  function jumlahKolomGambar(lebar) {
    if (lebar >= 1100) return 5;
    if (lebar >= 840) return 4;
    if (lebar >= 540) return 3;
    return 2;
  }

  function $(id) { return document.getElementById(id); }

  function ambilBacksoundUrl() {
    try {
      var u = (localStorage.getItem(BACKSOUND_URL_SIMPAN) || "").trim();
      return urlAman(u);
    } catch (_) {
      return "";
    }
  }

  function ambilBacksoundVol() {
    try {
      var raw = localStorage.getItem(BACKSOUND_VOL_SIMPAN);
      if (raw === null || raw === "") return 100;
      var n = parseFloat(raw);
      if (!isFinite(n)) return 100;
      return Math.max(0, Math.min(100, Math.round(n)));
    } catch (_) {
      return 100;
    }
  }

  function simpanBacksound(url, vol) {
    try {
      var cleanUrl = (url || "").trim();
      if (cleanUrl) {
        var valid = urlAman(cleanUrl);
        if (!valid) return { ok: false, reason: "invalid mp3 url" };
        localStorage.setItem(BACKSOUND_URL_SIMPAN, valid);
      } else {
        localStorage.removeItem(BACKSOUND_URL_SIMPAN);
      }
      var n = parseFloat(String(vol === undefined || vol === "" ? 100 : vol));
      if (!isFinite(n)) n = 100;
      n = Math.max(0, Math.min(100, Math.round(n)));
      localStorage.setItem(BACKSOUND_VOL_SIMPAN, String(n));
      return { ok: true, url: cleanUrl ? urlAman(cleanUrl) : "", vol: n };
    } catch (_) {
      return { ok: false, reason: "storage blocked" };
    }
  }

  function terapkanVolume(vol) {
    if (audioEl) {
      var n = Math.max(0, Math.min(100, Number(vol)));
      if (!isFinite(n)) n = 100;
      audioEl.volume = n / 100;
    }
  }

  function putarBacksound(url, vol) {
    var safe = urlAman(url !== undefined ? url : ambilBacksoundUrl());
    var v = vol !== undefined ? Math.max(0, Math.min(100, Number(vol))) : ambilBacksoundVol();
    if (!isFinite(v)) v = 100;
    if (!safe) {
      if (audioEl) {
        audioEl.pause();
        audioEl.removeAttribute("src");
        audioEl.load();
      }
      return;
    }
    if (!audioEl) {
      audioEl = new Audio();
      audioEl.loop = true;
      audioEl.preload = "auto";
    }
    if (audioEl.src !== safe) {
      audioEl.src = safe;
    }
    audioEl.loop = true;
    audioEl.volume = v / 100;
    var p = audioEl.play();
    if (p && typeof p.catch === "function") {
      p.catch(function () {});
    }
  }

  function sinkronTabFavicon() {
    var link = $("app-favicon");
    if (link) link.setAttribute("href", ambilLogoUrl());
  }

  document.addEventListener("pointerdown", function () {
    var saved = ambilBacksoundUrl();
    if (saved && (!audioEl || audioEl.paused)) {
      putarBacksound(saved, ambilBacksoundVol());
    }
  }, { passive: true });

  function ambilKey() {
    try { return (localStorage.getItem(KEY_SIMPAN) || "").trim(); } catch (_) { return ""; }
  }

  function simpanKey(k) {
    try {
      var bersih = (k || "").trim();
      if (bersih) localStorage.setItem(KEY_SIMPAN, bersih);
      else localStorage.removeItem(KEY_SIMPAN);
      return true;
    } catch (_) {
      return false;
    }
  }

  function urlLogoAman(u) {
    var s = (u || "").trim();
    if (!s) return "";
    if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(s)) return s;
    try {
      var p = new URL(s);
      return (p.protocol === "http:" || p.protocol === "https:") ? p.href : "";
    } catch (_) {
      return "";
    }
  }

  function ambilLogoUrlCustom() {
    try {
      var v = (localStorage.getItem(LOGO_URL_SIMPAN) || "").trim();
      return urlLogoAman(v);
    } catch (_) {
      return "";
    }
  }

  function ambilLogoUrl() {
    return ambilLogoUrlCustom() || DEFAULT_LOGO;
  }

  function ambilLogoZoom() {
    try {
      var raw = localStorage.getItem(LOGO_ZOOM_SIMPAN);
      if (raw === null || raw === "") return DEFAULT_ZOOM;
      var n = parseFloat(raw);
      if (!isFinite(n) || n <= 0) return DEFAULT_ZOOM;
      return Math.max(50, Math.min(400, n));
    } catch (_) {
      return DEFAULT_ZOOM;
    }
  }

  function simpanLogo(url, zoom) {
    try {
      var cleanUrl = (url || "").trim();
      if (cleanUrl) {
        var validUrl = urlLogoAman(cleanUrl);
        if (!validUrl) return { ok: false, reason: "invalid url" };
        localStorage.setItem(LOGO_URL_SIMPAN, validUrl);
      } else {
        localStorage.removeItem(LOGO_URL_SIMPAN);
      }
      var rawZoom = String(zoom || "").trim();
      if (rawZoom) {
        var z = parseFloat(rawZoom);
        if (isFinite(z) && z > 0) {
          z = Math.max(50, Math.min(400, z));
          localStorage.setItem(LOGO_ZOOM_SIMPAN, String(z));
        }
      } else {
        localStorage.removeItem(LOGO_ZOOM_SIMPAN);
      }
      new Image().src = ambilLogoUrl();
      return { ok: true };
    } catch (_) {
      return { ok: false, reason: "storage full or blocked" };
    }
  }

  function risetLogo() {
    try {
      localStorage.removeItem(LOGO_URL_SIMPAN);
      localStorage.removeItem(LOGO_ZOOM_SIMPAN);
      new Image().src = DEFAULT_LOGO;
      return true;
    } catch (_) {
      return false;
    }
  }

  function urlAman(u) {
    try {
      var p = new URL(u);
      return (p.protocol === "http:" || p.protocol === "https:") ? p.href : "";
    } catch (_) {
      return "";
    }
  }

  function el(nama, teks, attr) {
    var n = document.createElement(nama);
    if (teks) n.textContent = teks;
    for (var k in attr) n.setAttribute(k, attr[k]);
    return n;
  }

  function s(nama, attr, teks) {
    var n = document.createElementNS(SVG, nama);
    for (var k in attr) n.setAttribute(k, attr[k]);
    if (teks) n.textContent = teks;
    return n;
  }

  function tabel(attr) {
    var t = el("table", "", { cellpadding: "0", cellspacing: "0" });
    for (var k in attr) t.setAttribute(k, attr[k]);
    return t;
  }

  // Teks yang bisa diklik, tanpa garis bawah dan tanpa bingkai
  function pilihan(teks, lebar, tinggi, warna, aksi, huruf) {
    var a = el("a", "", { href: "#", "aria-label": teks });
    var g = s("svg", { width: lebar, height: tinggi });
    var tulisan = s("text", {
      x: 12, y: tinggi / 2 + 5, fill: warna, "font-size": 14, "font-family": huruf || "arial"
    }, teks);
    a.style.display = "block";
    g.style.display = "block";
    g.append(s("rect", { width: lebar, height: tinggi, fill: "transparent" }), tulisan);
    a.append(g);
    a.tulisan = tulisan;
    a.onclick = function (e) { e.preventDefault(); e.stopPropagation(); aksi(); };
    return a;
  }

  /* ---------- kolom pencarian dan autocomplete ---------- */

  // Tepi asli input dipotong oleh <svg> agar tidak ada garis saat diklik
  function kolomCari(induk, huruf, isi, petunjuk, tipe) {
    var luar = s("svg", { width: 100, height: 26 });
    var kotak = s("rect", { width: 100, height: 26, fill: WARNA });
    var dalam = s("svg", { x: 12, y: 0, width: 76, height: 26 });
    var fo = s("foreignObject", { x: 0, y: 0, width: 2000, height: 26 });
    var rata = el("div", "", { align: "left" });
    var isSearch = !tipe || tipe === "search";
    var attr = {
      type: tipe || "search",
      name: isSearch ? "q" : "field",
      size: huruf,
      placeholder: petunjuk,
      "aria-label": isSearch ? "search" : petunjuk,
      autocomplete: "off",
      autocapitalize: "none",
      spellcheck: "false"
    };
    if (isSearch) {
      attr.enterkeyhint = "search";
      attr.inputmode = "search";
      attr.role = "searchbox";
    }
    var input = el("input", "", attr);

    rata.append(input);
    fo.append(rata);
    dalam.append(fo);
    luar.append(kotak, dalam);
    induk.append(luar);

    var w = input.offsetWidth;
    input.style.border = "0";
    input.style.padding = "0";
    input.style.margin = "0";
    input.style.background = WARNA;
    input.style.color = "#e8e8e8";
    input.style.width = Math.max(10, w - 24) + "px";
    input.style.height = "26px";
    input.style.lineHeight = "26px";

    luar.setAttribute("width", w);
    kotak.setAttribute("width", w);
    dalam.setAttribute("width", Math.max(10, w - 24));
    fo.setAttribute("width", Math.max(10, w - 24));
    luar.onclick = function () { input.focus(); };
    samakanWarna(input, luar, fo);
    input.value = isi;
    return input;
  }

  // Filter hanya dipakai jika warna input browser berbeda dari kontainer
  function samakanWarna(input, luar, fo) {
    var asli = (getComputedStyle(input).backgroundColor.match(/\d+/g) || []).slice(0, 3);
    if (asli.length < 3 || asli.every(function (n) { return +n === 59; })) return;
    var filter = s("filter", { id: "samakan", "color-interpolation-filters": "sRGB" });
    var transfer = s("feComponentTransfer");
    ["feFuncR", "feFuncG", "feFuncB"].forEach(function (nama, i) {
      transfer.append(s(nama, { type: "linear", slope: 1, intercept: (59 - asli[i]) / 255 }));
    });
    filter.append(transfer);
    var lapis = s("g", { filter: "url(#samakan)" });
    fo.replaceWith(lapis);
    lapis.append(fo);
    luar.prepend(filter);
  }

  function ambilLocale() {
    var lang = (navigator.language || "id-ID").toLowerCase();
    var parts = lang.split("-");
    var hl = (parts[0] === "en" || parts[0] === "id" || parts[0] === "ms") ? parts[0] : "id";
    var gl = hl === "en" ? "US" : (hl === "ms" ? "MY" : "ID");
    return { hl: hl, gl: gl };
  }

  function pasangSaran(input, wadah, lebar, area) {
    var daftar = [], dipilih = -1, ketikan = "";
    var tunda = 0, pengendali = null, urutan = 0;

    function aturVisibilitasMenu(saranTerbuka) {
      if (headerNav) {
        headerNav.style.display = saranTerbuka ? "none" : "";
      }
    }

    function batal() {
      clearTimeout(tunda);
      tunda = 0;
      if (pengendali) {
        pengendali.abort();
        pengendali = null;
      }
    }

    function tutup() {
      urutan++;
      batal();
      wadah.textContent = "";
      daftar = [];
      dipilih = -1;
      aturVisibilitasMenu(false);
    }

    function tampil() {
      wadah.textContent = "";
      if (!daftar.length) {
        aturVisibilitasMenu(false);
        return;
      }
      aturVisibilitasMenu(true);
      var t = tabel({ bgcolor: WARNA, width: lebar });
      t.style.tableLayout = "fixed";
      if (wadah.align === "center") t.align = "center";
      daftar.forEach(function (teks, i) {
        var sel = t.insertRow().insertCell();
        if (i === dipilih) sel.bgColor = "#505050";
        var a = el("a", "", { href: "#", class: "no-select", "aria-label": teks });
        a.style.display = "block";
        a.style.width = lebar + "px";
        a.style.height = "30px";
        a.style.lineHeight = "30px";
        a.style.textDecoration = "none";
        var barisTeks = el("div", teks);
        barisTeks.style.padding = "0 12px";
        barisTeks.style.color = "#e8e8e8";
        barisTeks.style.fontSize = "14px";
        barisTeks.style.fontFamily = "arial";
        barisTeks.style.textAlign = "left";
        barisTeks.style.whiteSpace = "nowrap";
        barisTeks.style.overflow = "hidden";
        barisTeks.style.textOverflow = "ellipsis";
        a.append(barisTeks);
        a.onmousedown = function (e) { e.preventDefault(); };
        a.onclick = function (e) {
          e.preventDefault();
          e.stopPropagation();
          batal();
          tutup();
          input.value = teks;
          cari(teks);
        };
        sel.append(a);
      });
      wadah.append(t);
    }

    function ambilSaran(kata, nomorUrut) {
      if (pengendali) pengendali.abort();
      pengendali = new AbortController();
      var aktif = pengendali;
      var loc = ambilLocale();
      var url = "/api/suggest?q=" + encodeURIComponent(kata) +
        "&hl=" + encodeURIComponent(loc.hl) +
        "&gl=" + encodeURIComponent(loc.gl);
      fetch(url, {
        headers: { "X-Requested-With": "simple-brow" },
        signal: aktif.signal
      })
        .then(function (res) {
          if (!res.ok) throw new Error("suggest failed");
          return res.json();
        })
        .then(function (data) {
          if (pengendali === aktif) pengendali = null;
          if (nomorUrut !== urutan) return;
          if (!Array.isArray(data)) return;
          var hasil = data.filter(function (item) { return typeof item === "string" && item.trim(); }).slice(0, 7);
          cacheSaran[kata] = hasil;
          daftar = hasil;
          dipilih = -1;
          tampil();
        })
        .catch(function (err) {
          if (pengendali === aktif) pengendali = null;
          if (err && err.name === "AbortError") return;
          if (nomorUrut !== urutan) return;
          daftar = [];
          dipilih = -1;
          tampil();
        });
    }

    function perbarui() {
      ketikan = input.value;
      var kata = ketikan.trim().toLowerCase();
      urutan++;
      var nomorUrut = urutan;
      batal();
      if (!kata || kata.indexOf("#") !== -1) {
        wadah.textContent = "";
        daftar = [];
        dipilih = -1;
        aturVisibilitasMenu(false);
        return;
      }
      if (Object.prototype.hasOwnProperty.call(cacheSaran, kata)) {
        daftar = cacheSaran[kata];
        dipilih = -1;
        tampil();
        return;
      }
      tunda = setTimeout(function () {
        tunda = 0;
        ambilSaran(kata, nomorUrut);
      }, 120);
    }

    function rapikanDanPerbarui(e) {
      if (!e || !e.isComposing) {
        var bawah = input.value.toLowerCase();
        if (input.value !== bawah) {
          var a = input.selectionStart, z = input.selectionEnd;
          input.value = bawah;
          if (a !== null && z !== null) {
            try { input.setSelectionRange(a, z); } catch (_) {}
          }
        }
      }
      perbarui();
    }

    input.oninput = rapikanDanPerbarui;
    input.oncompositionend = rapikanDanPerbarui;
    input.onfocus = function () {
      if (input.value.trim()) perbarui();
    };

    input.onkeydown = function (e) {
      if (e.isComposing) return;
      if (e.key === "Enter") {
        e.preventDefault();
        tutup();
        cari(input.value);
      } else if (e.key === "Escape") {
        tutup();
      } else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && daftar.length) {
        e.preventDefault();
        var n = daftar.length + 1;
        dipilih = (dipilih + 1 + (e.key === "ArrowDown" ? 1 : n - 1)) % n - 1;
        input.value = dipilih < 0 ? ketikan : daftar[dipilih];
        tampil();
      }
    };

    tutupSaran = function (sasaran) {
      if (sasaran !== input && !(area && area.contains(sasaran)) && !wadah.contains(sasaran)) {
        tutup();
      }
    };
    input._tutupSaran = tutup;
  }

  // Kolom pencarian, tombol search, dan daftar saran
  function barisCari(induk, huruf, isi, petunjuk, rata) {
    var form = el("form", "", { autocomplete: "off", role: "search" });
    var t = tabel();
    if (rata === "center") t.align = "center";
    var baris = t.insertRow();
    var sel = baris.insertCell(), sela = baris.insertCell(), ujung = baris.insertCell();
    var wadah = el("div", "", { align: rata });
    form.append(t, wadah);
    induk.append(form);

    var input = kolomCari(sel, huruf, isi, petunjuk);
    sela.width = 4;
    var tombol = s("svg", { width: 66, height: 26 });
    tombol.append(
      s("rect", { width: 66, height: 26, fill: WARNA }),
      s("text", { x: 33, y: 18, fill: "#e8e8e8", "font-size": 16, "text-anchor": "middle" }, "search")
    );
    var a = el("a", "", { href: "#", "aria-label": "search" });
    a.append(tombol);
    a.onclick = function (e) {
      e.preventDefault();
      if (input._tutupSaran) input._tutupSaran();
      cari(input.value);
    };
    ujung.append(a);
    form.onsubmit = function (e) {
      e.preventDefault();
      if (input._tutupSaran) input._tutupSaran();
      cari(input.value);
    };

    var lebar = t.offsetWidth;
    pasangSaran(input, wadah, lebar, sel);
    return { lebar: lebar, input: input };
  }

  /* ---------- logo ---------- */

  // Bingkai 16:9 bersudut lancip, dengan tingkat zoom yang bisa diatur di #setting
  function logo(lebar, customUrl, customZoom) {
    var src = customUrl !== undefined ? (urlLogoAman(customUrl) || DEFAULT_LOGO) : ambilLogoUrl();
    var zoom = customZoom !== undefined ? customZoom : ambilLogoZoom();
    var skala = Math.max(50, Math.min(400, Number(zoom) || DEFAULT_ZOOM)) / 100;
    var tinggi = Math.round(lebar * 9 / 16);
    var g = s("svg", { width: lebar, height: tinggi, role: "img", "aria-label": "simple brow" });
    var gambarLogo = s("image", {
      x: -lebar * (skala - 1) / 2,
      y: -tinggi * (skala - 1) / 2,
      width: lebar * skala,
      height: tinggi * skala,
      preserveAspectRatio: "xMidYMid slice",
      href: src
    });
    gambarLogo.addEventListener("error", function () {
      g.replaceWith(el("font", "simple brow", { size: "6", face: "arial" }));
    });
    g.append(gambarLogo);
    return g;
  }

  function perbaruiLogoHeader() {
    if (headerLogoSlot) {
      headerLogoSlot.textContent = "";
      headerLogoSlot.append(logo(160));
    }
  }

  /* ---------- loading material you ---------- */

  function spinnerM3() {
    var ukuran = 48;
    var c = el("canvas", "", { role: "progressbar", "aria-label": "loading" });
    var ctx = setupCanvas(c, ukuran);
    var animator = new M3Animator();
    var terpasang = false, tunggu = 0;
    c.style.display = "block";
    function putar(ts) {
      if (c.isConnected) terpasang = true;
      else if (terpasang || ++tunggu > 120) return;
      animator.update(ts);
      drawIndicator(ctx, ukuran, getMorphedShape(animator.morph), animator.rotation, {
        color: "#8ab4f8"
      });
      requestAnimationFrame(putar);
    }
    requestAnimationFrame(putar);
    return c;
  }

  /* ---------- navigasi ---------- */

  function hentikanRequest() {
    clearTimeout(refreshTimer);
    refreshTimer = 0;
    if (searchAbort) { searchAbort.abort(); searchAbort = null; }
    if (ogAbort) { ogAbort.abort(); ogAbort = null; }
  }

  function cari(teks) {
    var kata = teks.trim().toLowerCase();
    if (!kata) return;
    if (document.activeElement) document.activeElement.blur();
    buka(kata);
  }

  function buka(tujuan) {
    if (tujuan !== jejak[posisi]) {
      jejak = jejak.slice(0, posisi + 1);
      jejak.push(tujuan);
      posisi++;
    }
    muat();
  }

  function geser(arah) {
    if (!jejak.hasOwnProperty(posisi + arah)) return;   // tidak ada tujuan
    posisi += arah;
    muat();
  }

  function pulihkanDariCache(kata) {
    var entry = cacheHasil[kata];
    if (!entry) return false;
    hasilWeb = entry.items;
    hasilKata = kata;
    galeri = entry.galeri;
    galeriKata = kata;
    ogSelesai = entry.ogSelesai;
    ogTotal = entry.ogTotal;
    pesanError = entry.pesanError;
    sedangCari = false;
    return true;
  }

  function jalankanCari(kata, seq) {
    if (searchAbort) searchAbort.abort();
    searchAbort = new AbortController();
    var aktif = searchAbort;
    var headers = { "X-Requested-With": "simple-brow" };
    var key = ambilKey();
    if (key) headers["x-cyber-api-key"] = key;

    sedangCari = true;
    pesanError = "";
    hasilWeb = [];
    hasilKata = kata;
    galeri = [];
    galeriKata = kata;
    ogSelesai = 0;
    ogTotal = 0;
    gambar(false);

    fetch("/api/search?q=" + encodeURIComponent(kata), {
      headers: headers,
      signal: aktif.signal
    })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) {
            var msg = (data && data.message) ? String(data.message) : ("search failed (" + res.status + ")");
            throw new Error(msg);
          }
          return data;
        });
      })
      .then(function (data) {
        if (searchAbort === aktif) searchAbort = null;
        if (seq !== cariUrut) return;
        var items = Array.isArray(data && data.items) ? data.items : [];
        hasilWeb = items;
        hasilKata = kata;
        pesanError = "";
        cacheHasil[kata] = {
          items: items,
          galeri: [],
          ogSelesai: 0,
          ogTotal: items.length,
          pesanError: ""
        };
        // Tetap tampilkan loading sampai seluruh og:image ikut selesai dimuat
        muatOgGambar(kata, items, seq, function () {
          if (seq !== cariUrut) return;
          sedangCari = false;
          renderIsi();
        });
      })
      .catch(function (err) {
        if (searchAbort === aktif) searchAbort = null;
        if (err && err.name === "AbortError") return;
        if (seq !== cariUrut) return;
        sedangCari = false;
        hasilWeb = [];
        galeri = [];
        ogSelesai = 0;
        ogTotal = 0;
        pesanError = (err && err.message) ? err.message : "search failed";
        renderIsi();
      });
  }

  function lockSettingRemote() {
    var lama = settingToken;
    settingToken = "";
    settingUnlocked = false;
    settingStatusLoading = false;
    settingStatusError = "";
    if (lama) {
      fetch("/api/settings/lock", {
        method: "POST",
        headers: {
          "X-Requested-With": "simple-brow",
          Authorization: "Bearer " + lama
        }
      }).catch(function () {});
    }
  }

  function cekStatusSetting() {
    settingReqUrut++;
    var seq = settingReqUrut;
    settingStatusLoading = true;
    settingStatusError = "";
    gambar(false);
    var headers = { "X-Requested-With": "simple-brow" };
    if (settingToken) headers.Authorization = "Bearer " + settingToken;
    fetch("/api/settings/status", { headers: headers })
      .then(function (res) {
        return res.json().catch(function () { return {}; }).then(function (data) {
          if (!res.ok) throw new Error("failed to check access");
          return data;
        });
      })
      .then(function (data) {
        if (seq !== settingReqUrut || jejak[posisi] !== "#setting") return;
        settingStatusLoading = false;
        settingConfigured = Boolean(data && data.configured);
        settingUnlocked = Boolean(data && data.authenticated);
        if (!settingUnlocked) settingToken = "";
        renderIsi();
      })
      .catch(function (err) {
        if (seq !== settingReqUrut || jejak[posisi] !== "#setting") return;
        settingStatusLoading = false;
        settingUnlocked = false;
        settingToken = "";
        settingStatusError = (err && err.message) ? err.message : "failed to check access";
        renderIsi();
      });
  }

  function muat() {
    hentikanRequest();
    cariUrut++;
    window.scrollTo(0, 0);
    var tujuan = jejak[posisi];
    if (tujuan !== "#setting" && (settingToken || settingUnlocked)) {
      lockSettingRemote();
    }
    if (!tujuan) {
      mode = "web";
      sedangCari = false;
      pesanError = "";
      gambar(false);
      return;
    }
    if (tujuan === "#setting") {
      sedangCari = false;
      pesanError = "";
      if (!settingUnlocked) {
        lockSettingRemote();
        cekStatusSetting();
      } else {
        gambar(false);
      }
      return;
    }
    if (pulihkanDariCache(tujuan)) {
      gambar(false);
      return;
    }
    jalankanCari(tujuan, cariUrut);
  }

  // Refresh dengan animasi loading singkat tanpa request ulang ke API agar hemat limit
  function refreshLokal() {
    clearTimeout(refreshTimer);
    window.scrollTo(0, 0);
    if (tutupMenu) tutupMenu(document.body);
    if (tutupSaran) tutupSaran(document.body);
    var h = $("halaman");
    h.textContent = "";
    var kotak = tabel({ width: "100%", height: Math.max(160, window.innerHeight - 180) });
    var sel = kotak.insertRow().insertCell();
    sel.align = "center";
    sel.append(spinnerM3());
    h.append(kotak);
    refreshTimer = setTimeout(function () {
      refreshTimer = 0;
      renderIsi();
    }, 550);
  }

  /* ---------- menu dropdown ---------- */

  function menu() {
    var t = tabel({ bgcolor: WARNA, width: "130" });
    var daftar = el("tbody");
    daftar.hidden = true;

    function buku(terbuka) {
      daftar.hidden = !terbuka;
      barisKepala.hidden = terbuka;   // langsung, tanpa jeda dan tanpa ruang kosong
      kepala.tulisan.textContent = mode;
      kepala.setAttribute("aria-expanded", terbuka);
    }

    var kepala = pilihan(mode, 130, 26, "#e8e8e8", function () { buku(daftar.hidden); });
    kepala.setAttribute("aria-label", "menu");
    headerKepala = kepala;
    var barisKepala = t.insertRow();
    barisKepala.insertCell().append(kepala);
    t.append(daftar);

    ["web", "image", "back", "forward", "refresh", "home"].forEach(function (p) {
      var bisa = !(p === "back" && posisi === 0);
      daftar.insertRow().insertCell().append(
        pilihan(p, 130, 26, bisa ? "#e8e8e8" : "#858585", function () {
          if (!bisa) return;
          buku(false);
          if (p === "web" || p === "image") pilihMode(p);
          else if (p === "back") geser(-1);
          else if (p === "forward") geser(1);
          else if (p === "refresh") refreshLokal();
          else buka("");
        }));
    });

    tutupMenu = function (sasaran) { if (!t.contains(sasaran)) buku(false); };
    return t;
  }

  function pilihMode(p) {
    mode = p;
    if (headerKepala) headerKepala.tulisan.textContent = mode;
    renderIsi();
  }

  /* ---------- beranda ---------- */

  function ikonSimbol(nama) {
    return el("span", nama, {
      class: "material-symbols-outlined",
      "aria-hidden": "true"
    });
  }

  function halamanBeranda(h) {
    var tengah = el("center", "", { class: "home-wrap" });
    var tempatLogo = el("div");
    h.append(tengah);
    tengah.append(el("br"), tempatLogo, el("br"));

    var targetHome = Math.min(540, lebarWadah());
    var hurufHome = Math.max(18, Math.min(52, Math.floor((targetHome - 76) / 9)));
    var hasilBaris = barisCari(tengah, hurufHome, "", "search anything…", "center");
    tempatLogo.append(logo(hasilBaris.lebar));   // kiri kanan logo sejajar dengan pencarian

    tengah.append(el("br"));
    var infoBaris = tabel({ align: "center" });
    var trInfo = infoBaris.insertRow();
    [
      ["100% free", "featured_seasonal_and_gifts"],
      ["no ads", "block"],
      ["protected", "lock"]
    ].forEach(function (d, i) {
      if (i > 0) trInfo.insertCell().width = 24;
      var selIkon = trInfo.insertCell();
      selIkon.vAlign = "middle";
      selIkon.append(ikonSimbol(d[1]));
      trInfo.insertCell().width = 5;
      var selTeks = trInfo.insertCell();
      selTeks.vAlign = "middle";
      selTeks.append(el("font", d[0], { size: "3" }));
    });
    tengah.append(infoBaris);
  }

  /* ---------- pengaturan (#setting) ---------- */

  function tombolKotak(teks, lebar, aksi) {
    var g = s("svg", { width: lebar, height: 26 });
    g.style.display = "block";
    g.append(
      s("rect", { width: lebar, height: 26, fill: WARNA }),
      s("text", {
        x: lebar / 2, y: 18, fill: "#e8e8e8",
        "font-size": 14, "font-family": "arial", "text-anchor": "middle"
      }, teks)
    );
    var a = el("a", "", { href: "#", "aria-label": teks });
    a.style.display = "block";
    a.append(g);
    a.onclick = function (e) { e.preventDefault(); aksi(); };
    return a;
  }

  function kompresDataUrl(dataUrl, cb) {
    var img = new Image();
    img.onload = function () {
      var maxSisi = 800;
      var w = img.naturalWidth || 1, h = img.naturalHeight || 1;
      if (dataUrl.length <= 450000 && w <= maxSisi && h <= maxSisi) {
        cb(dataUrl);
        return;
      }
      var rasio = Math.min(1, maxSisi / Math.max(w, h));
      var cw = Math.max(1, Math.round(w * rasio));
      var ch = Math.max(1, Math.round(h * rasio));
      var canvas = document.createElement("canvas");
      canvas.width = cw;
      canvas.height = ch;
      var ctx = canvas.getContext("2d");
      if (!ctx) { cb(dataUrl); return; }
      ctx.drawImage(img, 0, 0, cw, ch);
      try {
        cb(canvas.toDataURL("image/webp", 0.85));
      } catch (_) {
        cb(canvas.toDataURL("image/jpeg", 0.85));
      }
    };
    img.onerror = function () { cb(""); };
    img.src = dataUrl;
  }

  function renderGerbangSetting(h) {
    if (settingStatusLoading) {
      var kotakLoad = tabel({ width: "100%", height: Math.max(160, window.innerHeight - 180) });
      var selLoad = kotakLoad.insertRow().insertCell();
      selLoad.align = "center";
      selLoad.append(spinnerM3());
      h.append(kotakLoad);
      return;
    }

    var isSetup = !settingConfigured;
    var jdl = el("div");
    jdl.append(el("font", isSetup ? "set password" : "password", { size: "3", color: "#e8e8e8" }));
    var ket = el("div");
    ket.append(el("font",
      isSetup ? "create a password to protect #setting (min 4 chars)" : "enter password to open #setting",
      { size: "2", color: "#aaaaaa" }
    ));

    var formPass = el("form", "", { autocomplete: "off" });
    var tPass = tabel();
    var trPass = tPass.insertRow();
    var selPass = trPass.insertCell();
    var selaPass = trPass.insertCell();
    var selConfirm = trPass.insertCell();
    selaPass.width = 4;

    var statusPass = el("div");
    if (settingStatusError) {
      statusPass.append(el("font", settingStatusError, { size: "2", color: "#aaaaaa" }));
    }

    formPass.append(tPass);
    h.append(jdl, ket, el("br"), formPass, statusPass);

    var hurufPass = Math.max(16, Math.min(40, Math.floor((lebarWadah() - 96) / 9)));
    var inputPass = kolomCari(selPass, hurufPass, "", isSetup ? "create password…" : "password…", "password");
    var sedangKirim = false;

    function kirimPassword() {
      if (sedangKirim) return;
      var nilai = inputPass.value;
      if (!nilai) {
        statusPass.textContent = "";
        statusPass.append(el("font", "enter password", { size: "2", color: "#aaaaaa" }));
        return;
      }
      sedangKirim = true;
      statusPass.textContent = "";
      statusPass.append(el("font", "checking…", { size: "2", color: "#aaaaaa" }));
      var endpoint = isSetup ? "/api/settings/setup" : "/api/settings/verify";
      fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "simple-brow"
        },
        body: JSON.stringify({ password: nilai })
      })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (data) {
            return { ok: res.ok, status: res.status, data: data };
          });
        })
        .then(function (result) {
          sedangKirim = false;
          if (jejak[posisi] !== "#setting") return;
          if (result.ok && result.data && typeof result.data.token === "string") {
            settingToken = result.data.token;
            settingConfigured = true;
            settingUnlocked = true;
            settingStatusError = "";
            inputPass.value = "";
            renderIsi();
            return;
          }
          if (result.status === 409) {
            cekStatusSetting();
            return;
          }
          inputPass.value = "";
          statusPass.textContent = "";
          statusPass.append(el("font",
            (result.data && result.data.message) ? String(result.data.message) : "wrong password",
            { size: "2", color: "#aaaaaa" }
          ));
        })
        .catch(function () {
          sedangKirim = false;
          statusPass.textContent = "";
          statusPass.append(el("font", "connection failed", { size: "2", color: "#aaaaaa" }));
        });
    }

    selConfirm.append(tombolKotak("confirm", 76, kirimPassword));
    formPass.onsubmit = function (e) { e.preventDefault(); kirimPassword(); };
    setTimeout(function () { inputPass.focus(); }, 0);
  }

  function halamanSetting(h) {
    if (!settingUnlocked) {
      renderGerbangSetting(h);
      return;
    }

    var huruf = Math.max(16, Math.min(56, Math.floor((lebarWadah() - 88) / 9)));
    var tempLogoDataUrl = ambilLogoUrlCustom();

    // --- Bagian Logo ---
    var jdlLogo = el("div");
    jdlLogo.append(el("font", "logo", { size: "3", color: "#e8e8e8" }));
    var ketLogo = el("div");
    ketLogo.append(el("font", "url or device image, zoom %, saved in local storage", { size: "2", color: "#aaaaaa" }));

    var pratinjau = el("div");
    var formLogo = el("form", "", { autocomplete: "off" });

    var labelUrl = el("div");
    labelUrl.append(el("font", "logo url", { size: "2", color: "#c0c0c0" }));
    var tUrl = tabel();
    var trUrl = tUrl.insertRow();
    var selUrl = trUrl.insertCell();
    var selaUrl = trUrl.insertCell();
    var selFile = trUrl.insertCell();
    selaUrl.width = 4;

    var fileInput = el("input", "", { type: "file", accept: "image/*" });
    fileInput.style.display = "none";

    var labelZoom = el("div");
    labelZoom.append(el("font", "zoom (%)", { size: "2", color: "#c0c0c0" }));
    var tZoom = tabel();
    var trZoom = tZoom.insertRow();
    var selZoom = trZoom.insertCell();
    var selaZ1 = trZoom.insertCell();
    var selSimpanLogo = trZoom.insertCell();
    var selaZ2 = trZoom.insertCell();
    var selRisetLogo = trZoom.insertCell();
    selaZ1.width = 4;
    selaZ2.width = 4;

    var statusLogo = el("div");

    // --- Bagian API Key ---
    var jdlKey = el("div");
    jdlKey.append(el("font", "cyber api key", { size: "3", color: "#e8e8e8" }));
    var ketKey = el("div");
    ketKey.append(el("font", "saved in browser local storage", { size: "2", color: "#aaaaaa" }));

    var formKey = el("form", "", { autocomplete: "off" });
    var tKey = tabel();
    var trKey = tKey.insertRow();
    var selInputKey = trKey.insertCell();
    var selaKey = trKey.insertCell();
    var selBtnKey = trKey.insertCell();
    selaKey.width = 4;

    var statusKey = el("div");

    // --- Bagian Backsound (Opsional, URL MP3) ---
    var jdlBg = el("div");
    jdlBg.append(el("font", "backsound (opsional)", { size: "3", color: "#e8e8e8" }));
    var ketBg = el("div");
    ketBg.append(el("font", "mp3 url only, loops automatically, saved in local storage", { size: "2", color: "#aaaaaa" }));

    var formBg = el("form", "", { autocomplete: "off" });
    var labelBgUrl = el("div");
    labelBgUrl.append(el("font", "mp3 url", { size: "2", color: "#c0c0c0" }));
    var tBgUrl = tabel();
    var selBgUrl = tBgUrl.insertRow().insertCell();

    var labelBgVol = el("div");
    labelBgVol.append(el("font", "volume (%)", { size: "2", color: "#c0c0c0" }));
    var tBgVol = tabel();
    var trBgVol = tBgVol.insertRow();
    var selBgVol = trBgVol.insertCell();
    var selaBg = trBgVol.insertCell();
    var selBgBtn = trBgVol.insertCell();
    selaBg.width = 4;

    var statusBg = el("div");

    // Pasang seluruh elemen ke DOM terlebih dahulu sebelum kolomCari mengukur lebar
    formLogo.append(labelUrl, tUrl, el("br"), labelZoom, tZoom, fileInput);
    formKey.append(tKey);
    formBg.append(labelBgUrl, tBgUrl, el("br"), labelBgVol, tBgVol);
    h.append(
      jdlLogo, ketLogo, el("br"), pratinjau, el("br"), formLogo, statusLogo,
      el("br"), el("hr", "", { color: "#505050", size: "1", noshade: "" }), el("br"),
      jdlKey, ketKey, el("br"), formKey, statusKey,
      el("br"), el("hr", "", { color: "#505050", size: "1", noshade: "" }), el("br"),
      jdlBg, ketBg, el("br"), formBg, statusBg
    );

    var urlAwal = tempLogoDataUrl && tempLogoDataUrl.indexOf("data:") !== 0 ? tempLogoDataUrl : "";
    var inputUrl = kolomCari(selUrl, Math.max(12, huruf - 8), urlAwal, "paste logo url…", "url");
    var inputZoom = kolomCari(selZoom, 6, String(ambilLogoZoom()), "100", "text");
    inputZoom.setAttribute("inputmode", "numeric");
    var inputKey = kolomCari(selInputKey, huruf, ambilKey(), "paste api key…", "password");
    var inputBgUrl = kolomCari(selBgUrl, huruf, ambilBacksoundUrl(), "paste mp3 url…", "url");
    var inputBgVol = kolomCari(selBgVol, 6, String(ambilBacksoundVol()), "100", "text");
    inputBgVol.setAttribute("inputmode", "numeric");

    function updatePratinjau() {
      var u = inputUrl.value.trim() || tempLogoDataUrl || DEFAULT_LOGO;
      var z = parseFloat(inputZoom.value);
      if (!isFinite(z) || z <= 0) z = DEFAULT_ZOOM;
      pratinjau.textContent = "";
      pratinjau.append(logo(160, u, z));
    }

    inputUrl.oninput = function () {
      if (inputUrl.value.trim()) tempLogoDataUrl = "";
      updatePratinjau();
    };
    inputZoom.oninput = updatePratinjau;
    updatePratinjau();

    selFile.append(tombolKotak("file", 66, function () {
      fileInput.value = "";
      fileInput.click();
    }));

    fileInput.onchange = function () {
      var file = fileInput.files && fileInput.files[0];
      if (!file) return;
      if ((file.type || "").indexOf("image/") !== 0) {
        statusLogo.textContent = "";
        statusLogo.append(el("font", "choose an image file", { size: "2", color: "#aaaaaa" }));
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        var raw = typeof reader.result === "string" ? reader.result : "";
        if (!raw) return;
        kompresDataUrl(raw, function (hasil) {
          if (!hasil) {
            statusLogo.textContent = "";
            statusLogo.append(el("font", "failed to load image", { size: "2", color: "#aaaaaa" }));
            return;
          }
          tempLogoDataUrl = hasil;
          inputUrl.value = "";
          updatePratinjau();
          statusLogo.textContent = "";
          statusLogo.append(el("font", "image ready, click simpan", { size: "2", color: "#8ab4f8" }));
        });
      };
      reader.readAsDataURL(file);
    };

    function simpanPengaturanLogo() {
      var finalUrl = inputUrl.value.trim() || tempLogoDataUrl;
      var res = simpanLogo(finalUrl, inputZoom.value);
      statusLogo.textContent = "";
      if (res.ok) {
        inputZoom.value = String(ambilLogoZoom());
        perbaruiLogoHeader();
        sinkronTabFavicon();
        updatePratinjau();
        statusLogo.append(el("font", "saved", { size: "2", color: "#8ab4f8" }));
      } else {
        statusLogo.append(el("font", res.reason, { size: "2", color: "#aaaaaa" }));
      }
    }

    function risetPengaturanLogo() {
      risetLogo();
      sinkronTabFavicon();
      tempLogoDataUrl = "";
      inputUrl.value = "";
      inputZoom.value = String(DEFAULT_ZOOM);
      perbaruiLogoHeader();
      updatePratinjau();
      statusLogo.textContent = "";
      statusLogo.append(el("font", "reset", { size: "2", color: "#8ab4f8" }));
    }

    selSimpanLogo.append(tombolKotak("simpan", 66, simpanPengaturanLogo));
    selRisetLogo.append(tombolKotak("reset", 66, risetPengaturanLogo));
    formLogo.onsubmit = function (e) { e.preventDefault(); simpanPengaturanLogo(); };

    function simpanPengaturanKey() {
      var ok = simpanKey(inputKey.value);
      var ada = Boolean(ambilKey());
      cacheHasil = Object.create(null);
      statusKey.textContent = "";
      statusKey.append(el("font", ok ? (ada ? "saved" : "cleared") : "storage blocked", {
        size: "2", color: ok ? "#8ab4f8" : "#aaaaaa"
      }));
    }

    selBtnKey.append(tombolKotak("simpan", 66, simpanPengaturanKey));
    formKey.onsubmit = function (e) { e.preventDefault(); simpanPengaturanKey(); };

    inputBgVol.oninput = function () {
      var v = parseFloat(inputBgVol.value);
      if (isFinite(v)) terapkanVolume(v);
    };

    function simpanPengaturanBg() {
      var res = simpanBacksound(inputBgUrl.value, inputBgVol.value);
      statusBg.textContent = "";
      if (res.ok) {
        inputBgVol.value = String(res.vol);
        putarBacksound(res.url, res.vol);
        statusBg.append(el("font", res.url ? "saved and playing" : "cleared", {
          size: "2", color: "#8ab4f8"
        }));
      } else {
        statusBg.append(el("font", res.reason, { size: "2", color: "#aaaaaa" }));
      }
    }

    selBgBtn.append(tombolKotak("simpan", 66, simpanPengaturanBg));
    formBg.onsubmit = function (e) { e.preventDefault(); simpanPengaturanBg(); };

    var barisKunci = el("div");
    barisKunci.append(tombolKotak("lock", 66, function () {
      lockSettingRemote();
      cekStatusSetting();
    }));
    h.append(
      el("br"), el("hr", "", { color: "#505050", size: "1", noshade: "" }), el("br"),
      barisKunci, el("br")
    );
  }

  /* ---------- hasil pencarian ---------- */

  var WARNA_IKON = ["#70757a", "#188038", "#1a73e8", "#e8590c", "#d93025", "#45b0b8", "#9d82e0"];

  function warnaDari(teks) {
    var n = 0;
    for (var i = 0; i < teks.length; i++) n = (n * 31 + teks.charCodeAt(i)) >>> 0;
    return WARNA_IKON[n % WARNA_IKON.length];
  }

  function infoUrl(raw) {
    try {
      var p = new URL(raw);
      var host = p.hostname.replace(/^www\./, "");
      var seg = p.pathname.split("/").filter(Boolean).slice(0, 2);
      var tampil = seg.length ? host + " › " + seg.join(" › ") : host;
      return { host: host, tampil: tampil };
    } catch (_) {
      return { host: raw, tampil: raw };
    }
  }

  function faviconFallback(nama, warna) {
    var g = s("svg", { width: 26, height: 26, "aria-hidden": "true" });
    g.style.display = "block";
    g.append(
      s("circle", { cx: 13, cy: 13, r: 13, fill: warna }),
      s("text", { x: 13, y: 18, fill: "#ffffff", "font-size": 14, "font-weight": "bold",
        "font-family": "arial", "text-anchor": "middle" }, (nama.charAt(0) || "?").toLowerCase())
    );
    return g;
  }

  // Deteksi background transparan + kecerahan warna objek (hitam jika terang, putih jika gelap)
  function analisaTransparanDanGelap(img, cacheObj, cacheKey, ukuran, longgar) {
    if (Object.prototype.hasOwnProperty.call(cacheObj, cacheKey)) {
      return cacheObj[cacheKey];
    }
    var hasil = { transparan: false, gelap: false };
    try {
      var canvas = document.createElement("canvas");
      canvas.width = ukuran;
      canvas.height = ukuran;
      var ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (ctx) {
        ctx.clearRect(0, 0, ukuran, ukuran);
        ctx.drawImage(img, 0, 0, ukuran, ukuran);
        var data = ctx.getImageData(0, 0, ukuran, ukuran).data;
        function alphaAt(x, y) {
          return data[(y * ukuran + x) * 4 + 3];
        }
        var sudut = [
          alphaAt(0, 0),
          alphaAt(ukuran - 1, 0),
          alphaAt(0, ukuran - 1),
          alphaAt(ukuran - 1, ukuran - 1)
        ];
        var sudutTransparan = 0;
        for (var i = 0; i < sudut.length; i++) {
          if (sudut[i] < 200) sudutTransparan++;
        }
        var tepiTotal = 0;
        var tepiTransparan = 0;
        for (var p = 0; p < ukuran; p++) {
          var sampel = [
            alphaAt(p, 0),
            alphaAt(p, ukuran - 1),
            alphaAt(0, p),
            alphaAt(ukuran - 1, p)
          ];
          for (var j = 0; j < sampel.length; j++) {
            tepiTotal++;
            if (sampel[j] < 200) tepiTransparan++;
          }
        }
        var totalPixel = ukuran * ukuran;
        var pixelTransparan = 0;
        var totalLum = 0;
        var totalWeight = 0;
        for (var idx = 0; idx < data.length; idx += 4) {
          var a = data[idx + 3];
          if (a < 200) pixelTransparan++;
          if (a >= 100) {
            var w = a / 255;
            var lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
            totalLum += lum * w;
            totalWeight += w;
          }
        }
        var transparan = longgar
          ? (sudutTransparan >= 2 || (tepiTotal > 0 && tepiTransparan / tepiTotal >= 0.2) || pixelTransparan / totalPixel >= 0.08)
          : (sudutTransparan >= 3 || (tepiTotal > 0 && tepiTransparan / tepiTotal >= 0.3));
        var gelap = transparan && totalWeight > 0 && (totalLum / totalWeight) < 95;
        hasil = { transparan: transparan, gelap: gelap };
      }
    } catch (_) {
      hasil = { transparan: false, gelap: false };
    }
    cacheObj[cacheKey] = hasil;
    return hasil;
  }

  function terapkanGayaFavicon(wrap, img, gaya) {
    if (gaya && gaya.transparan) {
      wrap.style.background = gaya.gelap ? "#ffffff" : "#000000";
      img.width = 18;
      img.height = 18;
      img.style.width = "18px";
      img.style.height = "18px";
      img.style.objectFit = "contain";
    } else {
      wrap.style.background = "#3b3b3b";
      img.width = 26;
      img.height = 26;
      img.style.width = "26px";
      img.style.height = "26px";
      img.style.objectFit = "cover";
    }
  }

  // Favicon situs asli lewat proxy same-origin dengan background hitam/putih otomatis untuk ikon transparan
  function favicon(nama, warna) {
    var wrap = el("div", "", { class: "no-select" });
    wrap.style.width = "26px";
    wrap.style.height = "26px";
    wrap.style.borderRadius = "50%";
    wrap.style.overflow = "hidden";
    wrap.style.background = "#3b3b3b";
    wrap.style.display = "flex";
    wrap.style.alignItems = "center";
    wrap.style.justifyContent = "center";
    var img = el("img", "", {
      width: "26",
      height: "26",
      alt: "",
      draggable: "false",
      decoding: "async"
    });
    img.style.display = "block";
    if (Object.prototype.hasOwnProperty.call(faviconGayaCache, nama)) {
      terapkanGayaFavicon(wrap, img, faviconGayaCache[nama]);
    } else {
      img.style.objectFit = "cover";
    }
    img.onload = function () {
      var gaya = analisaTransparanDanGelap(img, faviconGayaCache, nama, 32, false);
      terapkanGayaFavicon(wrap, img, gaya);
    };
    img.onerror = function () {
      wrap.style.background = "transparent";
      wrap.textContent = "";
      wrap.append(faviconFallback(nama, warna));
    };
    img.src = "/api/favicon?domain=" + encodeURIComponent(nama);
    wrap.append(img);
    return wrap;
  }

  function sumber(host, alamat) {
    var t = tabel();
    var tr = t.insertRow();
    tr.insertCell().append(favicon(host, warnaDari(host)));
    tr.insertCell().width = 10;
    tr.insertCell().append(el("font", host, { size: "2", color: "#f1f1f1" }), el("br"),
      el("font", alamat, { size: "2", color: "#aaaaaa" }));
    return t;
  }

  // Judul berupa link tanpa garis bawah, dibuka di tab baru (bisa diblok teksnya)
  function judulHasil(induk, teks, alamat, lebar) {
    var safe = urlAman(alamat);
    if (!safe) return;
    var a = el("a", "", { href: safe, target: "_blank", rel: "noopener noreferrer" });
    a.style.textDecoration = "none";
    var isi = el("div", "", { align: "left", class: "result-title" });
    isi.style.maxWidth = lebar + "px";
    isi.append(el("font", teks, { size: "4", color: "#8ab4f8" }));
    a.append(isi);
    induk.append(a);
  }

  /* ---------- jawaban ai (algoritma grafkata, sumber: semua web di menu web) ---------- */

  function kotakAi(kata, items, lebar) {
    var t = tabel({ width: lebar });
    t.insertRow().insertCell().height = 16;
    var sel = t.insertRow().insertCell();
    sel.setAttribute("bgcolor", WARNA);
    sel.style.padding = "10px 12px";
    var judul = el("div");
    judul.append(el("font", "ai", { size: "2", color: "#aaaaaa" }));
    var isi = el("div");
    isi.style.marginTop = "6px";
    isi.append(el("font", "thinking…", { size: "2", color: "#aaaaaa" }));
    sel.append(judul, isi);
    aiAnswer(kata, items).then(function (jawab) {
      isi.textContent = "";
      if (!jawab) {
        isi.append(el("font", "not enough sources for an ai answer", { size: "2", color: "#aaaaaa" }));
        return;
      }
      isi.append(el("font", jawab.text, { size: "3", color: "#e8e8e8" }));
      var kaki = el("div");
      kaki.style.marginTop = "8px";
      kaki.append(el("font",
        "from " + jawab.sources + " websites in web" + (jawab.translated ? "" : " (translation unavailable)"),
        { size: "2", color: "#aaaaaa" }));
      sel.append(kaki);
    });
    return t;
  }

  function halamanCari(h, kata) {
    var lebar = Math.min(680, lebarWadah());
    var info = el("div");
    if (pesanError) {
      info.append(el("font", pesanError, { size: "2", color: "#c0c0c0" }));
      h.append(info);
      return;
    }

    info.append(el("font", hasilWeb.length + " results for \"" + kata + "\"", { size: "2", color: "#c0c0c0" }));
    h.append(info);
    h.append(kotakAi(kata, hasilWeb, lebar));

    hasilWeb.forEach(function (d) {
      var safeUrl = urlAman(d.url);
      if (!safeUrl) return;
      var meta = infoUrl(safeUrl);
      var t = tabel({ width: lebar });
      h.append(t);
      function baris(tinggi) {
        var sel = t.insertRow().insertCell();
        if (tinggi) sel.height = tinggi;
        return sel;
      }
      baris(28);
      baris().append(sumber(meta.host, meta.tampil));
      baris(8);
      judulHasil(baris(), d.title || meta.host, safeUrl, lebar);
      if (d.description) {
        baris(4);
        baris().append(el("font", d.description, { size: "2", color: "#dddddd" }));
      }
    });
    h.append(el("br"));
  }

  /* ---------- gambar (og:image dari web hasil pencarian) ---------- */

  function renderUlangJikaGambar() {
    var tujuan = jejak[posisi];
    if (tujuan && tujuan !== "#setting" && mode === "image" && !sedangCari) {
      var h = $("halaman");
      h.textContent = "";
      halamanGambar(h, tujuan);
    }
  }

  function sinkronCacheOg(kata) {
    if (cacheHasil[kata]) {
      cacheHasil[kata].galeri = galeri;
      cacheHasil[kata].ogSelesai = ogSelesai;
      cacheHasil[kata].ogTotal = ogTotal;
    }
  }

  function muatSatuGambar(kata, item, ogUrl, seq, onSelesai) {
    var safeOg = urlAman(ogUrl);
    if (!safeOg) {
      onSelesai();
      return;
    }
    var selesai = false;
    var lewatProxy = true;
    var timer = 0;
    var img = el("img", "", {
      alt: item.title || "",
      draggable: "false",
      decoding: "async"
    });
    function beres() {
      if (selesai) return;
      selesai = true;
      clearTimeout(timer);
      onSelesai();
    }
    timer = setTimeout(function () {
      img.onload = null;
      img.onerror = null;
      beres();
    }, 4500);
    img.onload = function () {
      if (seq !== cariUrut) { beres(); return; }
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        var gaya = lewatProxy
          ? analisaTransparanDanGelap(img, gambarGayaCache, safeOg, 48, true)
          : { transparan: false, gelap: false };
        galeri.push({
          img: img,
          src: safeOg,
          w: img.naturalWidth,
          h: img.naturalHeight,
          rasio: img.naturalHeight / img.naturalWidth,
          judul: item.title || infoUrl(item.url).host,
          transparan: gaya.transparan,
          gelap: gaya.gelap
        });
      }
      beres();
    };
    img.onerror = function () {
      if (lewatProxy) {
        lewatProxy = false;
        img.setAttribute("referrerpolicy", "no-referrer");
        img.src = safeOg;
        return;
      }
      beres();
    };
    img.src = "/api/img?url=" + encodeURIComponent(safeOg);
  }

  function muatOgGambar(kata, items, seq, onAllDone) {
    galeri = [];
    galeriKata = kata;
    ogSelesai = 0;
    ogTotal = items.length;
    sinkronCacheOg(kata);
    if (!ogTotal) {
      if (onAllDone) onAllDone();
      return;
    }

    if (ogAbort) ogAbort.abort();
    ogAbort = new AbortController();
    var signal = ogAbort.signal;
    var idx = 0;
    var selesaiDipanggil = false;
    var batas = Math.min(8, items.length);

    function tandaiSelesai() {
      ogSelesai++;
      sinkronCacheOg(kata);
      if (ogSelesai >= ogTotal && !selesaiDipanggil) {
        selesaiDipanggil = true;
        if (onAllDone) onAllDone();
      }
    }

    function ambilBerikut() {
      if (seq !== cariUrut || signal.aborted) return;
      if (idx >= items.length) return;
      var item = items[idx++];
      var pageUrl = urlAman(item.url);
      if (!pageUrl) {
        tandaiSelesai();
        ambilBerikut();
        return;
      }

      if (Object.prototype.hasOwnProperty.call(cacheOg, pageUrl)) {
        var cached = cacheOg[pageUrl];
        if (cached) {
          muatSatuGambar(kata, item, cached, seq, function () {
            tandaiSelesai();
          });
        } else {
          tandaiSelesai();
        }
        ambilBerikut();
        return;
      }

      fetch("/api/og?url=" + encodeURIComponent(pageUrl), {
        headers: { "X-Requested-With": "simple-brow" },
        signal: signal
      })
        .then(function (res) {
          if (!res.ok) return { image: null };
          return res.json();
        })
        .then(function (data) {
          if (seq !== cariUrut || signal.aborted) return;
          var found = (data && typeof data.image === "string" && data.image) ? data.image : null;
          cacheOg[pageUrl] = found;
          if (found) {
            muatSatuGambar(kata, item, found, seq, function () {
              tandaiSelesai();
            });
          } else {
            tandaiSelesai();
          }
        })
        .catch(function (err) {
          if (err && err.name === "AbortError") return;
          if (seq !== cariUrut) return;
          tandaiSelesai();
        })
        .then(function () {
          ambilBerikut();
        });
    }

    for (var w = 0; w < batas; w++) ambilBerikut();
  }

  // Kolom masonry responsif (2 kolom HP, 3–5 kolom tablet/desktop/ultrawide), gambar transparan otomatis hitam/putih
  function halamanGambar(h, kata) {
    if (pesanError) {
      var errDiv = el("div");
      errDiv.append(el("font", pesanError, { size: "2", color: "#c0c0c0" }));
      h.append(errDiv);
      return;
    }

    var info = el("div");
    info.append(el("font", galeri.length + " results for \"" + kata + "\"", { size: "2", color: "#c0c0c0" }));

    if (!galeri.length) {
      h.append(info);
      return;
    }

    var totalLebar = lebarWadah();
    var jmlKolom = jumlahKolomGambar(totalLebar);
    var gap = 8;
    var lebarKolom = Math.floor((totalLebar - gap * (jmlKolom - 1)) / jmlKolom);
    var t = tabel();
    var tr = t.insertRow();
    var kolom = [];
    var panjang = [];

    for (var ci = 0; ci < jmlKolom; ci++) {
      if (ci > 0) tr.insertCell().width = gap;
      var selKolom = tr.insertCell();
      selKolom.vAlign = "top";
      selKolom.width = lebarKolom;
      kolom.push(selKolom);
      panjang.push(0);
    }

    galeri.forEach(function (g) {
      var safeSrc = urlAman(g.src);
      if (!safeSrc) return;
      var k = 0;
      for (var m = 1; m < panjang.length; m++) {
        if (panjang[m] < panjang[k]) k = m;   // isi kolom yang paling pendek
      }
      var tinggiImg = Math.round(lebarKolom * g.rasio);

      var kotakImg = el("div");
      kotakImg.style.position = "relative";
      kotakImg.style.width = lebarKolom + "px";
      kotakImg.style.height = tinggiImg + "px";
      if (g.transparan) {
        kotakImg.style.background = g.gelap ? "#ffffff" : "#000000";
      }

      var a = el("a", "", { href: safeSrc, target: "_blank", rel: "noopener noreferrer" });
      a.style.display = "block";
      a.style.width = lebarKolom + "px";
      a.style.height = tinggiImg + "px";
      g.img.width = lebarKolom;
      g.img.height = tinggiImg;
      g.img.style.display = "block";
      g.img.style.width = lebarKolom + "px";
      g.img.style.height = tinggiImg + "px";
      g.img.style.objectFit = g.transparan ? "contain" : "cover";
      a.append(g.img);

      var badge = el("div", g.w + "×" + g.h, { class: "no-select" });
      badge.style.position = "absolute";
      badge.style.top = "0";
      badge.style.right = "0";
      badge.style.background = "rgba(43, 43, 43, 0.85)";
      badge.style.color = "#e8e8e8";
      badge.style.fontSize = "11px";
      badge.style.fontFamily = "arial";
      badge.style.lineHeight = "14px";
      badge.style.padding = "2px 5px";
      badge.style.pointerEvents = "none";

      kotakImg.append(a, badge);

      var nama = el("div");
      nama.style.maxWidth = lebarKolom + "px";
      nama.style.wordBreak = "break-word";
      nama.append(el("font", g.judul, { size: "2" }));
      kolom[k].append(kotakImg, nama, el("br"));
      panjang[k] += g.rasio;
    });
    h.append(info, el("br"), t);
  }

  /* ---------- menggambar halaman ---------- */

  function pasangHeader(tujuan) {
    var atas = $("atas");
    atas.textContent = "";
    tutupMenu = tutupSaran = null;

    var linkLogo = el("a", "", { href: "#", "aria-label": "home" });
    linkLogo.style.display = "inline-block";
    linkLogo.append(logo(160));
    linkLogo.onclick = function (e) {
      e.preventDefault();
      buka("");
    };
    headerLogoSlot = linkLogo;

    var judulApp = el("div");
    judulApp.append(linkLogo);
    atas.append(judulApp);

    var huruf = Math.max(16, Math.min(72, Math.floor((Math.min(680, lebarWadah()) - 76) / 9)));
    var hasilBaris = barisCari(atas, huruf, tujuan, "search or type site", "left");
    headerInput = hasilBaris.input;

    var nav = el("div");
    atas.append(nav, el("hr", "", { color: "#505050", size: "1", noshade: "" }));
    nav.append(menu());
    headerNav = nav;
    headerAktif = true;
  }

  function renderIsi() {
    var tujuan = jejak[posisi];
    var h = $("halaman");
    h.textContent = "";

    if (tujuan === "#setting") {
      halamanSetting(h);
    } else if (sedangCari) {
      var kotak = tabel({ width: "100%", height: Math.max(160, window.innerHeight - 180) });
      var sel = kotak.insertRow().insertCell();
      sel.align = "center";
      sel.append(spinnerM3());
      h.append(kotak);
    } else if (mode === "image") {
      halamanGambar(h, tujuan);
    } else {
      halamanCari(h, tujuan);
    }
  }

  function gambar(paksaHeader) {
    var tujuan = jejak[posisi];
    var atas = $("atas"), h = $("halaman");

    if (!tujuan) {
      atas.textContent = "";
      h.textContent = "";
      tutupMenu = tutupSaran = null;
      headerAktif = false;
      headerLogoSlot = headerInput = headerKepala = headerNav = null;
      halamanBeranda(h);
      return;
    }

    if (paksaHeader || !headerAktif) {
      pasangHeader(tujuan);
    } else {
      if (headerInput && headerInput.value !== tujuan) headerInput.value = tujuan;
      if (headerKepala) headerKepala.tulisan.textContent = mode;
    }

    renderIsi();
  }

  // Proteksi dasar sisi klien: blokir klik kanan, drag, cetak, dan pintasan devtools/save/source
  document.addEventListener("contextmenu", function (e) {
    e.preventDefault();
  });
  document.addEventListener("dragstart", function (e) {
    e.preventDefault();
  });
  document.addEventListener("keydown", function (e) {
    var key = (e.key || "").toLowerCase();
    var mod = e.ctrlKey || e.metaKey;
    var blockDevtools =
      e.key === "F12" ||
      (mod && e.shiftKey && (key === "i" || key === "j" || key === "c" || key === "k")) ||
      (e.metaKey && e.altKey && (key === "i" || key === "j" || key === "c" || key === "u"));
    var blockSourceOrSave = mod && (key === "u" || key === "s" || key === "p");
    if (blockDevtools || blockSourceOrSave) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);

  // Mengetuk di luar menutup dropdown dan daftar saran
  document.addEventListener("click", function (e) {
    if (tutupMenu) tutupMenu(e.target);
    if (tutupSaran) tutupSaran(e.target);
  });

  // Gambar ulang saat lebar berubah atau layar diputar, agar keyboard hp tidak tertutup
  var lebarLayar = window.innerWidth, tunda = 0;
  function tanganiResize() {
    clearTimeout(tunda);
    tunda = setTimeout(function () {
      if (window.innerWidth === lebarLayar) return;
      lebarLayar = window.innerWidth;
      gambar(true);
    }, 100);
  }
  window.addEventListener("resize", tanganiResize);
  window.addEventListener("orientationchange", tanganiResize);

  sinkronTabFavicon();
  new Image().src = ambilLogoUrl();   // logo dimuat sekali di awal
  if (ambilBacksoundUrl()) putarBacksound(ambilBacksoundUrl(), ambilBacksoundVol());
  gambar(true);
}
