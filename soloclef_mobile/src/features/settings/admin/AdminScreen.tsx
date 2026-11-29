// More → Admin (plan §2.9): the site administrators' pages, as the web's
// settings show them to an administrator: Agent permissions and Model
// connections. An administrator is the server's
// superuser (`is_superuser` on /users/me, set with the API's set-admin
// command); anyone else sees why the page is empty.
import { router, type Href } from "expo-router";

import type { IconName } from "../../../ui/Icon";
import { ListRow, ListSection } from "../../../ui/ListRow";
import { Notice } from "../../../ui/Notice";
import { useMe } from "../account";
import { SettingsPage } from "../SettingsPage";

const PAGES: { label: string; detail: string; icon: IconName; href: Href; testID: string }[] = [
  { label: "Agent permissions", detail: "Which tools ask you first; every other tool runs without asking", icon: "shieldCheck", href: "/admin/agent-permissions", testID: "admin-agent-permissions" },
  { label: "Model connections", detail: "The providers you connected with your own key", icon: "model", href: "/admin/model-connections", testID: "admin-model-connections" },
];

export function useIsAdmin() {
  const me = useMe();
  return { isAdmin: me.data?.is_superuser === true, known: !!me.data };
}

export function AdminScreen() {
  const { isAdmin, known } = useIsAdmin();
  return (
    <SettingsPage title="Admin" subtitle={null} testID="screen-admin" contentStyle={{ paddingHorizontal: 0 }}>
      {known && !isAdmin ? (
        <Notice kind="info" testID="admin-not-allowed">
          Only site administrators can open these pages.
        </Notice>
      ) : (
        <ListSection title="Site administration">
          {PAGES.map((page) => (
            <ListRow key={page.testID} icon={page.icon} label={page.label} detail={page.detail} onPress={() => router.push(page.href)} testID={page.testID} />
          ))}
        </ListSection>
      )}
    </SettingsPage>
  );
}
