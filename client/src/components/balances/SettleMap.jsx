import { useEffect, useMemo, useState } from 'react';
import { Play } from 'lucide-react';
import { formatINR } from '../../lib/money.js';

const WIDTH = 640;
const HEIGHT = 380;
const NODE_RADIUS = 24;

const initials = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('');

const prefersReducedMotion = () =>
  typeof window === 'undefined' ||
  typeof window.matchMedia !== 'function' ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** People evenly spaced around an ellipse, starting at the top. */
function layoutNodes(people) {
  const cx = WIDTH / 2;
  const cy = HEIGHT / 2;
  const rx = WIDTH / 2 - 90;
  const ry = HEIGHT / 2 - 70;
  return people.map((person, i) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * i) / people.length;
    return { ...person, x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) };
  });
}

/**
 * A gently curved path from one person to another, stopping at the edge of each circle,
 * with the point halfway along it (for the amount label).
 */
function curve(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / length, dy / length];
  const bend = Math.min(40, length * 0.15);
  // Control point pushed sideways from the midpoint.
  const control = { x: (from.x + to.x) / 2 - uy * bend, y: (from.y + to.y) / 2 + ux * bend };
  const start = { x: from.x + ux * NODE_RADIUS, y: from.y + uy * NODE_RADIUS };
  // Arrows arriving from below stop short of the name and amount printed under the circle.
  const stop = NODE_RADIUS + 12 + (uy < -0.5 ? 34 : 0);
  const end = { x: to.x - ux * stop, y: to.y - uy * stop };
  const mid = {
    x: 0.25 * start.x + 0.5 * control.x + 0.25 * end.x,
    y: 0.25 * start.y + 0.5 * control.y + 0.25 * end.y,
  };
  // The curve's direction where it arrives, for the arrowhead.
  const angle = (Math.atan2(end.y - control.y, end.x - control.x) * 180) / Math.PI;
  return {
    d: `M${start.x},${start.y} Q${control.x},${control.y} ${end.x},${end.y}`,
    mid,
    end,
    angle,
  };
}

/**
 * The Settle map: everyone in the group on a ring, with arrows for money owed.
 * "Before" shows every pair that owes each other; "After" shows FairShare's plan.
 * Switching plays the tangle collapsing into the few payments that settle everyone.
 */
