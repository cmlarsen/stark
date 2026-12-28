import { useNavigation } from "@react-navigation/native";
import { useGT } from "gt-react-native";

import type { AppBarMenu } from "../../components/ui/AppBar.types";
import { pluginEnvironment } from "../../state/plugins";
import { useEnvironmentQuery } from "../../state/query";
import { useSelectedThreadVisibleTurnItems } from "../../state/use-thread-detail";
import { useThreadSelection } from "../../state/use-thread-selection";
import { partViews } from "./partViews";

const timeOfDay = (at: number) =>
  new Date(at).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** The chat's Parts menu: each CAD and Print page its agent opened. Null for a chat with none. */
export function usePartViewsMenu(): AppBarMenu | null {
  const gt = useGT();
  const navigation = useNavigation();
  const thread = useThreadSelection().selectedThreadDetailRef;
  const items = useSelectedThreadVisibleTurnItems();
  const list = useEnvironmentQuery(
    thread === null
      ? null
      : pluginEnvironment.list({ environmentId: thread.environmentId, input: {} }),
  );
  const views = partViews(list.data?.plugins ?? [], items);
  if (thread === null || views.length === 0) return null;
  return {
    title: gt("Parts"),
    icon: "cube",
    separateBackground: false,
    items: views.map((view) => ({
      id: view.key,
      title: view.title,
      subtitle: [view.viewTitle, view.at === null ? null : timeOfDay(view.at)]
        .filter((part) => part !== null)
        .join(", "),
      onPress: () =>
        navigation.navigate("ThreadPluginView", {
          environmentId: String(thread.environmentId),
          threadId: String(thread.threadId),
          pluginId: view.pluginId,
          server: view.server,
          tool: view.tool,
          resourceUri: view.resourceUri,
          title: view.title,
          argumentsJson: JSON.stringify(view.arguments),
          ...(view.file === undefined ? {} : { file: view.file }),
        }),
    })),
  };
}
