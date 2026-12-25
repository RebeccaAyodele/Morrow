import React from "react";

interface MasonryColumnsProps<T> {
  items: T[];
  columns?: number;
  getKey: (item: T, index: number) => string | number;
  renderItem: (item: T, index: number) => React.ReactNode;
  ariaLabel?: string;
}

/**
 * Clean 3-column Pinterest-style masonry layout in left-to-right reading order.
 * Avoids CSS multi-column overflow clipping so taped tops and dropdown menus render cleanly.
 */
export function MasonryColumns<T>({
  items,
  columns = 3,
  getKey,
  renderItem,
  ariaLabel,
}: MasonryColumnsProps<T>) {
  const activeCols = Math.min(columns, Math.max(items.length, 1));
  const buckets: { item: T; index: number }[][] = Array.from(
    { length: activeCols },
    () => [],
  );

  items.forEach((item, index) => {
    buckets[index % activeCols].push({ item, index });
  });

  return (
    <section
      aria-label={ariaLabel}
      className="flex items-start justify-center gap-12"
    >
      {buckets.map((col, colIdx) => (
        <div key={colIdx} className="flex flex-col gap-12">
          {col.map(({ item, index }) => (
            <React.Fragment key={getKey(item, index)}>
              {renderItem(item, index)}
            </React.Fragment>
          ))}
        </div>
      ))}
    </section>
  );
}
