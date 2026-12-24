import { memo } from "react";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { LiveView } from "@/functions/analytics";
import { formatCount } from "../format";
import { placeLabel } from "./labels";

type Place = LiveView["places"][number];

// Same equirectangular frame as public/maps/world-dots.svg (84°N to 58°S).
const WIDTH = 360;
const HEIGHT = 142;
const TOP = 84;
const MASK = 'url("/maps/world-dots.svg") center / 100% 100% no-repeat';

const project = (lat: number, lon: number) => ({
  x: Math.min(WIDTH, Math.max(0, lon + 180)),
  y: Math.min(HEIGHT, Math.max(0, TOP - lat)),
});

/** Dotted land as a CSS mask (one cached file, coloured by a token), visitor dots in SVG. */
export const WorldMap = memo(function WorldMap({ places }: { places: Place[] }) {
  const most = places.reduce((max, place) => Math.max(max, place.visitors), 1);
  const summary =
    places.length === 0
      ? "World map with no visitor locations yet."
      : `World map with visitors from ${places.length} ${places.length === 1 ? "place" : "places"}, most from ${placeLabel(places[0]!)}.`;
  return (
    <div className="relative w-full" style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}>
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-muted-foreground/35"
        style={{ mask: MASK, WebkitMask: MASK }}
      />
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="absolute inset-0 size-full overflow-visible"
        role="img"
        aria-label={summary}
      >
        {places.map((place) => {
          const { x, y } = project(place.lat, place.lon);
          const radius = 1.8 + 2.2 * Math.sqrt(place.visitors / most);
          return (
            <Tooltip key={place.key}>
              <TooltipTrigger asChild>
                <g aria-hidden="true">
                  <circle cx={x} cy={y} r={radius * 1.9} className="fill-chart-1/25" />
                  <circle
                    cx={x}
                    cy={y}
                    r={radius}
                    strokeWidth={0.6}
                    className="fill-chart-1 stroke-popover"
                  />
                </g>
              </TooltipTrigger>
              <TooltipContent>
                {placeLabel(place)} · {formatCount(place.visitors)}{" "}
                {place.visitors === 1 ? "visitor" : "visitors"}
              </TooltipContent>
            </Tooltip>
          );
        })}
      </svg>
    </div>
  );
});