export function SettleMap({ balances, pairwiseDebts, suggestedPayments, currentUserId }) {
  // On first view and on Replay, show the tangle briefly, then collapse it into the plan.
  const [autoCollapse, setAutoCollapse] = useState(() => !prefersReducedMotion());
  const [view, setView] = useState(autoCollapse ? 'before' : 'after');
  // Bumped on replay so the arrows remount and their drawing animation runs again.
  const [round, setRound] = useState(0);

  useEffect(() => {
    if (!autoCollapse) return undefined;
    const timer = setTimeout(() => {
      setView('after');
      setAutoCollapse(false);
    }, 1600);
    return () => clearTimeout(timer);
  }, [autoCollapse, round]);

  const nodes = useMemo(() => {
    const people = new Map(balances.map((b) => [b.user._id, { ...b.user, netPaise: b.netPaise }]));
    for (const debt of pairwiseDebts) {
      for (const person of [debt.from, debt.to]) {
        if (!people.has(person._id)) people.set(person._id, { ...person, netPaise: 0 });
      }
    }
    return layoutNodes([...people.values()]);
  }, [balances, pairwiseDebts]);

  if (pairwiseDebts.length === 0 && suggestedPayments.length === 0) return null;

  const byId = new Map(nodes.map((n) => [n._id, n]));
  const edges = view === 'before' ? pairwiseDebts : suggestedPayments;
  const maxAmount = Math.max(1, ...edges.map((e) => e.amountPaise));
  const showAmounts = view === 'after' || edges.length <= 6;
  const name = (person) => (person._id === currentUserId ? 'You' : person.name.split(' ')[0]);

  const summary =
    view === 'before'
      ? `Before simplifying: ${pairwiseDebts.length} debts between pairs of people.`
      : `FairShare's plan: ${suggestedPayments.length} payments settle everyone.`;

  function replay() {
    setView('before');
    setAutoCollapse(true);
    setRound((r) => r + 1);
  }

  function choose(value) {
    setAutoCollapse(false);
    setView(value);
  }

  return (
    <section aria-labelledby="settle-map-heading">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id="settle-map-heading" className="section-title">
          Settle map
        </h2>
        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Settle map view"
            className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium"
          >
            {[
              ['before', `Who owes whom (${pairwiseDebts.length})`],
              ['after', `Simplified (${suggestedPayments.length})`],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={view === value}
                onClick={() => choose(value)}
                className={`rounded-md px-2.5 py-1.5 transition-colors ${
                  view === value
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-500 hover:text-slate-700'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={replay}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium text-brand-700 hover:bg-brand-50"
          >
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            Replay
          </button>
        </div>
      </div>

      <div className="mx-auto max-w-2xl overflow-hidden rounded-2xl border border-slate-200 bg-gradient-to-br from-white via-white to-brand-50/60 shadow-sm">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="block h-auto w-full"
          role="img"
          aria-label={summary}
        >
          <g key={`${view}-${round}`}>
            {edges.map((edge, i) => {
              const from = byId.get(edge.from._id);
              const to = byId.get(edge.to._id);
              if (!from || !to) return null;
              const { d, mid, end, angle } = curve(from, to);
              const width = 1.5 + 4 * (edge.amountPaise / maxAmount);
              const delay = `${i * (view === 'before' ? 60 : 180)}ms`;
              return (
                <g key={`${edge.from._id}-${edge.to._id}`} data-testid="settle-edge">
                  <path
                    d={d}
                    fill="none"
                    pathLength="1"
                    strokeDasharray="1"
                    strokeLinecap="round"
                    strokeWidth={width}
                    className={`motion-safe:animate-draw ${
                      view === 'before' ? 'stroke-slate-300' : 'stroke-brand-500'
                    }`}
                    style={{ animationDelay: delay }}
                  />
                  {/* Drawn separately so it appears once the line has reached it. */}
                  <path
                    d="M-2,-6 L10,0 L-2,6 z"
                    transform={`translate(${end.x},${end.y}) rotate(${angle})`}
                    className={`motion-safe:animate-fade-in ${
                      view === 'before' ? 'fill-slate-400' : 'fill-brand-600'
                    }`}
                    style={{ animationDelay: `calc(${delay} + 700ms)` }}
                  />
                  {view === 'after' && (
                    // A coin travelling along the payment.
                    <circle r="4" className="fill-amber-400 motion-reduce:hidden">
                      <animateMotion
                        dur="2.4s"
                        begin={`${0.8 + i * 0.18}s`}
                        repeatCount="indefinite"
                        path={d}
                      />
                    </circle>
                  )}
                  {showAmounts && (
                    <g
                      className="motion-safe:animate-fade-in"
                      style={{ animationDelay: `calc(${delay} + 400ms)` }}
                    >
                      <rect
                        x={mid.x - 34}
                        y={mid.y - 10}
                        width="68"
                        height="20"
                        rx="10"
                        className={
                          view === 'before'
                            ? 'fill-white stroke-slate-200'
                            : 'fill-white stroke-brand-200'
                        }
                      />
                      <text
                        x={mid.x}
                        y={mid.y + 4}
                        textAnchor="middle"
                        className={`text-[10px] font-semibold tabular-nums ${
                          view === 'before' ? 'fill-slate-500' : 'fill-brand-700'
                        }`}
                      >
                        {formatINR(edge.amountPaise).replace('.00', '')}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>

          {nodes.map((node) => {
            const tone =
              node.netPaise > 0
                ? 'fill-emerald-50 stroke-owed'
                : node.netPaise < 0
                  ? 'fill-red-50 stroke-owes'
                  : 'fill-slate-50 stroke-slate-300';
            const textTone =
              node.netPaise > 0 ? 'fill-owed' : node.netPaise < 0 ? 'fill-owes' : 'fill-slate-500';
            return (
              <g key={node._id}>
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={NODE_RADIUS}
                  strokeWidth={node._id === currentUserId ? 3 : 2}
                  className={tone}
                />
                <text
                  x={node.x}
                  y={node.y + 4}
                  textAnchor="middle"
                  className={`text-xs font-bold ${textTone}`}
                >
                  {initials(node.name)}
                </text>
                <text
                  x={node.x}
                  y={node.y + NODE_RADIUS + 15}
                  textAnchor="middle"
                  className="fill-slate-800 text-[11px] font-medium stroke-white stroke-[3px] [paint-order:stroke]"
                >
                  {name(node)}
                </text>
                {node.netPaise !== 0 && (
                  <text
                    x={node.x}
                    y={node.y + NODE_RADIUS + 28}
                    textAnchor="middle"
                    className={`text-[10px] tabular-nums stroke-white stroke-[3px] [paint-order:stroke] ${textTone}`}
                  >
                    {node.netPaise > 0 ? '+' : '−'}
                    {formatINR(Math.abs(node.netPaise)).replace('.00', '')}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
        <p
          className="border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500"
          aria-live="polite"
        >
          {summary}{' '}
          <span className="text-slate-400">
            Green gets money back, red owes. Thicker arrows carry more money.
          </span>
        </p>
      </div>
    </section>
  );
}
