import { BADGE, DATE } from "../content";
import s from "./Icons.module.css";

const cx = (...names: string[]) => names.join(" ");

/* Every moving layer carries a data-part that render(t) looks up */

/** Files */
export function Files() {
  return (
    <>
      <div className={cx(s.ly, s.fBack)} />
      <div className={cx(s.ly, s.fTab)} />
      <div className={cx(s.ly, s.fP1)} data-part="f-p1">
        <i className={cx(s.line, s.fP1L1)} />
        <i className={cx(s.line, s.fP1L2)} />
      </div>
      <div className={cx(s.ly, s.fP2)} data-part="f-p2">
        <i className={cx(s.line, s.fP2L1)} />
      </div>
      <div className={cx(s.ly, s.glass, s.fFront)} data-part="f-front" />
    </>
  );
}

const DOTS = [0, 15, 30]; // px: the typing dots' left edges

/** Messages */
export function Messages() {
  return (
    <>
      <div className={cx(s.ly, s.mBack)} data-part="m-back" />
      <div className={cx(s.ly, s.mFront)} data-part="m-front">
        <div className={cx(s.glass, s.mGlass)} />
        <svg className={s.mOutline} width="78" height="66">
          <path
            d="M18 .5H60a17.5 17.5 0 0 1 17.5 17.5v20a17.5 17.5 0 0 1-17.5 17.5H30l-15.4 9.6 2.9-10.2A17.5 17.5 0 0 1 .5 38V18A17.5 17.5 0 0 1 18 .5Z"
            className={s.mLine}
          />
        </svg>
        <div className={s.mDots}>
          {DOTS.map((left) => (
            <i key={left} className={s.dot} style={{ left }} data-part="m-dot" />
          ))}
        </div>
      </div>
      <div className={cx(s.ly, s.mFly)} data-part="m-fly" />
      <div className={s.badge} data-part="badge">
        {BADGE}
      </div>
    </>
  );
}

const BARS = [0, 12, 24, 36]; // px: the equalizer bars' left edges

/** Music */
export function Music() {
  return (
    <>
      <div className={cx(s.ly, s.uDisc)} data-part="u-disc">
        <i className={s.uLabel} />
        <i className={s.uHole} />
      </div>
      <div className={cx(s.ly, s.glass, s.uSleeve)} data-part="u-sleeve">
        <div className={s.uEq}>
          {BARS.map((left) => (
            <i key={left} className={s.bar} style={{ left }} data-part="eq-bar" />
          ))}
        </div>
      </div>
    </>
  );
}

/** Photos */
export function Photos() {
  return (
    <>
      <div className={cx(s.ly, s.pSun)} />
      <div className={cx(s.ly, s.pPink)} />
      <div className={cx(s.ly, s.glass, s.pFront)}>
        <svg className={s.pHill} width="50" height="28" viewBox="0 0 50 28">
          <path className={s.pHillPath} d="M2 26 L17 10 L27 20 L34 13 L48 26 Z" />
        </svg>
      </div>
    </>
  );
}

const RINGS = [30, 66]; // px: the calendar rings' left edges

/** Calendar */
export function Calendar() {
  return (
    <>
      <div className={cx(s.ly, s.cTop)} />
      {RINGS.map((left) => (
        <div key={left} className={cx(s.ly, s.cRing)} style={{ left }} />
      ))}
      <div className={cx(s.ly, s.glass, s.cFront)}>
        <div className={s.cDate}>{DATE}</div>
      </div>
    </>
  );
}
