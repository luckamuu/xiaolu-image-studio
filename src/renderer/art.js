/* Decorative SVG artwork, extracted from the approved design prototype. */
(function () {
  'use strict';
const escapeHTML = (value = '') => String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const seeded = seed => {
    let a = seed >>> 0;
    return () => {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  /* ============================================================
     Demo artwork — self-contained SVG, no external images/network.
     The four styles are deliberately variations on one scene so the
     "continue editing" version chain reads clearly in this prototype.
     ============================================================ */
  const ART_META = {
    original: {
      title: '雾湾清晨',
      prompt: ''
    },
    v1: {
      title: '暮色电影感',
      prompt: '把灯塔海岸改成黄金时刻的电影画面：暖橙色夕阳、薄雾、柔和的逆光，保留灯塔和礁石构图。',
      specs: '3:2 · 2K · 1 张',
      duration: '12.8 s'
    },
    v2: {
      title: '蓝调时刻',
      prompt: '把时间改到蓝调时刻：深蓝天空、一轮清冷满月、灯塔与小屋亮起暖光，保留礁石和构图。',
      specs: '3:2 · 2K · 1 张',
      duration: '14.1 s'
    },
    v3: {
      title: '极光之夜',
      prompt: '保留灯塔与礁石的位置，改成极光之夜：深蓝天空、翡翠绿与紫色极光，灯塔光束点亮，海面微光，电影感构图。',
      specs: '3:2 · 2K · 1 张',
      duration: '18.4 s'
    },
    v4: {
      title: '初雪灯塔',
      prompt: '改成粉紫色的初雪清晨：屋顶、灯塔和礁石覆上一层薄雪，雪花缓缓飘落，保留灯塔的暖光与现有构图。',
      specs: '3:2 · 2K · 1 张',
      duration: '20.6 s'
    }
  };

  const ART_STYLES = {
    original: {
      seed: 11,
      sky: ['#42566b', '#8fa2ae', '#e6c7ad'], haze: '#efd4ba',
      orb: { x: 846, y: 306, r: 74, color: '#fff3dd', glow: '#ffd5a8', glowOpacity: .42, craters: false },
      stars: 0, starColor: '#fff5e8', aurora: null, clouds: { color: '#f4d7c1', opacity: .22 },
      beam: 0, beamColor: '#ffe2b1',
      sea: ['#95a7b2', '#2f4558'], wave: '#e4edf1',
      land: ['#61716d', '#22343b'], landHi: '#91a096', grass: '#536f60', accentTree: '#2e4c43',
      foreground: '#1c2b33', body: '#f0e9de', shade: '#a9a79d', stripe: '#b96e63', roof: '#3d4956',
      lamp: '#e3c790', lampGlowColor: '#ffdca8', lampGlow: .2, snow: false, boat: true, grain: .16
    },
    v1: {
      seed: 23,
      sky: ['#24345b', '#9f5d73', '#f7b379'], haze: '#ffb377',
      orb: { x: 850, y: 316, r: 96, color: '#ffe7bd', glow: '#ff9e64', glowOpacity: .62, craters: false },
      stars: 18, starColor: '#fff2e0', aurora: null, clouds: { color: '#ffc3ab', opacity: .28 },
      beam: .24, beamColor: '#ffd59d',
      sea: ['#c07c7d', '#23344f'], wave: '#ffd0b5',
      land: ['#41364d', '#181b2d'], landHi: '#765663', grass: '#4a3d53', accentTree: '#2c273e',
      foreground: '#111423', body: '#f5e7d7', shade: '#aa8f8b', stripe: '#bf5d58', roof: '#2c2c45',
      lamp: '#ffe0a0', lampGlowColor: '#ffc36e', lampGlow: .9, snow: false, boat: true, grain: .19
    },
    v2: {
      seed: 37,
      sky: ['#06152b', '#123c63', '#3e819e'], haze: '#63aec2',
      orb: { x: 842, y: 240, r: 100, color: '#e8f6ff', glow: '#7bc5ff', glowOpacity: .34, craters: true },
      stars: 70, starColor: '#e6f1ff', aurora: null, clouds: { color: '#a7d8ee', opacity: .13 },
      beam: .54, beamColor: '#ffe2a4',
      sea: ['#17506f', '#051529'], wave: '#9bdaec',
      land: ['#1c374a', '#071522'], landHi: '#345d77', grass: '#1e4d50', accentTree: '#0d2a32',
      foreground: '#040d18', body: '#e6edf5', shade: '#6f819d', stripe: '#bf5d58', roof: '#132841',
      lamp: '#ffe2a0', lampGlowColor: '#ffc766', lampGlow: 1, snow: false, boat: true, grain: .2
    },
    v3: {
      seed: 53,
      sky: ['#020a19', '#062039', '#123e52'], haze: '#1d5c63',
      orb: { x: 889, y: 214, r: 62, color: '#ecf8ff', glow: '#9ebcff', glowOpacity: .32, craters: true },
      stars: 100, starColor: '#e9f5ff',
      aurora: { colors: ['#57ffb4', '#2ad7d5', '#738cff', '#b35dff'] },
      clouds: null,
      beam: .62, beamColor: '#ffe3a6',
      sea: ['#0c3c49', '#03111e'], wave: '#82d8c7',
      land: ['#132e40', '#04101c'], landHi: '#2b5a68', grass: '#174b45', accentTree: '#0a2e2d',
      foreground: '#020910', body: '#e3edf3', shade: '#647f95', stripe: '#bd5d5b', roof: '#112740',
      lamp: '#ffe4a6', lampGlowColor: '#ffcb69', lampGlow: 1, snow: false, boat: true, grain: .2
    },
    v4: {
      seed: 71,
      sky: ['#3d4670', '#9985b5', '#f4bdb2'], haze: '#ffd5c7',
      orb: { x: 846, y: 277, r: 78, color: '#fff3e6', glow: '#ffc3b3', glowOpacity: .45, craters: false },
      stars: 26, starColor: '#fff5f4', aurora: null, clouds: { color: '#ffd7d5', opacity: .24 },
      beam: .3, beamColor: '#ffe3b3',
      sea: ['#7b88a8', '#22314c'], wave: '#e7ebf7',
      land: ['#4a4b68', '#1c2238'], landHi: '#87839f', grass: '#6f7693', accentTree: '#343a56',
      foreground: '#131529', body: '#eef0f7', shade: '#8a8ea9', stripe: '#aa5960', roof: '#2a3652',
      lamp: '#ffe7ad', lampGlowColor: '#ffcb7e', lampGlow: .85, snow: true, boat: false, grain: .18
    }
  };

  let artSeq = 0;

  function artMarkup(key, label) {
    const c = ART_STYLES[key] || ART_STYLES.original;
    const meta = ART_META[key] || ART_META.original;
    const uid = 'a' + (++artSeq);
    const g = name => `${uid}-${name}`;
    const orb = c.orb;
    const snowColor = '#f3f7ff';

    /* stars */
    let stars = '';
    if (c.stars > 0) {
      const starRnd = seeded(c.seed + 101);
      for (let i = 0; i < c.stars; i++) {
        const sx = 10 + starRnd() * 1180;
        const sy = 16 + starRnd() * 432;
        const sr = .45 + Math.pow(starRnd(), 2) * 1.65;
        const op = (.22 + starRnd() * .62).toFixed(2);
        const dx = sx - orb.x, dy = sy - orb.y;
        if (Math.sqrt(dx * dx + dy * dy) < orb.r * 1.32) continue;
        if (i % 11 === 0 && sx < 1090) {
          stars += `<path d="M${(sx - sr * 3).toFixed(1)} ${sy.toFixed(1)}h${(sr * 6).toFixed(1)}M${sx.toFixed(1)} ${(sy - sr * 3).toFixed(1)}v${(sr * 6).toFixed(1)}" fill="none" stroke="#fff" stroke-opacity="${op}" stroke-width=".9" stroke-linecap="round"/>`;
        } else {
          stars += `<circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${sr.toFixed(2)}" fill="${c.starColor}" opacity="${op}"/>`;
        }
      }
    }

    /* aurora */
    let aurora = '';
    if (c.aurora) {
      aurora = `
        <g filter="url(#${g('auroraBlur')})" style="mix-blend-mode:screen" opacity=".92">
          <path d="M -80 200 C 130 4 300 188 524 92 C 712 10 822 55 1020 132 L 1020 200 C 824 116 712 112 558 168 C 322 260 160 98 -80 282 Z" fill="url(#${g('aurB')})" opacity=".55"/>
          <path d="M 590 -65 C 710 88 805 108 937 184 C 1048 246 1174 259 1310 178 L 1310 310 C 1112 374 984 330 870 254 C 758 178 692 138 590 -10 Z" fill="url(#${g('aurV')})" opacity=".72"/>
          <path d="M -120 306 C 80 78 250 300 484 148 C 684 -2 854 122 1320 58 L 1320 186 C 936 220 706 92 526 224 C 298 392 90 194 -120 420 Z" fill="url(#${g('aurA')})" opacity=".88"/>
        </g>
        <g fill="none" stroke-linecap="round" style="mix-blend-mode:screen">
          <path d="M -30 318 C 118 138 278 292 500 169 C 696 54 874 142 1270 93" stroke="url(#${g('aurCore')})" stroke-width="3.6" filter="url(#${g('blur4')})" opacity=".82"/>
          <path d="M 640 12 C 728 98 793 140 909 193 C 1040 251 1166 268 1270 212" stroke="url(#${g('aurCore')})" stroke-width="2.3" filter="url(#${g('blur4')})" opacity=".58"/>
          <path d="M -30 318 C 118 138 278 292 500 169" stroke="url(#${g('aurCore')})" stroke-width="8" filter="url(#${g('blur12')})" opacity=".34"/>
        </g>`;
    }

    /* clouds */
    let clouds = '';
    if (c.clouds) {
      const cc = c.clouds.color;
      clouds = `
        <g opacity="${c.clouds.opacity}" fill="${cc}" filter="url(#${g('blur12')})">
          <ellipse cx="270" cy="356" rx="265" ry="24" transform="rotate(-3 270 356)" opacity=".65"/>
          <ellipse cx="650" cy="408" rx="310" ry="24" transform="rotate(2 650 408)" opacity=".8"/>
          <ellipse cx="1030" cy="348" rx="255" ry="20" transform="rotate(-4 1030 348)" opacity=".7"/>
          <ellipse cx="510" cy="478" rx="430" ry="20" opacity=".9"/>
          <ellipse cx="940" cy="495" rx="350" ry="17" opacity=".85"/>
          <path d="M 480 370 C 650 348 760 383 940 360" fill="none" stroke="${cc}" stroke-width="14" stroke-linecap="round" opacity=".5"/>
          <path d="M 760 443 C 880 430 995 439 1125 421" fill="none" stroke="${cc}" stroke-width="11" stroke-linecap="round" opacity=".35"/>
        </g>`;
    }

    let craters = '';
    if (orb.craters) {
      craters = `<g clip-path="url(#${g('orbClip')})" fill="#6e8eae" opacity=".22">
        <circle cx="${orb.x - orb.r * .24}" cy="${orb.y - orb.r * .18}" r="${orb.r * .17}"/>
        <circle cx="${orb.x + orb.r * .28}" cy="${orb.y + orb.r * .12}" r="${orb.r * .11}"/>
        <circle cx="${orb.x - orb.r * .05}" cy="${orb.y + orb.r * .38}" r="${orb.r * .085}"/>
        <circle cx="${orb.x + orb.r * .12}" cy="${orb.y - orb.r * .42}" r="${orb.r * .06}"/>
        <ellipse cx="${orb.x - orb.r * .42}" cy="${orb.y + orb.r * .17}" rx="${orb.r * .09}" ry="${orb.r * .05}" fill="#c9e7ff" opacity=".65"/>
      </g>`;
    }

    /* lighthouse beam + lamp halo */
    let beams = '';
    if (c.lampGlow > 0) {
      beams += `<circle cx="412" cy="269" r="122" fill="url(#${g('lampHalo')})" style="mix-blend-mode:screen" opacity="${c.lampGlow}"/>`;
    }
    if (c.beam > 0) {
      beams += `
        <g style="mix-blend-mode:screen" filter="url(#${g('blur12')})" opacity="${c.beam}">
          <path d="M 412 269 L 1235 126 L 1235 414 Z" fill="url(#${g('beamR')})"/>
          <path d="M 412 269 L -40 138 L -40 404 Z" fill="url(#${g('beamL')})"/>
        </g>
        <g style="mix-blend-mode:screen" filter="url(#${g('blur4')})" opacity="${Math.min(1, c.beam + .15)}">
          <path d="M 412 269 L 1235 248 L 1235 292 Z" fill="url(#${g('beamR')})" opacity=".78"/>
          <path d="M 412 269 L -40 252 L -40 292 Z" fill="url(#${g('beamL')})" opacity=".58"/>
        </g>`;
    }

    /* sea: orb reflection */
    let orbShimmer = '';
    {
      const rnd = seeded(c.seed + 19);
      for (let i = 0; i < 15; i++) {
        const sy = 544 + i * 15.2;
        const wobble = .8 + Math.sin(i * 2.35 + .6) * .17;
        const rx = Math.max(5, orb.r * (.5 + i * .06) * wobble);
        const shift = Math.sin(i * 1.46 + rnd() * 2) * orb.r * .075;
        const op = Math.max(.022, .31 - i * .019);
        orbShimmer += `<ellipse cx="${(orb.x + shift).toFixed(1)}" cy="${sy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${Math.max(1.1, 3.2 - i * .13).toFixed(1)}" fill="${orb.glow}" opacity="${op.toFixed(3)}"/>`;
      }
    }

    /* sea: warm lamp reflection + wave linework */
    let lampReflection = '';
    if (c.beam > .15) {
      const rnd = seeded(c.seed + 33);
      for (let i = 0; i < 11; i++) {
        const sy = 548 + i * 17.5;
        const rx = (5 + i * 2.6) * (.72 + rnd() * .55);
        const shift = (i % 2 ? 1 : -1) * (2 + i * .45);
        lampReflection += `<ellipse cx="${(412 + shift).toFixed(1)}" cy="${sy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${Math.max(1.1, 2.4 - i * .08).toFixed(1)}" fill="${c.lampGlowColor}" opacity="${Math.max(.025, .32 - i * .023).toFixed(3)}"/>`;
      }
      lampReflection = `<g style="mix-blend-mode:screen" filter="url(#${g('blur4')})">${lampReflection}</g>`;
    }

    let waveLines = '';
    for (let i = 0; i < 9; i++) {
      const wy = 557 + i * 26;
      const amp = 1.5 + i * .46;
      const d = `M -30 ${wy} C 100 ${(wy - amp).toFixed(1)} 180 ${(wy + amp).toFixed(1)} 310 ${wy} S 500 ${(wy - amp).toFixed(1)} 640 ${(wy + amp * .4).toFixed(1)} S 850 ${(wy + amp).toFixed(1)} 980 ${wy} S 1150 ${(wy - amp).toFixed(1)} 1230 ${(wy + amp * .2).toFixed(1)}`;
      waveLines += `<path d="${d}" fill="none" stroke="${c.wave}" stroke-opacity="${(.05 + i * .012).toFixed(3)}" stroke-width="${(1 + i * .08).toFixed(2)}" stroke-linecap="round"/>`;
    }

    /* tiny sailboat on the horizon */
    let boat = '';
    if (c.boat) {
      boat = `<g opacity=".8">
        <path d="M -20 -2 L 1 -3 L -1 -31 Z" fill="${c.foreground}" opacity=".82"/>
        <path d="M 3 -2 L 22 0 L 3 -39 Z" fill="${c.foreground}" opacity=".94"/>
        <path d="M -4 -2 L 20 -1 L 14 6 L -11 8 Z" fill="${c.foreground}"/>
        <path d="M 3 -39 L 1 -3" fill="none" stroke="${c.foreground}" stroke-width="1.5"/>
        <ellipse cx="3" cy="12" rx="27" ry="2.5" fill="${c.wave}" opacity=".28"/>
      </g>`;
      boat = `<g transform="translate(936 533)">${boat}</g>`;
    }

    /* cliff, cottage, lighthouse, trees */
    const cliffPath = 'M 210 657 C 252 627 280 604 294 576 C 307 548 316 515 330 493 C 354 477 392 481 425 478 C 462 475 497 478 530 493 C 544 518 542 545 562 565 C 586 589 624 612 673 659 Z';
    const grassPath = 'M 321 493 C 351 478 391 483 424 479 C 463 474 501 478 535 495 C 507 505 470 502 436 508 C 397 505 355 508 321 493 Z';
    const towerPath = 'M 381 295 L 445 295 L 458 487 Q 413 497 368 487 Z';

    const tree = (x, y, scale) => `<g transform="translate(${x} ${y}) scale(${scale})">
      <rect x="-2" y="-18" width="4" height="20" rx="1.2" fill="${c.foreground}" opacity=".82"/>
      <path d="M 0 -63 L -15 -38 L -7 -39 L -20 -19 L -8 -21 L -23 2 L 23 2 L 8 -21 L 20 -19 L 7 -39 L 15 -38 Z" fill="${c.accentTree}"/>
      <path d="M 0 -63 L -8 -47 L -1 -49 L 7 -45 Z" fill="${c.landHi}" opacity=".3"/>
      ${c.snow ? `<path d="M -15 -38 L 15 -38 M -20 -19 L 20 -19" fill="none" stroke="${snowColor}" stroke-width="3.1" stroke-linecap="round" opacity=".82"/>` : ''}
    </g>`;

    let snowOnGround = '';
    if (c.snow) {
      snowOnGround = `
        <path d="M 326 493 C 354 480 391 484 424 481 C 462 477 500 480 531 495 C 502 503 469 499 437 505 C 402 502 362 507 326 493 Z" fill="${snowColor}" opacity=".8"/>
        <path d="M 300 563 C 315 566 326 574 336 581 C 322 585 307 581 294 575 Z" fill="${snowColor}" opacity=".52"/>`;
    }

    let island = `
      <g aria-hidden="true">
        <ellipse cx="452" cy="656" rx="242" ry="19" fill="${c.foreground}" opacity=".34" filter="url(#${g('blur8')})"/>
        <path d="${cliffPath}" fill="url(#${g('land')})"/>
        <path d="M 330 493 C 352 507 358 543 346 585 C 334 617 302 636 270 650 C 292 614 308 557 330 493 Z" fill="${c.landHi}" opacity=".34"/>
        <path d="M 501 489 C 480 516 481 552 500 584 C 522 610 559 627 584 644 C 552 608 541 564 530 493 Z" fill="${c.landHi}" opacity=".18"/>
        <path d="M 393 510 C 371 536 383 574 350 614 M 459 508 C 471 540 449 573 478 606 M 523 527 C 518 562 545 594 556 618" fill="none" stroke="${c.foreground}" stroke-width="1.6" stroke-linecap="round" opacity=".28"/>
        <path d="${grassPath}" fill="${c.grass}"/>
        <path d="M 323 497 C 354 484 391 487 423 484" fill="none" stroke="${c.wave}" stroke-opacity=".13" stroke-width="1.4" stroke-linecap="round"/>
        ${snowOnGround}

        <!-- keeper's cottage -->
        <g>
          <ellipse cx="498" cy="490" rx="40" ry="5" fill="${c.foreground}" opacity=".25"/>
          <rect x="512" y="421" width="7" height="21" rx="1.5" fill="${c.shade}"/>
          <rect x="466" y="448" width="59" height="42" rx="2" fill="url(#${g('body')})"/>
          <path d="M 459 450 L 496 422 L 536 450 Z" fill="${c.roof}"/>
          <rect x="487" y="460" width="15" height="17" rx="2" fill="${c.lamp}"/>
          <path d="M 494.5 460v17M 487 468.5h15" fill="none" stroke="${c.roof}" stroke-width="1.2" opacity=".58"/>
          <path d="M 513 472v18h-10v-18a5 5 0 0 1 10 0Z" fill="${c.foreground}" opacity=".55"/>
          <path d="M 488 448h16" fill="none" stroke="${c.shade}" stroke-opacity=".45" stroke-width="4"/>
        </g>

        <!-- lighthouse -->
        <g>
          <ellipse cx="412" cy="489" rx="45" ry="6" fill="${c.foreground}" opacity=".28"/>
          <path d="${towerPath}" fill="url(#${g('body')})"/>
          <g clip-path="url(#${g('towerClip')})">
            <rect x="356" y="343" width="112" height="29" fill="${c.stripe}"/>
            <rect x="356" y="406" width="112" height="31" fill="${c.stripe}"/>
            <rect x="356" y="473" width="112" height="23" fill="${c.stripe}" opacity=".92"/>
            <rect x="350" y="290" width="120" height="212" fill="url(#${g('towerShade')})"/>
          </g>
          <path d="M 382 297 Q 413 301 444 297" fill="none" stroke="${c.shade}" stroke-opacity=".55" stroke-width="1.2"/>
          <rect x="380" y="275" width="64" height="2.7" rx="1.3" fill="${c.roof}"/>
          <path d="M 384 277v10M 394 277v10M 404 277v10M 414 277v10M 424 277v10M 434 277v10M 444 277v10" fill="none" stroke="${c.roof}" stroke-width="1.9" stroke-linecap="round" opacity=".85"/>
          <rect x="389" y="280" width="46" height="2" rx="1" fill="${c.roof}" opacity=".7"/>
          <rect x="371" y="287" width="82" height="8" rx="3" fill="${c.roof}"/>
          <path d="M 382 295 Q 412 299 443 295" fill="none" stroke="${c.shade}" stroke-opacity=".45" stroke-width="1.1"/>
          <rect x="394" y="252" width="37" height="36" rx="4" fill="${c.lamp}"/>
          <rect x="399" y="255" width="10" height="29" rx="2" fill="#fff" opacity=".3"/>
          <path d="M 407 253v34M 418 253v34M 395 270h35" fill="none" stroke="${c.roof}" stroke-width="1.7" opacity=".6"/>
          <path d="M 386 289h53" fill="none" stroke="${c.roof}" stroke-width="3" stroke-linecap="round" opacity=".5"/>
          <path d="M 383 253 Q 396 228 412 214 Q 428 229 441 253 Q 412 245 383 253 Z" fill="${c.roof}"/>
          <path d="M 398 233 Q 406 222 412 216" fill="none" stroke="#fff" stroke-opacity=".15" stroke-width="2" stroke-linecap="round"/>
          <circle cx="412" cy="213" r="3.2" fill="${c.roof}"/>
          <path d="M 412 208v5" fill="none" stroke="${c.roof}" stroke-width="2" stroke-linecap="round"/>
          <rect x="404" y="369" width="11" height="18" rx="5.5" fill="${c.roof}" opacity=".86"/>
          <rect x="404" y="436" width="11" height="18" rx="5.5" fill="${c.roof}" opacity=".86"/>
          <path d="M 405 485v-21a7 7 0 0 1 14 0v21Z" fill="${c.roof}" opacity=".9"/>
          <circle cx="412" cy="269" r="49" fill="url(#${g('lampCore')})" style="mix-blend-mode:screen" opacity="${c.lampGlow}"/>
        </g>

        <!-- pines -->
        ${tree(298, 494, .6)}
        ${tree(318, 495, 1)}
      </g>`;

    /* snow dressing on top of structures */
    let snowDetails = '';
    if (c.snow) {
      snowDetails = `
        <g aria-hidden="true">
          <path d="M 388 247 Q 399 232 412 219 Q 424 232 436 247 Q 425 241 412 236 Q 400 241 388 247 Z" fill="${snowColor}" opacity=".93"/>
          <path d="M 383 252 Q 412 246 441 252 L 439 256 Q 412 251 385 256 Z" fill="${snowColor}" opacity=".92"/>
          <path d="M 374 276 Q 412 271 450 276 L 449 280 Q 412 276 375 280 Z" fill="${snowColor}" opacity=".92"/>
          <rect x="372" y="286" width="80" height="4.4" rx="2.2" fill="${snowColor}" opacity=".9"/>
          <path d="M 461 448 L 496 421 L 534 448 Q 516 444 495 449 Q 477 445 461 448 Z" fill="${snowColor}" opacity=".93"/>
          <path d="M 514 421 Q 516 417 520 419 L 520 425 L 512 424 Z" fill="${snowColor}" opacity=".9"/>
          <path d="M 351 500 C 369 496 389 503 404 501 C 419 507 446 499 462 502 C 482 506 495 507 511 504 L 478 517 C 444 520 412 514 385 518 C 371 513 358 509 351 500 Z" fill="${snowColor}" opacity=".86"/>
          <path d="M 286 581 C 298 579 311 584 320 593 C 306 594 292 589 281 585 Z" fill="${snowColor}" opacity=".38"/>
          <path d="M 478 551 C 494 551 504 559 514 569 C 500 571 487 564 474 558 Z" fill="${snowColor}" opacity=".36"/>
          <path d="M 555 595 C 567 596 579 601 588 608 C 575 611 563 606 551 602 Z" fill="${snowColor}" opacity=".3"/>
        </g>`;
    }

    /* snowflakes */
    let snowflakes = '';
    if (c.snow) {
      const snowRnd = seeded(c.seed + 901);
      for (let i = 0; i < 86; i++) {
        const fx = 8 + snowRnd() * 1184;
        const fy = 12 + snowRnd() * 750;
        const fr = .7 + snowRnd() * 2.2;
        const fo = (.25 + snowRnd() * .58).toFixed(2);
        snowflakes += `<circle cx="${fx.toFixed(1)}" cy="${fy.toFixed(1)}" r="${fr.toFixed(2)}" fill="#fff" opacity="${fo}"/>`;
      }
    }

    /* dark foreground + reeds */
    let foreground = `
      <g aria-hidden="true">
        <g fill="${c.foreground}">
          <path d="M 0 684 C 66 666 140 665 198 686 C 250 706 300 736 350 800 L 0 800 Z"/>
          <path d="M 1200 718 C 1118 699 1052 713 992 753 C 957 777 939 792 927 800 L 1200 800 Z" opacity=".97"/>
        </g>
        <g fill="none" stroke="${c.foreground}" stroke-linecap="round" opacity=".92">
          <path d="M 163 699 C 151 676 150 656 161 631" stroke-width="2.2"/>
          <path d="M 171 702 C 176 671 188 646 205 627" stroke-width="1.7"/>
          <path d="M 153 702 C 142 690 134 676 130 659" stroke-width="1.5"/>
          <path d="M 181 706 C 191 684 204 667 222 653" stroke-width="1.25"/>
          <path d="M 147 707 C 130 699 117 686 108 672" stroke-width="1.35"/>
        </g>
      </g>`;
    if (c.snow) {
      foreground += `<g aria-hidden="true">
        <path d="M 0 684 C 66 666 140 665 198 686 C 140 676 68 678 0 696 Z" fill="${snowColor}" opacity=".7"/>
        <path d="M 1200 718 C 1118 699 1052 713 992 753 C 1045 718 1110 706 1200 724 Z" fill="${snowColor}" opacity=".48"/>
      </g>`;
    }

    const auroraDefs = c.aurora ? `
      <linearGradient id="${g('aurA')}" x1="0" y1="0" x2="1" y2=".18">
        <stop offset="0" stop-color="${c.aurora.colors[0]}" stop-opacity=".02"/>
        <stop offset=".2" stop-color="${c.aurora.colors[0]}"/>
        <stop offset=".5" stop-color="${c.aurora.colors[1]}"/>
        <stop offset=".78" stop-color="${c.aurora.colors[2]}"/>
        <stop offset="1" stop-color="${c.aurora.colors[3]}" stop-opacity=".12"/>
      </linearGradient>
      <linearGradient id="${g('aurB')}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="${c.aurora.colors[0]}" stop-opacity=".02"/>
        <stop offset=".28" stop-color="${c.aurora.colors[0]}" stop-opacity=".75"/>
        <stop offset=".6" stop-color="${c.aurora.colors[1]}"/>
        <stop offset=".84" stop-color="${c.aurora.colors[2]}"/>
        <stop offset="1" stop-color="${c.aurora.colors[3]}" stop-opacity=".12"/>
      </linearGradient>
      <linearGradient id="${g('aurV')}" x1="0" y1="0" x2="1" y2=".25">
        <stop offset="0" stop-color="${c.aurora.colors[2]}" stop-opacity=".08"/>
        <stop offset=".3" stop-color="${c.aurora.colors[2]}"/>
        <stop offset=".62" stop-color="${c.aurora.colors[3]}"/>
        <stop offset=".86" stop-color="${c.aurora.colors[3]}" stop-opacity=".72"/>
        <stop offset="1" stop-color="${c.aurora.colors[0]}" stop-opacity=".1"/>
      </linearGradient>
      <linearGradient id="${g('aurCore')}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="${c.aurora.colors[0]}" stop-opacity=".04"/>
        <stop offset=".25" stop-color="${c.aurora.colors[0]}"/>
        <stop offset=".55" stop-color="${c.aurora.colors[1]}"/>
        <stop offset=".8" stop-color="${c.aurora.colors[2]}"/>
        <stop offset="1" stop-color="${c.aurora.colors[3]}" stop-opacity=".16"/>
      </linearGradient>` : '';

    const beamDefs = c.beam > 0 ? `
      <linearGradient id="${g('beamR')}" gradientUnits="userSpaceOnUse" x1="412" y1="270" x2="1235" y2="270">
        <stop offset="0" stop-color="${c.beamColor}" stop-opacity=".92"/>
        <stop offset=".22" stop-color="${c.beamColor}" stop-opacity=".5"/>
        <stop offset=".62" stop-color="${c.beamColor}" stop-opacity=".15"/>
        <stop offset="1" stop-color="${c.beamColor}" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="${g('beamL')}" gradientUnits="userSpaceOnUse" x1="412" y1="270" x2="-40" y2="270">
        <stop offset="0" stop-color="${c.beamColor}" stop-opacity=".9"/>
        <stop offset=".24" stop-color="${c.beamColor}" stop-opacity=".44"/>
        <stop offset=".65" stop-color="${c.beamColor}" stop-opacity=".11"/>
        <stop offset="1" stop-color="${c.beamColor}" stop-opacity="0"/>
      </linearGradient>` : '';

    const defs = `
      <linearGradient id="${g('sky')}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${c.sky[0]}"/>
        <stop offset=".55" stop-color="${c.sky[1]}"/>
        <stop offset="1" stop-color="${c.sky[2]}"/>
      </linearGradient>
      <radialGradient id="${g('haze')}" cx=".5" cy=".5" r=".5">
        <stop offset="0" stop-color="${c.haze}" stop-opacity=".66"/>
        <stop offset=".48" stop-color="${c.haze}" stop-opacity=".28"/>
        <stop offset="1" stop-color="${c.haze}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="${g('orbGlow')}" cx=".5" cy=".5" r=".5">
        <stop offset="0" stop-color="${orb.glow}" stop-opacity="${orb.glowOpacity}"/>
        <stop offset=".42" stop-color="${orb.glow}" stop-opacity="${(orb.glowOpacity * .42).toFixed(3)}"/>
        <stop offset="1" stop-color="${orb.glow}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="${g('orbFill')}" cx=".35" cy=".3" r=".82">
        <stop offset="0" stop-color="#fff" stop-opacity=".32"/>
        <stop offset=".34" stop-color="${orb.color}"/>
        <stop offset="1" stop-color="${orb.color}"/>
      </radialGradient>
      <clipPath id="${g('orbClip')}"><circle cx="${orb.x}" cy="${orb.y}" r="${orb.r}"/></clipPath>
      <radialGradient id="${g('lampHalo')}" cx=".5" cy=".5" r=".5">
        <stop offset="0" stop-color="${c.lampGlowColor}" stop-opacity=".8"/>
        <stop offset=".24" stop-color="${c.lampGlowColor}" stop-opacity=".46"/>
        <stop offset=".6" stop-color="${c.lampGlowColor}" stop-opacity=".14"/>
        <stop offset="1" stop-color="${c.lampGlowColor}" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="${g('lampCore')}" cx=".5" cy=".5" r=".5">
        <stop offset="0" stop-color="#fff9df" stop-opacity=".92"/>
        <stop offset=".25" stop-color="${c.lamp}" stop-opacity=".6"/>
        <stop offset="1" stop-color="${c.lamp}" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="${g('sea')}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${c.sea[0]}"/>
        <stop offset="1" stop-color="${c.sea[1]}"/>
      </linearGradient>
      <linearGradient id="${g('land')}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="${c.land[0]}"/>
        <stop offset=".42" stop-color="${c.land[0]}"/>
        <stop offset="1" stop-color="${c.land[1]}"/>
      </linearGradient>
      <linearGradient id="${g('body')}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="${c.body}"/>
        <stop offset=".34" stop-color="${c.body}"/>
        <stop offset=".57" stop-color="${c.body}"/>
        <stop offset="1" stop-color="${c.shade}"/>
      </linearGradient>
      <linearGradient id="${g('towerShade')}" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#000" stop-opacity=".06"/>
        <stop offset=".27" stop-color="#000" stop-opacity="0"/>
        <stop offset=".62" stop-color="#000" stop-opacity="0"/>
        <stop offset="1" stop-color="#000" stop-opacity=".25"/>
      </linearGradient>
      <clipPath id="${g('towerClip')}"><path d="${towerPath}"/></clipPath>
      <radialGradient id="${g('vignette')}" cx=".5" cy=".47" r=".78">
        <stop offset=".5" stop-color="#010611" stop-opacity="0"/>
        <stop offset=".8" stop-color="#010611" stop-opacity=".1"/>
        <stop offset="1" stop-color="#010611" stop-opacity=".46"/>
      </radialGradient>
      <filter id="${g('blur4')}" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="4"/></filter>
      <filter id="${g('blur8')}" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="8"/></filter>
      <filter id="${g('blur12')}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="12"/></filter>
      <filter id="${g('auroraBlur')}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="22"/></filter>
      <filter id="${g('grain')}" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="${c.seed}" stitchTiles="stitch" result="noise"/>
        <feColorMatrix in="noise" type="saturate" values="0"/>
      </filter>
      ${auroraDefs}
      ${beamDefs}`;

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 800" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${escapeHTML(label || meta.title)}">
      ${defs}
      <rect width="1200" height="800" fill="url(#${g('sky')})"/>
      <ellipse cx="600" cy="526" rx="790" ry="185" fill="url(#${g('haze')})"/>
      ${stars}
      ${aurora}
      <g>
        <circle cx="${orb.x}" cy="${orb.y}" r="${orb.r * 2.42}" fill="url(#${g('orbGlow')})"/>
        <circle cx="${orb.x}" cy="${orb.y}" r="${orb.r}" fill="url(#${g('orbFill')})"/>
        <circle cx="${orb.x}" cy="${orb.y}" r="${orb.r}" fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="1.4"/>
        ${craters}
        <ellipse cx="${orb.x - orb.r * .3}" cy="${orb.y - orb.r * .34}" rx="${orb.r * .36}" ry="${orb.r * .19}" fill="#fff" opacity=".1" transform="rotate(-24 ${orb.x - orb.r * .3} ${orb.y - orb.r * .34})"/>
      </g>
      ${clouds}
      ${beams}
      <rect x="0" y="536" width="1200" height="264" fill="url(#${g('sea')})"/>
      <path d="M 0 536 H 1200" fill="none" stroke="${c.wave}" stroke-opacity=".32" stroke-width="1.4"/>
      <ellipse cx="600" cy="538" rx="620" ry="12" fill="${c.haze}" opacity=".12" filter="url(#${g('blur8')})"/>
      <g style="mix-blend-mode:screen">${orbShimmer}</g>
      ${lampReflection}
      ${waveLines}
      <path d="M 0 537 L 0 521 C 61 515 115 514 172 525 C 197 530 224 533 258 537 Z" fill="${c.land[0]}" opacity=".34"/>
      <path d="M 1000 537 C 1046 526 1100 523 1150 527 C 1177 529 1192 533 1200 535 L 1200 537 Z" fill="${c.land[0]}" opacity=".24"/>
      <g filter="url(#${g('blur4')})" opacity=".46">${boat}</g>
      ${island}
      ${snowDetails}
      ${snowflakes}
      ${foreground}
      <rect width="1200" height="800" fill="url(#${g('vignette')})"/>
      <rect width="1200" height="800" filter="url(#${g('grain')})" opacity="${c.grain}" style="mix-blend-mode:soft-light"/>
    </svg>`;
  }
  window.HuijingArt = { markup: artMarkup, meta: ART_META };
})();
