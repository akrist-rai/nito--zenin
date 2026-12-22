/* Nito Zenin docs: copy buttons, scroll-spy, search, halftone art, live allocator. No dependencies. */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  /* ---- mobile menu */
  var menu = $(".menu"), side = $(".side");
  if (menu && side) menu.addEventListener("click", function () { side.classList.toggle("open"); });
  document.addEventListener("click", function (e) {
    if (side && side.classList.contains("open") && !side.contains(e.target) && e.target !== menu) side.classList.remove("open");
  });

  /* ---- copy buttons */
  $$(".code > header button").forEach(function (b) {
    b.addEventListener("click", function () {
      var pre = b.closest(".code").querySelector("pre");
      var text = $$(".line", pre).map(function (l) { return l.textContent; }).join("\n");
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () {
        b.textContent = "Copied"; setTimeout(function () { b.textContent = "Copy"; }, 1400);
      }, function () { b.textContent = "Select"; });
    });
  });

  /* ---- scroll-spy for the right-hand table of contents */
  var links = $$(".toc a");
  if (links.length && "IntersectionObserver" in window) {
    var map = {};
    links.forEach(function (a) { map[a.getAttribute("href").slice(1)] = a; });
    var heads = $$(".doc h2[id], .doc h3[id]");
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          links.forEach(function (a) { a.classList.remove("on"); });
          var a = map[en.target.id]; if (a) a.classList.add("on");
        }
      });
    }, { rootMargin: "-70px 0px -72% 0px" });
    heads.forEach(function (h) { io.observe(h); });
  }

  /* ---- search (⌘K / Ctrl-K or "/") */
  var modal = $(".modal"), input = modal && $("input", modal), list = modal && $("ul", modal), sel = 0, hits = [];
  function render(q) {
    var idx = window.NZ_INDEX || [];
    q = (q || "").trim().toLowerCase();
    hits = (q ? idx.map(function (e) {
      var hay = (e.t + " " + e.h + " " + e.x).toLowerCase(), score = 0;
      q.split(/\s+/).forEach(function (w) {
        if (e.t.toLowerCase().indexOf(w) > -1) score += 8;
        if (e.h.toLowerCase().indexOf(w) > -1) score += 4;
        if (hay.indexOf(w) > -1) score += 1; else score -= 50;
      });
      return { e: e, s: score };
    }).filter(function (r) { return r.s > 0; }).sort(function (a, b) { return b.s - a.s; }).map(function (r) { return r.e; }) : idx).slice(0, 8);
    sel = 0;
    list.innerHTML = hits.map(function (e, i) {
      return '<li><a href="' + e.u + '" class="' + (i === 0 ? "sel" : "") + '"><b>' + e.t + '</b><span>' + e.s + " · " + (e.x || "").slice(0, 110) + "</span></a></li>";
    }).join("") || '<li><a><b>No match</b><span>Try a module name, an endpoint or a metric.</span></a></li>';
  }
  function openSearch() { if (!modal) return; modal.classList.add("open"); input.value = ""; render(""); input.focus(); }
  function closeSearch() { modal && modal.classList.remove("open"); }
  $$(".search").forEach(function (b) { b.addEventListener("click", openSearch); });
  if (modal) {
    modal.addEventListener("click", function (e) { if (e.target === modal) closeSearch(); });
    input.addEventListener("input", function () { render(input.value); });
    input.addEventListener("keydown", function (e) {
      var as = $$("a", list);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault(); as[sel] && as[sel].classList.remove("sel");
        sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + as.length) % as.length; as[sel].classList.add("sel"); as[sel].scrollIntoView({ block: "nearest" });
      } else if (e.key === "Enter" && as[sel]) { window.location = as[sel].getAttribute("href"); }
    });
  }
  document.addEventListener("keydown", function (e) {
    if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !/INPUT|TEXTAREA/.test(document.activeElement.tagName))) { e.preventDefault(); openSearch(); }
    if (e.key === "Escape") closeSearch();
  });

  /* ---- halftone art: a street network, congestion blobs, ordered (Bayer 8x8) dither */
  var BAYER = (function () {
    var m = [[0, 2], [3, 1]];
    while (m.length < 8) {
      var n = m.length, o = [];
      for (var y = 0; y < n * 2; y++) { o[y] = []; for (var x = 0; x < n * 2; x++) { o[y][x] = 4 * m[y % n][x % n] + [[0, 2], [3, 1]][(y / n) | 0][(x / n) | 0]; } }
      m = o;
    }
    return m;
  })();
  function rng(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  window.NZ_halftone = function (canvas, opt) {
    opt = opt || {};
    var scale = opt.scale || 3, seed = opt.seed || 7, W = Math.max(40, Math.ceil(canvas.clientWidth / scale)), H = Math.max(24, Math.ceil(canvas.clientHeight / scale));
    canvas.width = W; canvas.height = H;
    var g = canvas.getContext("2d"), img = g.createImageData(W, H), r = rng(seed);
    var vx = [], hy = [], x = -10, y = -10;
    while (x < W + 10) { vx.push(x); x += 14 + r() * 26; }
    while (y < H + 10) { hy.push(y); y += 12 + r() * 22; }
    var ph = [r() * 6.28, r() * 6.28], blobs = [];
    for (var i = 0; i < (opt.blobs || 4); i++) blobs.push({ x: r() * W, y: r() * H, s: 26 + r() * 46, a: .6 + r() * .6 });
    var diag = [];
    for (i = 0; i < 3; i++) diag.push({ a: r() * W, b: r() * H, t: (r() - .5) * 1.6 });
    var base = opt.base || [127, 127, 255], hot = opt.hot || [255, 255, 255], boost = opt.boost || 1;
    for (var py = 0; py < H; py++) for (var px = 0; px < W; px++) {
      var wx = px + 5 * Math.sin(py * .045 + ph[0]), wy = py + 5 * Math.sin(px * .04 + ph[1]);
      var dmin = 99, k;
      for (k = 0; k < vx.length; k++) { var d = Math.abs(wx - vx[k]); if (d < dmin) dmin = d; }
      for (k = 0; k < hy.length; k++) { var d2 = Math.abs(wy - hy[k]); if (d2 < dmin) dmin = d2; }
      for (k = 0; k < diag.length; k++) { var q = diag[k], d3 = Math.abs((py - q.b) - q.t * (px - q.a)) / Math.sqrt(1 + q.t * q.t); if (d3 < dmin) dmin = d3 * .8; }
      var street = Math.exp(-(dmin * dmin) / 2.2);
      var heat = 0;
      for (k = 0; k < blobs.length; k++) { var bx = px - blobs[k].x, by = py - blobs[k].y; heat += blobs[k].a * Math.exp(-(bx * bx + by * by) / (2 * blobs[k].s * blobs[k].s)); }
      var v = (street * (.35 + .75 * Math.min(1, heat)) + .1 * Math.min(1, heat)) * boost;
      var on = v > BAYER[py & 7][px & 7] / 64 + .05, o = (py * W + px) * 4;
      if (on) {
        var hotk = Math.min(1, heat * 1.1), c = [0, 1, 2].map(function (z) { return base[z] + (hot[z] - base[z]) * hotk; });
        img.data[o] = c[0]; img.data[o + 1] = c[1]; img.data[o + 2] = c[2]; img.data[o + 3] = 235;
      }
    }
    g.putImageData(img, 0, 0);
  };
  $$("canvas[data-halftone]").forEach(function (c) {
    var o = {}; try { o = JSON.parse(c.getAttribute("data-halftone") || "{}"); } catch (e) {}
    var draw = function () { window.NZ_halftone(c, o); };
    draw(); var t; window.addEventListener("resize", function () { clearTimeout(t); t = setTimeout(draw, 150); });
  });

  /* ---- live allocator: a line-for-line port of controllers/coordination.py */
  function Link(s, c, b) { this.seconds = s; this.capacity = c; this.background = b || 0; this.residual = 0; this.caution = 0; }
  Link.prototype.time = function (added) { var load = this.background + this.residual + added; return this.seconds * (1 + .35 * Math.pow(load / this.capacity, 2)); };
  Link.prototype.marginal = function (added) { var trips = this.background + added; return (trips + 1) * this.time(added + 1) - trips * this.time(added); };
  window.NZ_allocate = function (links, batches, detour) {
    var counts = {}, loads = {}, overflow = 0, mx = 0, key;
    batches.forEach(function (b) { mx = Math.max(mx, b.trips); Object.keys(b.routes).forEach(function (n) { counts[n] = 0; }); });
    Object.keys(links).forEach(function (k) { loads[k] = 0; });
    function score(path) {
      var excess = 0, marginal = 0, eta = 0;
      path.forEach(function (k) {
        var r = links[k], added = loads[k], spare = r.capacity - r.background - r.residual - added;
        excess += Math.min(1, Math.max(0, 1 - spare)); eta += r.time(added + 1) + r.caution; marginal += r.marginal(added) + r.caution;
      });
      return [excess, marginal, eta];
    }
    for (var i = 0; i < mx; i++) batches.forEach(function (b) {
      if (i >= b.trips) return;
      var names = Object.keys(b.routes), sc = {}, lim = Infinity;
      names.forEach(function (n) { sc[n] = score(b.routes[n]); lim = Math.min(lim, sc[n][2]); });
      lim *= 1 + detour;
      var elig = names.filter(function (n) { return sc[n][2] <= lim; });
      elig.sort(function (a, c) { var x = sc[a], y = sc[c]; return (x[0] - y[0]) || (x[1] - y[1]) || (x[2] - y[2]) || (a < c ? -1 : 1); });
      var pick = elig[0]; counts[pick]++; b.routes[pick].forEach(function (k) { loads[k]++; }); overflow += sc[pick][0] > 0 ? 1 : 0;
    });
    return { counts: counts, loads: loads, overflow: overflow };
  };
  window.NZ_netSeconds = function (links, loads) { var s = 0; Object.keys(links).forEach(function (k) { s += (links[k].background + loads[k]) * links[k].time(loads[k]); }); return s; };

  var W = $("#alloc-widget");
  if (W) {
    var v = function (id) { return +$("#" + id, W).value; };
    var routes = function () { return [
      { trips: v("a-t1"), routes: { A: ["west", "J"], B: ["bypass"] } },
      { trips: v("a-t2"), routes: { D: ["east", "J"], E: ["bypass"] } }]; };
    var mk = function () { return { J: new Link(25, v("a-cap"), v("a-bg")), west: new Link(65, 35), east: new Link(75, 30), bypass: new Link(110, 30) }; };
    var run = function () {
      $$("output", W).forEach(function (o) { var i = $("#" + o.getAttribute("for"), W); o.textContent = i.id === "a-det" ? i.value + "%" : i.value; });
      var links = mk(), b = routes(), res = NZ_allocate(links, b, v("a-det") / 100);
      /* herd baseline: every trip of a group takes its best pre-dispatch route */
      var hl = {}, hb = routes();
      Object.keys(links).forEach(function (k) { hl[k] = 0; });
      hb.forEach(function (g) {
        var best = null, bt = Infinity;
        Object.keys(g.routes).forEach(function (n) { var t = 0; g.routes[n].forEach(function (k) { t += links[k].time(1); }); if (t < bt) { bt = t; best = n; } });
        g.routes[best].forEach(function (k) { hl[k] += g.trips; });
      });
      var hs = NZ_netSeconds(links, hl), cs = NZ_netSeconds(links, res.loads);
      var rows = "";
      ["A", "B", "D", "E"].forEach(function (n) { rows += "<tr><td>" + n + "</td><td class='num'>" + res.counts[n] + "</td></tr>"; });
      var J = links.J, free = Math.max(0, J.capacity - J.background), jl = res.loads.J;
      var pct = Math.min(100, (J.background + jl) / J.capacity * 100), bgp = J.background / J.capacity * 100;
      $("#a-out", W).innerHTML =
        "<table><thead><tr><th>Route</th><th class='num'>Trips</th></tr></thead><tbody>" + rows + "</tbody></table>" +
        "<p style='margin:14px 0 4px;font:500 11px var(--nz-font-mono);letter-spacing:.1em;text-transform:uppercase'>Junction J load: " + (J.background + jl) + " of " + J.capacity + " trips" + (jl + J.background > J.capacity ? " (over)" : "") + "</p>" +
        "<div class='bar'><i class='" + (jl + J.background > J.capacity ? "over" : "") + "' style='width:" + pct + "%'></i><b style='left:" + Math.min(100, bgp) + "%' title='background'></b></div>" +
        "<p style='margin:16px 0 0;font-size:14px'><b>" + (cs / 60).toFixed(1) + "</b> vehicle-minutes coordinated vs <b>" + (hs / 60).toFixed(1) + "</b> when each group takes its fastest route: <b>" + (100 * (hs - cs) / hs).toFixed(1) + "%</b> less. Overflow trips: <b>" + res.overflow + "</b>.</p>";
    };
    $$("input", W).forEach(function (i) { i.addEventListener("input", run); }); run();
  }
})();
