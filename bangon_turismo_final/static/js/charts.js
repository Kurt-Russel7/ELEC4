/* Bangon Turismo - chart helpers (Plotly.js).
   Each page passes data from Flask as JSON and calls one of these functions.
   Every chart uses the same HTML hover card (see "Hover card" below) instead of Plotly's own label. */
const BT = (function () {
  const COLORS = {
    selected: '#4a86e8',
    benchmark: '#e0287c',
    grid: '#eef0f5',
    text: '#6b7286',
    covid: 'rgba(224, 40, 124, 0.07)',
    band: 'rgba(224, 40, 124, 0.14)',
    status: { 'Fully Recovered': '#22a565', 'Partially Recovered': '#a95ce0', 'Lagging': '#e0407e' },
    muted: '#c9c9d3',
  };
  const STATUS_CLASS = { 'Fully Recovered': 'healthy', 'Partially Recovered': 'warning', 'Lagging': 'critical' };
  // One colour per category, in the fixed category order, shared by every chart so a category
  // keeps its colour everywhere. Order checked with the dataviz palette validator (light surface),
  // including the pie's wrap-around pair (slot 7 next to slot 1).
  const CAT_COLORS = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#6a4ce2', '#008a17'];
  const UNIT = '₱ million';
  const FONT = { family: 'Inter, system-ui, Segoe UI, Arial, sans-serif', size: 11, color: COLORS.text };
  const CONFIG = { displayModeBar: false, responsive: true };
  // Zoomable charts: drag to zoom, scroll wheel, 1Y/3Y/5Y/All buttons, range slider, double-click to reset
  const ZOOM_CONFIG = {
    displayModeBar: 'hover', displaylogo: false, responsive: true, scrollZoom: true,
    modeBarButtonsToRemove: ['select2d', 'lasso2d', 'autoScale2d'],
    toImageButtonOptions: { format: 'png', scale: 2 },
  };
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  // ---------------------------------------------------------------- formatting
  function fmt(v) {                       // compact: 4.10M, 812.5K
    if (v === null || v === undefined) return '';
    const a = Math.abs(v);
    if (a >= 1e6) return (v / 1e6).toFixed(2) + 'M';
    if (a >= 1e3) return (v / 1e3).toFixed(1) + 'K';
    return v.toFixed(0);
  }
  function num(v, d) {                    // full: 4,103,405
    if (v === null || v === undefined || isNaN(v)) return '–';
    return Number(v).toLocaleString('en-US', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  }
  function signed(v, d) { return (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d === undefined ? 1 : d) + '%'; }
  function monthLabel(x) {                // '2021-03-01' -> 'Mar 2021'
    const s = String(x);
    if (/^\d{4}$/.test(s)) return s;
    const m = s.match(/^(\d{4})-(\d{2})/);
    return m ? MONTHS[parseInt(m[2], 10) - 1] + ' ' + m[1] : s;
  }
  function inCovid(x) {
    const s = String(x);
    if (/^\d{4}$/.test(s)) { const y = +s; return y >= 2020 && y <= 2022; }
    return s >= '2020-03' && s < '2023-01';
  }
  function esc(s) {
    return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
  }

  // ---------------------------------------------------------------- hover card
  // One floating card shared by every chart. card({title, swatch, rows:[{color, name, value, dash, sub, tag}], foot})
  const tip = (function () {
    let node = null;
    function el() {
      if (!node) {
        node = document.createElement('div');
        node.className = 'bt-tip';
        node.setAttribute('role', 'tooltip');
        document.body.appendChild(node);
      }
      return node;
    }
    function move(x, y) {
      const n = el();
      const w = n.offsetWidth, h = n.offsetHeight, pad = 14;
      let left = x + pad, top = y + pad;
      if (left + w > window.innerWidth - 8) left = x - w - pad;
      if (top + h > window.innerHeight - 8) top = y - h - pad;
      n.style.transform = 'translate(' + Math.max(8, left) + 'px,' + Math.max(8, top) + 'px)';
    }
    function show(html, x, y) { const n = el(); n.innerHTML = html; n.classList.add('show'); move(x, y); }
    function hide() { if (node) node.classList.remove('show'); }
    window.addEventListener('scroll', hide, { passive: true });
    return { show: show, move: move, hide: hide };
  })();

  function card(o) {
    let h = '<div class="tt-title">';
    if (o.swatch) h += '<span class="tt-dot" style="background:' + o.swatch + '"></span>';
    h += esc(o.title) + '</div>';
    if (o.rows && o.rows.length) {
      h += '<div class="tt-rows">';
      o.rows.forEach(function (r) {
        h += '<div class="tt-row' + (r.strong ? ' is-strong' : '') + '">';
        if (r.color) h += '<span class="tt-key' + (r.dash ? ' is-dash' : '') + (r.band ? ' is-band' : '') +
                          '" style="--c:' + r.color + '"></span>';
        h += '<span class="tt-name">' + esc(r.name) + '</span>';
        h += '<span class="tt-val">' + (r.tag ? '<span class="status ' + r.tag + '">' + esc(r.value) + '</span>' : esc(r.value)) +
             (r.sub ? '<small>' + esc(r.sub) + '</small>' : '') + '</span>';
        h += '</div>';
      });
      h += '</div>';
    }
    if (o.foot) h += '<div class="tt-foot">' + esc(o.foot) + '</div>';
    return h;
  }

  // Wire a Plotly chart to the card. build(points) returns card HTML, or null to hide.
  function attach(gd, build) {
    gd = typeof gd === 'string' ? document.getElementById(gd) : gd;
    if (!gd || !gd.on) return;
    gd.classList.add('bt-tip-chart');                 // CSS hides Plotly's own hover label
    let last = { x: 0, y: 0 };
    gd.addEventListener('mousemove', function (e) { last = { x: e.clientX, y: e.clientY }; tip.move(e.clientX, e.clientY); });
    gd.addEventListener('mouseleave', tip.hide);
    gd.on('plotly_hover', function (ev) {
      let pts = ev.points || [];
      // In "same x" hover, a trace with no data at the hovered month still reports its nearest
      // point (e.g. the Actual line's last month while hovering 2027). Keep only the points that
      // sit exactly on the hovered month/year.
      if (gd.layout.hovermode === 'x' && pts.length && ev.xvals && ev.xvals.length) {
        const toNum = function (v) { return typeof v === 'number' ? v : Date.parse(v); };
        const target = toNum(ev.xvals[0]);
        let best = pts[0];
        pts.forEach(function (p) { if (Math.abs(toNum(p.x) - target) < Math.abs(toNum(best.x) - target)) best = p; });
        pts = pts.filter(function (p) { return toNum(p.x) === toNum(best.x); });
      }
      const html = build(pts);
      if (!html) { tip.hide(); return; }
      const e = ev.event || {};
      tip.show(html, e.clientX || last.x, e.clientY || last.y);
    });
    gd.on('plotly_unhover', tip.hide);
  }

  // Same card for plain HTML elements (e.g. heatmap cells). build(element) returns card HTML.
  function bindTips(selector, build) {
    document.querySelectorAll(selector).forEach(function (cell) {
      cell.addEventListener('mouseenter', function (e) { tip.show(build(cell), e.clientX, e.clientY); });
      cell.addEventListener('mousemove', function (e) { tip.move(e.clientX, e.clientY); });
      cell.addEventListener('mouseleave', tip.hide);
    });
  }

  // ---------------------------------------------------------------- shared layout
  function zoomable(layout) {
    layout.dragmode = 'zoom';
    layout.modebar = { bgcolor: 'rgba(0,0,0,0)', color: '#6b6b76', activecolor: '#4169e1' };
    layout.margin = Object.assign({}, layout.margin, { t: 44, b: 24 });
    layout.xaxis = Object.assign({}, layout.xaxis, {
      rangeslider: { visible: true, thickness: 0.07, bgcolor: '#f4f4f8', bordercolor: COLORS.grid, borderwidth: 1 },
      rangeselector: {
        x: 0, y: 1.12, bgcolor: '#f4f4f8', activecolor: '#dfe6fb', font: { size: 11 },
        buttons: [
          { count: 1, label: '1Y', step: 'year', stepmode: 'backward' },
          { count: 3, label: '3Y', step: 'year', stepmode: 'backward' },
          { count: 5, label: '5Y', step: 'year', stepmode: 'backward' },
          { step: 'all', label: 'All' },
        ],
      },
    });
    layout.yaxis = Object.assign({}, layout.yaxis, { fixedrange: true });
    return layout;
  }
  // Zoom/pan only changes the time range; refit the y axis to whatever is visible so nothing is cut off
  function fitYOnZoom(id) {
    const el = document.getElementById(id);
    el.on('plotly_relayout', function (ev) {
      const keys = Object.keys(ev);
      if (keys.some(function (k) { return k.indexOf('yaxis') === 0; })) return;
      if (ev['xaxis.autorange']) { Plotly.relayout(el, { 'yaxis.autorange': true }); return; }
      let lo = ev['xaxis.range[0]'], hi = ev['xaxis.range[1]'];
      if (ev['xaxis.range']) { lo = ev['xaxis.range'][0]; hi = ev['xaxis.range'][1]; }
      if (lo === undefined || hi === undefined) return;
      const t0 = new Date(lo).getTime(), t1 = new Date(hi).getTime();
      let mn = Infinity, mx = -Infinity;
      el.data.forEach(function (tr) {
        if (!tr.y || !tr.x) return;
        tr.x.forEach(function (x, i) {
          const t = new Date(x).getTime(), v = tr.y[i];
          if (t >= t0 && t <= t1 && v !== null && v !== undefined) { mn = Math.min(mn, v); mx = Math.max(mx, v); }
        });
      });
      if (!isFinite(mn)) return;
      const pad = (mx - mn) * 0.15 || mx * 0.1;
      Plotly.relayout(el, { 'yaxis.range': [Math.max(0, mn - pad), mx + pad] });
    });
  }

  // a light dotted crosshair that follows the hovered month/year
  const SPIKES = { showspikes: true, spikemode: 'across', spikesnap: 'data', spikethickness: 1,
                   spikedash: 'dot', spikecolor: '#a9b1c6' };

  function baseLayout(extra) {
    return Object.assign({
      font: FONT,
      margin: { l: 56, r: 48, t: 10, b: 32 },
      paper_bgcolor: 'rgba(0,0,0,0)',
      plot_bgcolor: 'rgba(0,0,0,0)',
      showlegend: false,
      hovermode: 'x', hoverdistance: -1, spikedistance: -1,
      xaxis: Object.assign({ gridcolor: COLORS.grid, zeroline: false, linecolor: COLORS.grid }, SPIKES),
      yaxis: { gridcolor: COLORS.grid, zeroline: false, separatethousands: true, tickformat: '~s' },
    }, extra || {});
  }

  function covidShape(isYears) {
    return {
      type: 'rect', xref: 'x', yref: 'paper', y0: 0, y1: 1, line: { width: 0 },
      fillcolor: COLORS.covid, layer: 'below',
      x0: isYears ? 2019.5 : '2020-03-01', x1: isYears ? 2022.5 : '2022-12-31',
    };
  }

  function splitMarker() {
    return {
      shapes: [{ type: 'line', xref: 'x', yref: 'paper', x0: '2023-01-01', x1: '2023-01-01', y0: 0, y1: 1,
                 line: { color: '#9a9aa6', width: 1 } }],
      annotations: [{ x: '2023-01-01', y: 0.02, xref: 'x', yref: 'paper', text: 'Test starts',
                      showarrow: false, xanchor: 'left', font: { size: 10, color: '#7a7a86' } }],
    };
  }

  function endLabel(x, y, color, text, yshift) {
    return { x: x, y: y, text: text, showarrow: false, xanchor: 'left', xshift: 6, yshift: yshift || 0,
             font: { size: 11, color: color } };
  }

  // ---------------------------------------------------------------- charts

  // Small trend line inside a KPI card
  function sparkline(id, x, y, opts) {
    const el = document.getElementById(id);
    if (!el || !y.length) return;
    const dark = opts && opts.onDark;
    const lc = dark ? '#ffffff' : COLORS.selected;
    Plotly.newPlot(el, [{
      x: x, y: y, type: 'scatter', mode: 'lines', line: { color: lc, width: 2.2, shape: 'spline' },
      fill: 'tozeroy', fillcolor: dark ? 'rgba(255, 255, 255, 0.16)' : 'rgba(74, 134, 232, 0.12)',
    }, {
      x: [x[x.length - 1]], y: [y[y.length - 1]], mode: 'markers',
      marker: { color: lc, size: 7, line: { color: dark ? 'rgba(255,255,255,0.4)' : '#fff', width: 3 } },
      hoverinfo: 'skip',
    }], {
      margin: { l: 0, r: 4, t: 4, b: 0 }, paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
      showlegend: false, xaxis: Object.assign({ visible: false }, SPIKES, { spikecolor: dark ? 'rgba(255,255,255,0.6)' : SPIKES.spikecolor }),
      yaxis: { visible: false, rangemode: 'tozero' },
      font: FONT, hovermode: 'x', hoverdistance: -1, spikedistance: -1,
    }, CONFIG).then(function () {
      attach(el, function (pts) {
        const p = pts.filter(function (q) { return q.curveNumber === 0; })[0];
        if (!p) return null;
        const prev = p.pointIndex > 0 ? y[p.pointIndex - 1] : null;
        const rows = [{ name: 'Total expenditure', value: num(p.y), strong: true }];
        if (prev) rows.push({ name: 'Change from ' + x[p.pointIndex - 1], value: signed((p.y / prev - 1) * 100) });
        return card({ title: String(p.x), rows: rows, foot: UNIT + (inCovid(p.x) ? ' · COVID period' : '') });
      });
    });
  }

  // Selected category vs all categories. opts.names = {selected, benchmark}; opts.ref100 = indexed chart
  function compareChart(id, x, selected, benchmark, opts) {
    opts = opts || {};
    const names = Object.assign({ selected: 'Selected', benchmark: 'All categories' }, opts.names || {});
    const traces = [{
      x: x, y: selected, name: names.selected, type: 'scatter', mode: 'lines',
      line: { color: COLORS.selected, width: 2 },
    }];
    const ys = selected.concat(benchmark || []).filter(function (v) { return v !== null; });
    const span = Math.max.apply(null, ys) - Math.min.apply(null, ys) || 1;
    const lastS = selected[selected.length - 1];
    const lastB = benchmark ? benchmark[benchmark.length - 1] : null;
    // end labels: nudge apart when the two lines finish close together so they don't overprint
    const close = benchmark && Math.abs(lastS - lastB) < span * 0.07;
    const lab = function (v) { return opts.ref100 ? v.toFixed(0) : fmt(v); };
    const ann = [endLabel(x[x.length - 1], lastS, COLORS.selected, lab(lastS), close ? (lastS >= lastB ? 8 : -8) : 0)];
    if (benchmark) {
      traces.push({
        x: x, y: benchmark, name: names.benchmark, type: 'scatter', mode: 'lines',
        line: { color: COLORS.benchmark, width: 1.5 },
      });
      ann.push(endLabel(x[x.length - 1], lastB, COLORS.benchmark, lab(lastB), close ? (lastB > lastS ? 8 : -8) : 0));
    }
    const shapes = [];
    if (opts.covid) shapes.push(covidShape(false));
    if (opts.covidYears) shapes.push(covidShape(true));
    if (opts.ref100) {
      shapes.push({ type: 'line', xref: 'paper', x0: 0, x1: 1, y0: 100, y1: 100,
                    line: { color: '#9a9aa6', width: 1, dash: 'dot' } });
    }
    if (opts.testSplit && x.some(function (d) { return d >= '2023-01-01'; })) {
      const m = splitMarker();
      shapes.push.apply(shapes, m.shapes);
      ann.push.apply(ann, m.annotations);
    }
    const layout = baseLayout({ shapes: shapes, annotations: ann });
    layout.xaxis.range = [x[0], x[x.length - 1]];
    if (opts.ref100) layout.yaxis.tickformat = ',.0f';
    Plotly.newPlot(id, traces, layout, CONFIG).then(function () {
      attach(id, function (pts) {
        if (!pts.length) return null;
        const px = pts[0].x;
        const rows = pts.map(function (p) {
          const isSel = p.curveNumber === 0;
          return {
            color: isSel ? COLORS.selected : COLORS.benchmark,
            name: isSel ? names.selected : names.benchmark,
            value: opts.ref100 ? p.y.toFixed(1) : num(p.y),
            sub: opts.ref100 ? signed(p.y - 100, 0) + ' vs 2019' : null,
            strong: isSel,
          };
        });
        const foot = (opts.ref100 ? 'Index, 2019 = 100' : UNIT) + (inCovid(px) ? ' · COVID period' : '');
        return card({ title: monthLabel(px), rows: rows, foot: foot });
      });
    });
  }

  // Recovery rate bars coloured by status, with 80% and 100% thresholds
  function recoveryBars(id, cats, rates, status) {
    Plotly.newPlot(id, [{
      x: rates, y: cats, type: 'bar', orientation: 'h', customdata: status,
      marker: { color: status.map(function (s) { return COLORS.status[s]; }), cornerradius: 6 },
      text: rates.map(function (r) { return r.toFixed(1) + '%'; }), textposition: 'outside', cliponaxis: false,
    }], baseLayout({
      margin: { l: 170, r: 60, t: 10, b: 32 },
      // hover by row: the bar level with the cursor. ('closest' plus unlimited hover distance made
      // every bar tie, so the last one - Travel Agencies - always won.)
      hovermode: 'y', bargap: 0.42,
      xaxis: { gridcolor: COLORS.grid, zeroline: false, ticksuffix: '%', rangemode: 'tozero' },
      yaxis: { autorange: 'reversed', gridcolor: 'rgba(0,0,0,0)' },
      shapes: [80, 100].map(function (v) {
        return { type: 'line', yref: 'paper', y0: 0, y1: 1, x0: v, x1: v,
                 line: { color: '#9a9aa6', width: 1, dash: 'dash' } };
      }),
    }), CONFIG).then(function () {
      attach(id, function (pts) {
        const p = pts[0];
        if (!p) return null;
        return card({
          title: p.y, swatch: COLORS.status[p.customdata],
          rows: [
            { name: 'Recovery rate', value: p.x.toFixed(1) + '%', strong: true },
            { name: 'Status', value: p.customdata, tag: STATUS_CLASS[p.customdata] },
          ],
          foot: 'Expenditure compared with 2019',
        });
      });
    });
  }

  // One line per category, indexed to 2019 = 100, labelled at the end
  function indexLines(id, x, lines, opts) {
    opts = opts || {};
    const traces = [], ann = [];
    const showAll = lines.every(function (l) { return l.highlight; });
    // draw muted lines first so the highlighted one sits on top
    const order = lines.map(function (l, i) { return i; })
      .sort(function (a, b) { return lines[a].highlight - lines[b].highlight; });
    order.forEach(function (i) {
      const l = lines[i];
      const color = showAll ? CAT_COLORS[i % CAT_COLORS.length] : (l.highlight ? COLORS.selected : COLORS.muted);
      traces.push({ x: x, y: l.y, name: l.name, type: 'scatter', mode: 'lines',
                    line: { color: color, width: l.highlight && !showAll ? 2.4 : 1.6 } });
      if (l.highlight && !showAll) ann.push(endLabel(x[x.length - 1], l.y[l.y.length - 1], color, l.name));
    });
    Plotly.newPlot(id, traces, baseLayout({
      margin: { l: 48, r: showAll ? 16 : 150, t: 10, b: 32 },
      showlegend: showAll && !opts.noLegend,
      legend: { orientation: 'h', y: -0.15, font: { size: 10 } },
      xaxis: Object.assign({ gridcolor: COLORS.grid, zeroline: false, range: [x[0], x[x.length - 1]] }, SPIKES),
      yaxis: { gridcolor: COLORS.grid, zeroline: false, tickformat: ',.0f' },
      shapes: [covidShape(true), { type: 'line', xref: 'paper', x0: 0, x1: 1, y0: 100, y1: 100,
                                   line: { color: '#9a9aa6', width: 1, dash: 'dot' } }],
      annotations: ann,
    }), CONFIG).then(function (gd) {
      // one card per year listing every visible category, highest first
      attach(gd, function (pts) {
        if (!pts.length) return null;
        const rows = pts.filter(function (p) { return p.data.visible !== false && p.data.visible !== 'legendonly'; })
          .sort(function (a, b) { return b.y - a.y; })
          .map(function (p) {
            return { color: p.data.line.color, name: p.data.name, value: p.y.toFixed(1),
                     sub: signed(p.y - 100, 0), strong: !showAll && p.data.line.width > 2 };
          });
        if (!rows.length) return null;
        return card({ title: String(pts[0].x), rows: rows,
                      foot: 'Index, 2019 = 100' + (inCovid(pts[0].x) ? ' · COVID period' : '') });
      });
    });
  }

  // History + forecast with 95% band
  function forecastChart(id, d) {
    const lastX = d.hist_x[d.hist_x.length - 1], lastY = d.hist_y[d.hist_y.length - 1];
    const fx = [lastX].concat(d.fc_x), fy = [lastY].concat(d.fc_y);
    // label only each forecast year's peak and low month, so labels don't pile up
    const labels = { text: fy.map(function () { return ''; }), pos: fy.map(function () { return 'top center'; }) };
    const byYear = {};
    d.fc_x.forEach(function (x, i) { (byYear[String(x).slice(0, 4)] = byYear[String(x).slice(0, 4)] || []).push(i + 1); });
    Object.keys(byYear).forEach(function (yr) {
      const idx = byYear[yr];
      const hi = idx.reduce(function (a, b) { return fy[b] > fy[a] ? b : a; });
      const lo = idx.reduce(function (a, b) { return fy[b] < fy[a] ? b : a; });
      labels.text[hi] = fmt(fy[hi]); labels.pos[hi] = 'top center';
      labels.text[lo] = fmt(fy[lo]); labels.pos[lo] = 'bottom center';
    });
    const traces = [
      { x: d.fc_x.concat(d.fc_x.slice().reverse()), y: d.hi.concat(d.lo.slice().reverse()),
        fill: 'toself', fillcolor: COLORS.band, line: { width: 0 }, hoverinfo: 'skip', type: 'scatter' },
      { x: d.fc_x, y: d.hi, mode: 'lines', line: { width: 0 } },
      { x: d.fc_x, y: d.lo, mode: 'lines', line: { width: 0 } },
      { x: d.hist_x, y: d.hist_y, mode: 'lines', line: { color: COLORS.selected, width: 1.8 } },
      { x: fx, y: fy, mode: 'lines+markers+text', line: { color: COLORS.benchmark, width: 2 },
        marker: { color: COLORS.benchmark, size: 5 },
        text: labels.text, textposition: labels.pos,
        textfont: { size: 10, color: COLORS.benchmark }, cliponaxis: false },
    ];
    const layout = baseLayout({
      margin: { l: 56, r: 64, t: 10, b: 32 },
      shapes: [covidShape(false), { type: 'line', xref: 'x', yref: 'paper', x0: d.fc_x[0], x1: d.fc_x[0], y0: 0, y1: 1,
                                    line: { color: '#9a9aa6', width: 1 } }],
      annotations: [
        { x: d.fc_x[0], y: 0.98, xref: 'x', yref: 'paper', text: 'Forecast', showarrow: false, xanchor: 'left',
          xshift: 4, font: { size: 10, color: '#7a7a86' } },
      ],
    });
    Plotly.newPlot(id, traces, zoomable(layout), ZOOM_CONFIG).then(function () {
      fitYOnZoom(id);
      attach(id, function (pts) {
        if (!pts.length) return null;
        const by = {};
        pts.forEach(function (p) { by[p.curveNumber] = p.y; });
        const rows = [];
        const isActual = by[3] !== undefined;
        if (isActual) rows.push({ color: COLORS.selected, name: 'Actual', value: num(by[3]), strong: true });
        if (by[4] !== undefined && !isActual) rows.push({ color: COLORS.benchmark, name: 'Forecast', value: num(by[4]), strong: true });
        if (by[1] !== undefined && by[2] !== undefined && !isActual) {
          // 95% prediction interval: the range the actual value is expected to fall in
          rows.push({ color: COLORS.band, band: true, name: 'Upper 95%', value: num(by[1]) });
          rows.push({ color: COLORS.band, band: true, name: 'Lower 95%', value: num(by[2]),
                      sub: by[4] !== undefined ? '±' + ((by[1] - by[2]) / 2 / by[4] * 100).toFixed(0) + '%' : null });
        }
        if (!rows.length) return null;
        return card({ title: monthLabel(pts[0].x), rows: rows,
                      foot: UNIT + (isActual ? (inCovid(pts[0].x) ? ' · COVID period' : '') : ' · forecast') });
      });
    });
  }

  // Actual vs each model's predictions on the 2023-2025 test period
  function testChart(id, d) {
    const modelColors = { 'Linear Regression': '#e8913a', 'Polynomial Regression': '#a95ce0', 'SARIMA': COLORS.benchmark };
    const traces = [{ x: d.x, y: d.actual, name: 'Actual', mode: 'lines', line: { color: COLORS.selected, width: 2.4 } }];
    const ann = [endLabel(d.x[d.x.length - 1], d.actual[d.actual.length - 1], COLORS.selected, 'Actual')];
    Object.keys(d.preds).forEach(function (m) {
      const y = d.preds[m];
      traces.push({ x: d.x, y: y, name: m, mode: 'lines', line: { color: modelColors[m], width: 1.5, dash: 'dash' } });
      ann.push(endLabel(d.x[d.x.length - 1], y[y.length - 1], modelColors[m], m));
    });
    Plotly.newPlot(id, traces, zoomable(baseLayout({ margin: { l: 56, r: 150, t: 10, b: 32 }, annotations: ann })), ZOOM_CONFIG)
      .then(function (gd) {
        fitYOnZoom(id);
        attach(gd, function (pts) {
          if (!pts.length) return null;
          const actual = pts.filter(function (p) { return p.curveNumber === 0; })[0];
          const rows = pts.map(function (p) {
            const isA = p.curveNumber === 0;
            return { color: p.data.line.color, dash: !isA, name: p.data.name, value: num(p.y), strong: isA,
                     sub: !isA && actual ? signed((p.y / actual.y - 1) * 100) : null };
          });
          return card({ title: monthLabel(pts[0].x), rows: rows, foot: UNIT + ' · % = error vs actual' });
        });
      });
  }

  // Donut: each category's share of total expenditure in one year, plus an HTML legend/table
  function shareDonut(id, legendId, d) {
    const total = d.total;
    const pull = d.labels.map(function (l) { return d.highlight && l === d.highlight ? 0.07 : 0; });
    const colors = d.labels.map(function (l, i) { return CAT_COLORS[i % CAT_COLORS.length]; });
    // when one category is selected, the other slices fade (hex alpha 45%)
    const fills = colors.map(function (c, i) { return d.highlight && d.labels[i] !== d.highlight ? c + '73' : c; });
    Plotly.newPlot(id, [{
      type: 'pie', hole: 0.64, sort: false, direction: 'clockwise', rotation: 0,
      labels: d.labels, values: d.values, pull: pull,
      marker: { colors: fills, line: { color: '#ffffff', width: 2 } },
      textinfo: 'none',
    }], {
      font: FONT, margin: { l: 8, r: 8, t: 8, b: 8 }, showlegend: false,
      paper_bgcolor: 'rgba(0,0,0,0)', plot_bgcolor: 'rgba(0,0,0,0)',
      annotations: [
        { text: fmt(total), x: 0.5, y: 0.54, xref: 'paper', yref: 'paper', showarrow: false,
          font: { size: 22, color: '#1d2233', family: FONT.family } },
        { text: 'total, ' + d.year, x: 0.5, y: 0.42, xref: 'paper', yref: 'paper', showarrow: false,
          font: { size: 11, color: '#6b7286', family: FONT.family } },
      ],
    }, CONFIG).then(function (gd) {
      attach(gd, function (pts) {
        const p = pts[0];
        if (!p) return null;
        const i = p.pointNumber;
        return card({
          title: d.labels[i], swatch: colors[i],
          rows: [
            { name: 'Share of total', value: d.pct[i].toFixed(1) + '%', strong: true },
            { name: 'Expenditure', value: num(d.values[i]) },
          ],
          foot: UNIT + ' · ' + d.year,
        });
      });
    });

    // Legend doubles as a small table: swatch, name, share, value (largest first)
    const box = document.getElementById(legendId);
    if (!box) return;
    const order = d.labels.map(function (l, i) { return i; }).sort(function (a, b) { return d.values[b] - d.values[a]; });
    box.innerHTML = order.map(function (i) {
      const sel = d.highlight === d.labels[i] ? ' is-selected' : '';
      const dim = d.highlight && !sel ? ' is-dim' : '';
      return '<li class="share-row' + sel + dim + '">' +
        '<span class="share-swatch" style="background:' + colors[i] + '"></span>' +
        '<span class="share-name">' + esc(d.labels[i]) + '</span>' +
        '<span class="share-pct">' + d.pct[i].toFixed(1) + '%</span>' +
        '<span class="share-val">' + fmt(d.values[i]) + '</span></li>';
    }).join('');
  }

  return { shareDonut: shareDonut, sparkline: sparkline, compareChart: compareChart, recoveryBars: recoveryBars,
           indexLines: indexLines, forecastChart: forecastChart, testChart: testChart,
           card: card, bindTips: bindTips, signed: signed };
})();
