// @ts-check
import { useState } from 'react';
import { esc, fmtInt } from '../util/format.js';
import { row2Model, topK } from '../app/portfolio-row2.js';
import { useHoverTooltip } from './parts.jsx';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** @param {string} iso */
const dayMonth = (iso) => `${+iso.slice(8, 10)} ${MON[+iso.slice(5, 7) - 1]}`;
/** @param {string} iso */
const fullDate = (iso) => `${dayMonth(iso)} ${iso.slice(0, 4)}`;
/** @param {number} a @param {number | null} b */
const pc = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–');
/** @param {number} a @param {number} b */
const p1 = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : '–');
/** @param {number} n */
const signed = (n) => (n > 0 ? `▲${n}` : n < 0 ? `▼${-n}` : '±0');
/** @param {string} s */
const muted = (s) => `<span class="tip-muted">${s}</span>`;
/** @param {number} part @param {number} whole */
const width = (part, whole) => ({ width: `${((part / (whole || 1)) * 100).toFixed(1)}%` });
const CLICK_STUDY = muted('Click to highlight the study in the table');

/** @param {{ n: number | null }} props */
function Change({ n }) {
  if (n == null) return null;
  return <span className={`dl ${n > 0 ? 'up' : n < 0 ? 'down' : 'flat'}`}>{signed(n)}</span>;
}

/** @param {{ study: any }} props */
function StudyLabel({ study }) {
  return (
    <span className="l">
      <b>{study.StudyID.replace(/^STUDY/, '')}</b>
      {study.params?.nickname ?? ''}
    </span>
  );
}

const NO_STUDIES = <div className="r2-empty">No studies match the filters.</div>;
const NO_DATA = <div className="r2-empty">Not available: this summary carries no category counts (summary.distributions).</div>;

