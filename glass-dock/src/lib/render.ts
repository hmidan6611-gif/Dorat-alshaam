import { bump, cl, eio, eo, lerp, seg, sm, spr } from "./math";
import { BASE, CLICKED, CLICKS, CX, DOCKY, DURATION, FALLOFF, GAP, LIFT, MAGNIFY, PAD, PATH } from "./timeline";

/** The pointer at moment t: eased in-out between the PATH keys */
function pointer(t: number): [number, number] {
  for (let i = 0; i < PATH.length - 1; i++) {
    const a = PATH[i],
      b = PATH[i + 1];
    if (t <= b[0]) {
      const k = eio((t - a[0]) / (b[0] - a[0]));
      return [lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
    }
  }
  return [PATH[0][1], PATH[0][2]];
}

/** render(t): sets every moving style for moment t (0 … 10 s, wrapped). A pure function of t. */
export function createRender(stage: HTMLElement) {
  const all = (p: string) => [...stage.querySelectorAll<HTMLElement>(`[data-part="${p}"]`)];
  const one = (p: string) => all(p)[0];
  const S = all("slot"),
    T = all("tip"),
    I = all("ico"),
    adots = all("run-dot");
  const dock = one("dock"),
    spec = one("spec"),
    refl = one("refl"),
    cur = one("cursor"),
    badge = one("badge");
  const fFront = one("f-front"),
    fP1 = one("f-p1"),
    fP2 = one("f-p2");
  const mBack = one("m-back"),
    mFront = one("m-front"),
    mFly = one("m-fly"),
    mDots = all("m-dot");
  const uSleeve = one("u-sleeve"),
    uDisc = one("u-disc"),
    eqb = all("eq-bar");

  return function render(t: number) {
    t = ((t % DURATION) + DURATION) % DURATION;
    const [px, py] = pointer(t);
    // hov: the pointer is over the dock (1.0 → 1.45 in, 8.95 → 9.4 out); dk: the dock is open
    const hov = seg(t, 1.0, 1.45) * (1 - seg(t, 8.95, 9.4));
    const dk = seg(t, 0.02, 0.55) * (1 - seg(t, 9.45, 9.95));
    const baseW = 5 * BASE + 4 * GAP;
    const x0 = CX - baseW / 2;
    const bc = S.map((_, i) => x0 + i * (BASE + GAP) + BASE / 2);
    // magnification: a Gaussian of each icon's rest centre against the pointer
    const sc = bc.map((c) => 1 + MAGNIFY * hov * Math.exp(-Math.pow((c - px) / FALLOFF, 2)));
    const W = sc.map((sv) => BASE * sv),
      tot = W.reduce((a, b) => a + b, 0) + 4 * GAP;
    let x = CX - tot / 2;
    const dockW = lerp(152, tot + 2 * PAD, eio(dk)),
      dockL = CX - dockW / 2;
    dock.style.width = dockW.toFixed(2) + "px";
    dock.style.transform = `translate(${dockL.toFixed(2)}px,${DOCKY}px)`;
    dock.style.opacity = (0.4 + 0.6 * seg(t, 0, 0.25) * (1 - seg(t, 9.75, 10))).toFixed(3);
    spec.style.background = `radial-gradient(200px 110px at ${(px - dockL).toFixed(1)}px 0px,rgba(255,255,255,${(0.95 * hov).toFixed(3)}),rgba(255,255,255,0))`;
    refl.style.width = (dockW * 0.8).toFixed(1) + "px";
    refl.style.transform = `translate(${(CX - dockW * 0.4).toFixed(1)}px,${DOCKY + 150}px)`;
    const baseY = DOCKY + 24 + BASE;
    S.forEach((el, i) => {
      const s = sc[i],
        w = W[i];
      const lift = (s - 1) * LIFT;
      // ki: the icon springs in (staggered 0.07 s); oi: it blurs out at the end, right to left
      const ki = t < 5 ? spr((t - 0.25 - i * 0.07) / 0.75, 9, 5.2) : 1,
        oi = seg(t, 9.1 + (4 - i) * 0.05, 9.45 + (4 - i) * 0.05),
        a = ki * (1 - oi);
      const ci = CLICKED.indexOf(i),
        press = ci >= 0 ? 1 - 0.1 * bump(t, CLICKS[ci] - 0.06, CLICKS[ci] + 0.22) : 1;
      const cxi = x + w / 2;
      el.style.transform = `translate(${lerp(CX - BASE / 2, x + (w - BASE) / 2, eio(dk)).toFixed(2)}px,${(baseY - BASE - lift + 22 * (1 - a)).toFixed(2)}px) scale(${Math.max(0.001, s * press * a).toFixed(4)})`;
      el.style.opacity = cl(a * 1.4).toFixed(3);
      el.style.filter = a < 0.98 ? `blur(${((1 - cl(a)) * 8).toFixed(2)}px)` : "none";
      // 3D tilt toward the cursor; Messages wiggles when its badge lands
      const rel = cl((px - cxi) / 110, -1, 1) * hov * Math.exp(-Math.pow((px - cxi) / 200, 2));
      const wig = i === 1 ? Math.sin((t - 5.4) * 30) * Math.exp(-(t - 5.4) * 5) * (t > 5.4 ? 1 : 0) * 8 : 0;
      I[i].style.transform = `rotateY(${(rel * 16).toFixed(2)}deg) rotateX(${(-5 * Math.abs(rel)).toFixed(2)}deg) rotate(${wig.toFixed(2)}deg)`;
      // the label over the icon nearest the pointer
      const near = sm((Math.exp(-Math.pow((cxi - px) / 70, 2)) - 0.3) / 0.5) * hov * (py < 900 ? 1 : 0);
      T[i].style.opacity = near.toFixed(3);
      T[i].style.visibility = near > 0.02 ? "visible" : "hidden";
      const tw = T[i].offsetWidth || 90;
      T[i].style.transform = `translate(${(cxi - tw / 2).toFixed(1)}px,${(baseY - BASE * s - lift - 58 - 8 * (1 - near)).toFixed(1)}px)`;
      // running-app dots
      const on = ci >= 0 ? seg(t, CLICKS[ci], CLICKS[ci] + 0.3) * (1 - seg(t, 9.0, 9.3)) : 0;
      adots[i].style.opacity = on.toFixed(3);
      adots[i].style.transform = `translate(${(cxi - 3).toFixed(1)}px,${(DOCKY + 138).toFixed(1)}px) scale(${on.toFixed(3)})`;
      x += w + GAP;
    });

    /* ---------- Files: the front tips forward, two sheets lift out */
    {
      const o = t < 3.5 ? 0 : spr((t - 3.5) / 0.75, 8, 5.5) * (1 - seg(t, 5.05, 5.6));
      fFront.style.transform = `rotateX(${(34 * o).toFixed(2)}deg) translateY(${(2 * o).toFixed(2)}px)`;
      fP1.style.transform = `translate(${(-6 * o).toFixed(2)}px,${(-22 * o).toFixed(2)}px) rotate(${(-10 * o).toFixed(2)}deg)`;
      fP2.style.transform = `translate(${(6 * o).toFixed(2)}px,${(-30 * o).toFixed(2)}px) rotate(${(9 * o).toFixed(2)}deg)`;
    }

    /* ---------- Messages: the badge arrives; the click sends a little bubble and clears it */
    {
      const bIn = t < 5.4 ? 0 : spr((t - 5.4) / 0.6, 10, 5),
        bOut = seg(t, 8.65, 8.9);
      const b = bIn * (1 - bOut);
      badge.style.transform = `scale(${Math.max(0, b * (1 + 0.25 * bOut)).toFixed(3)})`;
      badge.style.opacity = (1 - bOut).toFixed(3);
      badge.style.visibility = b > 0.01 ? "visible" : "hidden";
      const typing = seg(t, 5.4, 5.6) * (1 - seg(t, 8.6, 8.8));
      mDots.forEach(
        (d, k) =>
          (d.style.transform = `translateY(${(-4 * typing * Math.max(0, Math.sin(t * 10 - k * 1.1))).toFixed(2)}px)`),
      );
      const f = cl((t - 8.68) / 0.7);
      mFly.style.opacity = (f > 0 && f < 1 ? Math.sin(Math.PI * f) : 0).toFixed(3);
      mFly.style.transform = `translate(${(18 * f).toFixed(2)}px,${(-70 * eo(f)).toFixed(2)}px) scale(${(0.6 + 0.6 * Math.sin(Math.PI * f * 0.8)).toFixed(3)})`;
      const k = bump(t, 8.62, 9.0);
      mFront.style.transform = `translateY(${(-3 * k).toFixed(2)}px) scale(${(1 + 0.04 * k).toFixed(3)})`;
      mBack.style.transform = `translate(${(4 * k).toFixed(2)}px,${(-5 * k).toFixed(2)}px)`;
    }

    /* ---------- Music: sleeve and record part, the record spins up, the bars dance */
    {
      const p = t < 6.3 ? 0 : spr((t - 6.3) / 0.7, 8, 5.5) * (1 - seg(t, 7.9, 8.35));
      uSleeve.style.transform = `translateX(${(-18 * p).toFixed(2)}px) rotate(${(-6 * p).toFixed(2)}deg)`;
      uDisc.style.transform = `translateX(${(14 * p).toFixed(2)}px) rotate(${(t * 36 + 600 * seg(t, 6.3, 8.3)).toFixed(1)}deg)`;
      eqb.forEach((b, k) => {
        const h = 4 + p * (10 + 12 * Math.abs(Math.sin(t * (7 + k * 1.7) + k)));
        b.style.height = h.toFixed(1) + "px";
        b.style.opacity = (0.4 + 0.6 * p).toFixed(3);
      });
    }

    /* ---------- the cursor: presses on each click */
    let pr = 1;
    for (const c of CLICKS) pr = Math.min(pr, 1 - 0.18 * bump(t, c - 0.06, c + 0.18));
    const ca = seg(t, 0.85, 1.15) * (1 - seg(t, 9.2, 9.55));
    cur.style.opacity = ca.toFixed(3);
    cur.style.transform = `translate(${(px - 3).toFixed(2)}px,${(py - 2).toFixed(2)}px) scale(${pr.toFixed(3)})`;
  };
}
