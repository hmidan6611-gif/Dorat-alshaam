import { useRef } from "react";
import { ICONS, LABEL } from "../content";
import { useLoop } from "../lib/useLoop";
import { Calendar, Files, Messages, Music, Photos } from "./Icons";
import s from "./GlassDock.module.css";

/** The icons in dock order, matching ICONS */
const ICON_ART = [
  <Files key="files" />,
  <Messages key="messages" />,
  <Music key="music" />,
  <Photos key="photos" />,
  <Calendar key="calendar" />,
];

/**
 * The dock on a 1080 × 1350 stage (scaled to the window). React draws it once; render(t) moves it.
 * Layer order matters for the glass: reflection, dock, running dots, icons, labels, cursor.
 */
export function GlassDock() {
  const stage = useRef<HTMLDivElement>(null);
  useLoop(stage);
  return (
    <div ref={stage} className={s.stage} role="img" aria-label={LABEL.stage}>
      <div className={s.scene}>
        <div className={s.refl} data-part="refl" />
        <div className={s.dock} data-part="dock">
          <div className={s.spec} data-part="spec" />
        </div>
        <div>
          {ICONS.map((name) => (
            <i key={name} className={s.runDot} data-part="run-dot" />
          ))}
        </div>
        <div>
          {ICONS.map((name, i) => (
            <div key={name} className={s.slot} data-part="slot">
              <div className={s.ico} data-part="ico">
                {ICON_ART[i]}
              </div>
            </div>
          ))}
        </div>
        <div>
          {ICONS.map((name) => (
            <div key={name} className={s.tip} data-part="tip">
              {name}
            </div>
          ))}
        </div>
        <svg className={s.cursor} viewBox="0 0 28 40" data-part="cursor">
          <path className={s.cursorPath} d="M3 2 L3 30 L10 23.5 L15 35 L20 33 L15 21.5 L24 21.5 Z" />
        </svg>
      </div>
    </div>
  );
}