/** @param {any} M */
function enrollment(M) {
  if (!M.studies.length) return { body: NO_STUDIES, foot: '' };
  const max = Math.max(1, ...M.enrollment.map((/** @type {any} */ e) => e.n));
  const last = M.enrollment.at(-1);
  const prev = M.enrollment.at(-2);
  const delta = last && prev ? last.n - prev.n : null;
  const partial = M.enrollment.some((/** @type {any} */ e) => e.nStudies < M.studies.length);
  const top = M.gainers.slice(0, 3);
  const topMax = Math.max(1, ...top.map((/** @type {any} */ x) => x.gain));
  const nStudies = (/** @type {number} */ n) => `${n} of ${M.studies.length} ${M.studies.length === 1 ? 'study' : 'studies'}`;
  const body = (
    <>
      <div className="sh">
        Enrolled at each snapshot
        {delta != null && (
          <span className="r" data-r2="enr-delta" data-tip={`${fmtInt(prev.n)} at ${fullDate(prev.date)} → ${fmtInt(last.n)} at ${fullDate(last.date)}`}>
            {`${delta >= 0 ? '+' : '−'}${fmtInt(Math.abs(delta))} since ${dayMonth(prev.date)}`}
          </span>
        )}
      </div>
      <div className="ec" data-r2="enr-now" data-n={last ? last.n : 0}>
        {M.enrollment.map((/** @type {any} */ e, /** @type {number} */ i) => (
          <div
            key={e.date}
            className={`eb${i === M.enrollment.length - 1 ? ' cur' : ''}${e.nStudies < M.studies.length ? ' part' : ''}`}
            style={/** @type {any} */ ({ '--h': (e.n / max).toFixed(4) })}
            data-tip={`<b>${fullDate(e.date)}</b><br>${fmtInt(e.n)} enrolled in ${nStudies(e.nStudies)}${e.nStudies < M.studies.length ? `<br>${muted('Dashed: fewer studies had a snapshot yet')}` : ''}`}
          >
            <span>{fmtInt(e.n)}</span>
            <i></i>
          </div>
        ))}
      </div>
      <div className="em">
        {M.enrollment.map((/** @type {any} */ e) => (
          <span key={e.date}>{MON[+e.date.slice(5, 7) - 1]}</span>
        ))}
      </div>
      {top.length > 0 && (
        <>
          <div className="sh">Most enrolled since {dayMonth(M.prev)}</div>
          <div className="e-top">
            {top.map((/** @type {any} */ x) => (
              <div
                key={x.study.StudyID}
                className={`hb${M.highlight === x.study.StudyID ? ' sel' : ''}`}
                style={/** @type {any} */ ({ '--lw': 'minmax(0,118px)', '--vw': '44px' })}
                data-study={x.study.StudyID}
                data-tip={`<b>${x.study.StudyID} ${esc(x.study.params?.nickname ?? '')}</b><br>+${fmtInt(x.gain)} enrolled since ${fullDate(M.prev)}; ${fmtInt(x.n)} in all<br>${CLICK_STUDY}`}
              >
                <StudyLabel study={x.study} />
                <div className="tk">
                  <i className="c-acc2" style={width(Math.max(0, x.gain), topMax)}></i>
                </div>
                <span className="v">+{fmtInt(x.gain)}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
  return { body, foot: `SDSC denominator at each snapshot, a proxy for enrolment${partial ? '; dashed: fewer studies' : ''}.` };
}

/** @param {any} M */
function flow(M) {
  if (!M.studies.length) return { body: NO_STUDIES, foot: '' };
  const { screened, enrolled, dosed } = M.population;
  const top = Math.max(1, screened ?? 0, enrolled ?? 0);
  /** @param {string} label @param {number | null} n @param {string} [of] @param {string} [note] */
  const bar = (label, n, of, note) => (
    <div className="hb" style={/** @type {any} */ ({ '--lw': '62px', '--vw': '84px' })} data-r2={`flow-${label.toLowerCase()}`} data-tip={`<b>${label}</b>: ${n == null ? 'not reported' : fmtInt(n)}${note ? `<br>${note}` : ''}`}>
      <span className="l">{label}</span>
      <div className="tk">
        <i className="c-acc" style={width(n ?? 0, top)}></i>
      </div>
      <span className="v">
        {n == null ? '–' : fmtInt(n)}
        {of && <span className="of"> {of}</span>}
      </span>
    </div>
  );
  const { completed, ongoing, discontinued, discTotal, total } = M.disposition;
  const sdsc = M.numerators.sdsc;
  const recon = discTotal === sdsc ? `= SDSC numerator ${fmtInt(sdsc)}` : `SDSC numerator: ${fmtInt(sdsc)}`;
  const short = (/** @type {string} */ k) => k.replace('Study Discontinuation: ', '').replace('Withdrawal by Participant', 'Withdrawal').replace('Lost to Follow-Up', 'Lost to follow-up');
  const discMax = Math.max(1, ...discontinued.map((/** @type {any} */ x) => x[1]));
  const left = (
    <div>
      <div className="sh">Population, latest snapshots</div>
      <div className="fill">
        {bar('Screened', screened)}
        {bar('Enrolled', enrolled, pc(enrolled ?? 0, screened), `${pc(enrolled ?? 0, screened)} of screened`)}
        {bar('Dosed', dosed, pc(dosed ?? 0, enrolled), `${pc(dosed ?? 0, enrolled)} of enrolled`)}
      </div>
      {M.distributions.available && (
        <>
          <div className="sh">Disposition of {fmtInt(total)} enrolled</div>
          <div className="ds" data-tip={`Completed ${fmtInt(completed)} · Ongoing ${fmtInt(ongoing)} · Discontinued ${fmtInt(discTotal)} (${recon})`}>
            <i className="c-acc" style={width(completed, total)}></i>
            <i className="c-acc3" style={width(ongoing, total)}></i>
            <i className="c-neu" style={width(discTotal, total)}></i>
          </div>
          <div className="dsl">
            <i className="c-acc"></i>
            <span>Completed</span>
            <span className="v">
              {fmtInt(completed)} <span className="of">{pc(completed, total)}</span>
            </span>
            <i className="c-acc3"></i>
            <span>Ongoing</span>
            <span className="v">
              {fmtInt(ongoing)} <span className="of">{pc(ongoing, total)}</span>
            </span>
            <i className="c-neu"></i>
            <span>Discontinued</span>
            <span className="v" data-r2="flow-disc">
              {fmtInt(discTotal)} <span className="of">{pc(discTotal, total)}</span>
            </span>
          </div>
        </>
      )}
    </div>
  );
  const right = (
    <div>
      <div className="sh">Discontinued, by reason</div>
      {M.distributions.available ? (
        <div className="fill">
          {discontinued.map(([k, v]) => (
            <div key={k} className="hb" style={/** @type {any} */ ({ '--lw': 'minmax(0,104px)', '--vw': '62px' })} data-tip={`<b>${esc(k)}</b>: ${fmtInt(v)} of ${fmtInt(discTotal)} discontinued (${pc(v, discTotal)})`}>
              <span className="l">{short(k)}</span>
              <div className="tk" style={{ height: 8 }}>
                <i className="c-neu" style={width(v, discMax)}></i>
              </div>
              <span className="v">
                {fmtInt(v)} <span className="of">{pc(v, discTotal)}</span>
              </span>
            </div>
          ))}
        </div>
      ) : (
        NO_DATA
      )}
    </div>
  );
  return {
    body: (
      <div className="fl">
        {left}
        {right}
      </div>
    ),
    foot: `Screened → enrolled → dosed from the summary's studies; disposition from its category counts at each study's latest snapshot${M.distributions.available ? `; discontinued ${recon}` : ''}.`,
  };
}

/** @param {any} M */
function reasons(M) {
  if (!M.studies.length) return { body: NO_STUDIES, foot: '' };
  if (!M.distributions.available) return { body: NO_DATA, foot: '' };
  /** @param {string} title @param {string} key @param {Array<[string, number]>} entries @param {number} n @param {number} k */
  const block = (title, key, entries, n, k) => {
    const t = entries.reduce((a, [, v]) => a + v, 0);
    const { shown, rest } = topK(entries, k);
    const mx = Math.max(1, ...shown.map(([, v]) => v));
    return (
      <div>
        <div className="sh" data-r2={`rs-${key}`} data-n={t} data-tip={`<b>${title}</b>: ${fmtInt(t)}${n !== t ? ` (KRI numerator: ${fmtInt(n)})` : ' (= KRI numerator)'}`}>
          {title} · {fmtInt(t)}
        </div>
        <div className="fill" style={/** @type {any} */ ({ '--rh': '22px' })}>
          {shown.map(([c, v]) => (
            <div key={c} className="rr" data-tip={`<b>${esc(c)}</b>: ${fmtInt(v)} of ${fmtInt(t)} (${pc(v, t)})`}>
              <span className="l">{c}</span>
              <span className="v">{pc(v, t)}</span>
              <span className="t">
                <i className="c-neu" style={width(v, mx)}></i>
              </span>
            </div>
          ))}
          {rest && (
            <div className="rr more" data-tip={rest.entries.map(([c, v]) => `${esc(c)}: ${fmtInt(v)}`).join('<br>')}>
              <span className="l">{rest.n} more</span>
              <span className="v">{pc(rest.count, t)}</span>
            </div>
          )}
        </div>
      </div>
    );
  };
  const tp = M.reasons.ptdsc.reduce((/** @type {number} */ a, /** @type {[string, number]} */ [, v]) => a + v, 0);
  return {
    body: (
      <div className="rs">
        {block('Screen failures', 'sf', M.reasons.sf, M.numerators.sf, 4)}
        {block('Important PDs', 'ipd', M.reasons.ipd, M.numerators.ipd, 4)}
        {block('Treatment disc.', 'ptdsc', M.reasons.ptdsc, M.numerators.ptdsc, 3)}
      </div>
    ),
    foot: `Category counts at each study's latest snapshot: sf_reason, dvdecod, drv_premature_discontinuation_reason.${tp !== M.numerators.ptdsc ? ` Example data: reasons total ${fmtInt(tp)} vs the PTDSC numerator ${fmtInt(M.numerators.ptdsc)}.` : ''}`,
  };
}

/** @param {any} M */
function topStudies(M) {
  if (!M.studies.length) return { body: NO_STUDIES, foot: '' };
  const LIMIT = 12;
  const rows = M.perStudy.slice(0, LIMIT);
  const cols = rows.length > 6 ? 2 : 1;
  const max = Math.max(1, ...rows.map((/** @type {any} */ r) => r.now.red + r.now.amber));
  const body = (
    <div className="ts" style={/** @type {any} */ ({ '--cols': cols, '--rows': Math.ceil(rows.length / cols) })}>
      {rows.map(({ study, now, before, change }) => {
        const ev = now.red + now.amber + now.green;
        return (
          <div
            key={study.StudyID}
            className={`hb${M.highlight === study.StudyID ? ' sel' : ''}`}
            style={/** @type {any} */ ({ '--lw': 'minmax(0,96px)', '--vw': '58px' })}
            data-study={study.StudyID}
            data-red={now.red}
            data-tip={`<b>${study.StudyID} ${esc(study.params?.nickname ?? '')}</b><br>${now.red} red, ${now.amber} amber of ${fmtInt(ev)} evaluated site results (${p1(now.red, ev)})${before ? `<br>${fullDate(M.prev)}: ${before.red} red (${signed(change)})` : ''}<br>${CLICK_STUDY}`}
          >
            <StudyLabel study={study} />
            <div className="tk">
              <i className="fb-r" style={width(now.red, max)}></i>
              <i className="fb-a" style={width(now.amber, max)}></i>
            </div>
            <span className="v">
              {now.red}
              <Change n={change} />
            </span>
          </div>
        );
      })}
    </div>
  );
  const more = M.perStudy.length > LIMIT ? `+${M.perStudy.length - LIMIT} more · ` : '';
  return { body, foot: `${more}Bar: red then amber site results at ${dayMonth(M.cur)}; number: red, change since ${M.prev ? dayMonth(M.prev) : '–'}.` };
}

/** @param {any} M */
function composition(M) {
  if (!M.studies.length) return { body: NO_STUDIES, foot: '' };
  const all = M.composition[0].flags;
  const body = (
    <>
      <div className="sh">
        Site results at {dayMonth(M.cur)}, 100% each<span className="r">red · amber</span>
      </div>
      <div className="fill cp">
        {M.composition.map((/** @type {any} */ g) => {
          const f = g.flags;
          const t = f.red + f.amber + f.green + f.na;
          return (
            <div
              key={g.name}
              className={`hb${g.all ? ' all' : ''}`}
              style={/** @type {any} */ ({ '--lw': 'minmax(0,132px)', '--vw': '56px' })}
              data-band={g.all ? undefined : g.name}
              data-r2={g.all ? 'cp-all' : undefined}
              data-tip={`<b>${esc(g.name)}</b> · ${fmtInt(t)} site results<br>${f.red} red (${p1(f.red, t)}) · ${f.amber} amber (${p1(f.amber, t)}) · ${fmtInt(f.green)} green · ${f.na} NA${g.all ? '' : `<br>${muted('Click to show its columns')}`}`}
            >
              <span className="l">{g.name}</span>
              <div className="tk">
                <i className="fb-r" style={width(f.red, t)}></i>
                <i className="fb-a" style={width(f.amber, t)}></i>
                <i className="fb-g" style={width(f.green, t)}></i>
                <i className="fb-n" style={width(f.na, t)}></i>
              </div>
              <span className="v">
                {f.red} · {f.amber}
              </span>
            </div>
          );
        })}
      </div>
    </>
  );
  const at = all.red + all.amber + all.green + all.na;
  return {
    body,
    foot: (
      <>
        <span className="lg">
          <i className="fb-r"></i>red <i className="fb-a"></i>amber <i className="fb-g"></i>green <i className="fb-n"></i>NA
        </span>
        {` · Green is ${pc(all.green, at)}.`}
      </>
    ),
  };
}

const WIDGETS = {
  enrollment: { name: 'Enrollment', q: 'Is the portfolio recruiting?', fn: enrollment },
  flow: { name: 'Participant flow', q: 'Where do participants go?', fn: flow },
  reasons: { name: 'Reasons', q: 'Why do participants fail, deviate or stop?', fn: reasons },
  studies: { name: 'Studies by red flags', q: 'Which studies need attention?', fn: topStudies },
  composition: { name: 'Flag composition', q: 'How much is amber or not yet evaluable?', fn: composition },
};
/** @type {Array<{ n: number, a: keyof typeof WIDGETS, b?: keyof typeof WIDGETS }>} */
const PANELS = [
  { n: 1, a: 'enrollment' },
  { n: 2, a: 'flow', b: 'reasons' },
  { n: 3, a: 'studies', b: 'composition' },
];

/** @param {{ id: string, r: { body: any, foot: any }, on: boolean }} props */
function Widget({ id, r, on }) {
  return (
    <div className={`w${on ? ' on' : ''}`} data-w={id} aria-hidden={!on}>
      <div className="w-b">{r.body}</div>
      {r.foot !== '' && <div className="w-f">{r.foot}</div>}
    </div>
  );
}

/**
 * E04, the Row 2 widgets: three panels between the status strip and the table, the second and third each switching
 * between two widgets. All follow the filters. Clicking a study highlights it in the table; clicking a group brings its
 * band into view.
 * @param {{ store: any, onBand: (name: string) => void }} props
 */
export function PortfolioRow2({ store, onBand }) {
  const ref = useHoverTooltip();
  const [pick, setPick] = useState(/** @type {Record<number, 'a' | 'b'>} */ ({ 2: 'a', 3: 'a' }));
  const M = row2Model(store);
  const onClick = (/** @type {import('react').MouseEvent} */ e) => {
    const target = /** @type {Element} */ (e.target);
    const ab = target.closest('[data-ab]');
    if (ab instanceof HTMLElement) return setPick((p) => ({ ...p, [Number(ab.dataset.ab)]: /** @type {'a' | 'b'} */ (ab.dataset.k) }));
    const st = target.closest('[data-study]');
    if (st instanceof HTMLElement) {
      const id = st.dataset.study ?? '';
      store.highlight(id);
      if (store.state.highlightStudy === id) requestAnimationFrame(() => document.querySelector(`tr.study[data-hl="${CSS.escape(id)}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
      return;
    }
    const band = target.closest('[data-band]');
    if (band instanceof HTMLElement) onBand(band.dataset.band ?? '');
  };
  return (
    <div className="r2-wrap" aria-label="Row 2 widgets" data-row2="" ref={ref} onClick={onClick}>
      <div className="r2">
        {PANELS.map((p) => {
          if (!p.b) {
            const w = WIDGETS[p.a];
            return (
              <section key={p.n} className={`r2-card p${p.n}`} data-panel={p.n}>
                <div className="r2-h">
                  <span className="pn">{p.n}</span>
                  <b>{w.name}</b>
                  <span className="q">{w.q}</span>
                </div>
                <div className="pab">
                  <Widget id={p.a} r={w.fn(M)} on />
                </div>
              </section>
            );
          }
          const on = pick[p.n];
          const keys = /** @type {const} */ (['a', 'b']);
          const active = WIDGETS[/** @type {keyof typeof WIDGETS} */ (p[on])];
          return (
            <section key={p.n} className={`r2-card p${p.n} p-ab`} data-panel={p.n}>
              <div className="r2-h">
                <span className="r2-ab" role="group" aria-label={`Panel ${p.n} widget`}>
                  {keys.map((k) => (
                    <button key={k} type="button" data-ab={p.n} data-k={k} className={on === k ? 'on' : ''} aria-pressed={on === k}>
                      <i>
                        {p.n}
                        {k}
                      </i>
                      {WIDGETS[/** @type {keyof typeof WIDGETS} */ (p[k])].name}
                    </button>
                  ))}
                </span>
                <span className="q">{active.q}</span>
              </div>
              <div className="pab">
                {keys.map((k) => (
                  <Widget key={k} id={/** @type {string} */ (p[k])} r={WIDGETS[/** @type {keyof typeof WIDGETS} */ (p[k])].fn(M)} on={on === k} />
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
