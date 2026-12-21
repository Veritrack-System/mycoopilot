import { useState } from "react";

import { TEAM_SIZES } from "@/lib/booking";
import { BookMenu } from "./BookMenu";

const UNSET = "unset";

/**
 * Team size. "Prefer not to say" is stored as an empty field. Draft 2 review: picking the
 * smallest band still lets the booking through, with a short line pointing to the fit guidance.
 */
export function TeamSizeSelect() {
  const [value, setValue] = useState(UNSET);
  return (
    <>
      <BookMenu
        id="booking-team"
        name="teamSize"
        value={value}
        onValueChange={setValue}
        emptyValue={UNSET}
        options={[
          { value: UNSET, label: "Prefer not to say" },
          ...TEAM_SIZES.map((size) => ({ value: size, label: `${size} people` })),
        ]}
      />
      {value === TEAM_SIZES[0] ? (
        <p className="cp-book__hint" role="status">
          We usually work with teams of around ten or more. You are still welcome to book, and we
          will tell you honestly if it is too early.
        </p>
      ) : null}
    </>
  );
}
