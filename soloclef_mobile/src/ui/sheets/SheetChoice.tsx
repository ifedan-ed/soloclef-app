// A <Select> inside a sheet picks on a page of that same sheet, with Back to
// the form (plan §3.6: a second step is a page of the sheet, never a second
// sheet, which would close the first and lose what was typed). SheetHost
// wraps every sheet's contents in <SheetChoiceHost>; <Select> asks it for the
// page through the context and, outside a sheet, opens the choose sheet.
//
// The form stays mounted (hidden) under the page, so its fields keep their
// values; the choice is handed over at once, as no sheet has to go first.
import { createContext, useContext, useState, type ReactNode } from "react";
import { View } from "react-native";

import { ChoiceList, type Choice } from "../ChoiceList";
import { SheetHeader } from "./Sheet";

export type SheetChoiceRequest = {
  title: string;
  options: Choice[];
  value?: string | null;
  onChoose: (value: string) => void;
  /** The page's testIDs: `${testID}-title`, `${testID}-back`, rows `${testID}-${value}`. */
  testID: string;
};

const SheetChoiceContext = createContext<((request: SheetChoiceRequest) => void) | null>(null);

/** Inside a sheet: opens a choice page of it. Outside one: null. */
export function useSheetChoice(): ((request: SheetChoiceRequest) => void) | null {
  return useContext(SheetChoiceContext);
}

export function SheetChoiceHost({ children, close }: { children: ReactNode; close: () => void }) {
  const [request, setRequest] = useState<SheetChoiceRequest | null>(null);
  return (
    <SheetChoiceContext.Provider value={setRequest}>
      {/* Layout-transparent (display: contents) so the sheet's own contents size and scroll as if nothing wrapped them. */}
      <View style={request ? HIDDEN : TRANSPARENT} aria-hidden={!!request} importantForAccessibility={request ? "no-hide-descendants" : "auto"}>
        {children}
      </View>
      {request ? (
        <View>
          <SheetHeader title={request.title} onBack={() => setRequest(null)} onClose={close} testID={request.testID} />
          <ChoiceList
            options={request.options}
            value={request.value}
            testID={request.testID}
            onPick={(value, chosen) => {
              setRequest(null);
              if (chosen) request.onChoose(value);
            }}
          />
        </View>
      ) : null}
    </SheetChoiceContext.Provider>
  );
}

const HIDDEN = { display: "none" } as const;
const TRANSPARENT = { display: "contents" } as const;
