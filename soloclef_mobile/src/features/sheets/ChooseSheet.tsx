// One choice from a list, on a sheet: a role, a model, a frequency, a filter,
// an expiry, a notebook (rows in groups when they have a `group`).
// The chosen row is ticked; the choice is handed back once the sheet has
// gone (the one-modal rule). Stands in for the web's <Select>. A <Select>
// inside another sheet doesn't come here: it opens a page of that sheet
// (ui/sheets/SheetChoice.tsx), since a second sheet would close the first.
import { View } from "react-native";

import { ChoiceList, type Choice } from "../../ui/ChoiceList";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";

export type { Choice };

export type ChooseProps = {
  title: string;
  options: Choice[];
  value?: string | null;
  onChoose: (value: string) => void;
  /** A testID prefix for the rows ("choose" by default): `${testID}-${value}`. */
  testID?: string;
};

export function ChooseSheet({ props, close }: SheetContentProps<ChooseProps>) {
  const testID = props.testID ?? "choose";
  return (
    <View style={{ maxHeight: "100%" }}>
      <SheetHeader title={props.title} onClose={() => close()} testID={testID} />
      <ChoiceList
        options={props.options}
        value={props.value}
        testID={testID}
        onPick={(value, chosen) =>
          close(() => {
            if (chosen) props.onChoose(value);
          })
        }
      />
    </View>
  );
}
