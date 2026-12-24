import { countryName } from "../format";

/** "Accra, Ghana" for a city point, "Ghana" for a country's centre. */
export function placeLabel(place: { city: string | null; country: string | null }): string {
  const country = place.country ? countryName(place.country) : "Unknown";
  return place.city ? `${place.city}, ${country}` : country;
}
