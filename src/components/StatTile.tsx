import type { ReactNode } from 'react';

export type Sentiment = 'positive' | 'negative' | 'neutral' | 'warning';

/**
 * One flock number with context (FamodFarmer StatTile, built on ODS card + stat).
 * Sentiment follows the farm, not the arrow: more deaths is negative even though the arrow points up.
 * The visible tile is hidden from screen readers and replaced by one full sentence.
 */
export function StatTile(props: {
  label: string;
  value: string;
  unit?: string;
  delta?: ReactNode;
  sentiment?: Sentiment;
  spoken: string;
}) {
  return (
    <section className="ods-card ff-tile" data-size="sm">
      <div className="ods-stat">
        <p className="ods-stat__label">{props.label}</p>
        <p className="ods-stat__value ff-tile__value" aria-hidden="true">
          {props.value}
          {props.unit && <span className="ods-stat__unit"> {props.unit}</span>}
        </p>
        {props.delta && (
          <p className="ods-stat__delta" data-sentiment={props.sentiment ?? 'neutral'} aria-hidden="true">
            {props.delta}
          </p>
        )}
        <p className="ods-visually-hidden">{props.spoken}</p>
      </div>
    </section>
  );
}
