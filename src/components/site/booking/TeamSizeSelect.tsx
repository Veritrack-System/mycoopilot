import { useState } from "react";

import { TEAM_SIZES } from "@/lib/booking";
import { BookMenu } from "./BookMenu";

const UNSET = "unset";

/** Team size. "Prefer not to say" is stored as an empty field. */
export function TeamSizeSelect() {
  const [value, setValue] = useState(UNSET);
  return (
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
  );
}
