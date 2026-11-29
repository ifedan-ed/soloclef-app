// An Inbox item's menu (a long-press on it; the web's ⋯ menu): Delete. It
// goes at once. Sent straight away, never queued, so offline the row is off.
import { View } from "react-native";

import type { InboxItem } from "../../lib/api/models";
import { useOnline } from "../../lib/net/net";
import { ListRow } from "../../ui/ListRow";
import type { SheetContentProps } from "../../ui/sheets/SheetHost";
import { SheetHeader } from "../../ui/sheets/Sheet";

export type InboxItemMenuProps = {
  item: Pick<InboxItem, "id" | "title">;
  onDelete: () => void;
};

export function InboxItemMenuSheet({ props, close }: SheetContentProps<InboxItemMenuProps>) {
  const online = useOnline();
  return (
    <View>
      <SheetHeader title={props.item.title} onClose={() => close()} testID="inbox-item-menu" />
      <ListRow
        icon="delete"
        label="Delete"
        detail={online ? undefined : "No connection"}
        danger
        disabled={!online}
        chevron={false}
        onPress={() => close(props.onDelete)}
        testID="inbox-item-menu-delete"
      />
    </View>
  );
}
